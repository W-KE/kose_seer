'use strict';
/** AVM2 字节码（DoABC）的小型编辑器：往现有类里补字段、在方法末尾补指令，或者从零拼出很小的类。不需要 FFDec 和 Java。 */
const u30 = n => { const out = []; n >>>= 0; do { let b = n & 127; n >>>= 7; if (n) b |= 128; out.push(b); } while (n); return Buffer.from(out); };
const cat = (...parts) => Buffer.concat(parts.flat(Infinity).map(p => typeof p === 'number' ? u30(p) : p));
const byte = (...b) => Buffer.from(b);
const PACKAGE = 0x16, QNAME = 7, UINT_VALUE = 4;

class Abc {
    /** bytes 省略时得到一个空的 ABC（只有常量池，类和方法由调用方拼好后用 build 输出）。 */
    constructor(bytes) {
        this.pools = { int: [], uint: [], double: [], string: [], namespace: [], nsSet: [], multiname: [] };
        this.edits = [];
        if (!bytes) { this.head = byte(16, 0, 46, 0); this.rest = byte(); return; }
        this.bytes = bytes; this.p = 4; this.head = bytes.subarray(0, 4);
        const u = () => this.u(), P = this.pools;
        const pool = (list, read) => { const n = u(); for (let i = 1; i < n; i++) { const s = this.p; read(); list.push(bytes.subarray(s, this.p)); } };
        pool(P.int, u); pool(P.uint, u); pool(P.double, () => { this.p += 8; });
        pool(P.string, () => { const n = u(); this.p += n; });
        pool(P.namespace, () => { this.p++; u(); }); pool(P.nsSet, () => { for (let n = u(); n--;) u(); });
        pool(P.multiname, () => {
            const k = bytes[this.p++];
            if ([7, 13, 9, 14].includes(k)) { u(); u(); } else if ([15, 16, 27, 28].includes(k)) u();
            else if (k === 29) { u(); for (let n = u(); n--;) u(); } else if (k !== 17 && k !== 18) throw new Error('未知 multiname ' + k);
        });
        this.start = this.p;
        this.scan();
    }
    u() { let r = 0, s = 0, x; do { x = this.bytes[this.p++]; r |= (x & 127) << s; s += 7; } while (x & 128 && s < 35); return r >>> 0; }
    entry(kind, raw) {
        const list = this.pools[kind], at = list.findIndex(e => e.equals(raw));
        return at >= 0 ? at + 1 : list.push(raw);
    }
    string(s) { const b = Buffer.from(s, 'utf8'); return this.entry('string', cat(b.length, b)); }
    uint(n) { return this.entry('uint', u30(n)); }
    int(n) { return this.entry('int', u30(n)); }
    namespace(name) { return this.entry('namespace', cat(byte(PACKAGE), this.string(name))); }
    /** 公开名字，如 name('com.robot.core.info', 'AchieveInfo')；成员名的包为空串。 */
    name(pkg, local) { return this.entry('multiname', cat(byte(QNAME), this.namespace(pkg), this.string(local))); }
    text(index) { const raw = this.pools.string[index - 1]; if (!raw) return ''; let p = 0; while (raw[p++] & 128); return raw.toString('utf8', p); }
    local(index) {
        const raw = this.pools.multiname[index - 1]; if (!raw || ![7, 13].includes(raw[0])) return null;
        const keep = [this.bytes, this.p]; this.bytes = raw; this.p = 1; this.u(); const s = this.u(); [this.bytes, this.p] = keep; return this.text(s);
    }
    /** 记录各类的成员表位置和方法体位置。 */
    scan() {
        const u = () => this.u(), b = this.bytes; this.classes = []; this.bodies = new Map();
        const list = () => { const at = this.p, count = u(); return { at, count, first: this.p }; };
        this.methodList = list();
        for (let n = this.methodList.count; n--;) { const c = u(); u(); for (let i = c; i--;) u(); u(); const f = b[this.p++]; if (f & 8) for (let i = u(); i--;) { u(); this.p++; } if (f & 128) for (let i = c; i--;) u(); }
        this.methodList.end = this.p;
        for (let n = u(); n--;) { u(); for (let i = u(); i--;) { u(); u(); } }
        const traits = () => {
            const at = this.p, count = u(), first = this.p, list = [];
            for (let i = count; i--;) {
                const name = u(), kind = b[this.p++], type = kind & 15, item = { name, kind: type };
                if (type === 0 || type === 6) { u(); u(); if (u()) this.p++; } else { u(); item.method = u(); }
                if (kind & 64) for (let m = u(); m--;) u();
                list.push(item);
            }
            return { at, first, end: this.p, count, list };
        };
        const count = u();
        for (let i = 0; i < count; i++) {
            const name = u(); u(); if (b[this.p++] & 8) u(); for (let n = u(); n--;) u();
            this.classes.push({ name: this.local(name), init: u(), instance: traits() });
        }
        for (const c of this.classes) { c.staticInit = u(); c.statics = traits(); }
        for (let n = u(); n--;) { u(); traits(); }
        this.bodyList = list();
        for (let n = this.bodyList.count; n--;) {
            const method = u(), stackAt = this.p, stack = u(), stackEnd = this.p; u(); const scope = u(); u();
            const lengthAt = this.p, length = u(), codeAt = this.p; this.p += length;
            this.bodies.set(method, { stackAt, stack, stackEnd, scope, lengthAt, length, codeAt });
            for (let e = u(); e--;) { u(); u(); u(); u(); u(); } traits();
        }
        this.bodyList.end = this.p;
        if (this.p !== b.length) throw new Error('ABC 解析没有走到结尾');
    }
    find(name) { const c = this.classes.find(c => c.name === name); if (!c) throw new Error('没有类 ' + name); return c; }
    has(traits, name) { return traits.list.some(t => this.local(t.name) === name); }
    method(traits, name) { const t = traits.list.find(t => t.method !== undefined && this.local(t.name) === name); if (!t) throw new Error('没有方法 ' + name); return t; }
    splice(from, to, bytes) { this.edits.push({ from, to, bytes }); }
    /** 给成员表追加 uint 字段；value 不为空时是带初始值的常量。 */
    addUints(traits, fields) {
        const add = fields.filter(([name]) => !this.has(traits, name)); if (!add.length) return false;
        this.splice(traits.at, traits.first, u30(traits.count + add.length));
        this.splice(traits.end, traits.end, cat(add.map(([name, value]) => [this.name('', name), byte(value === undefined ? 0 : 6), 0, this.name('', 'uint'),
            value === undefined ? 0 : [this.uint(value), byte(UINT_VALUE)]])));
        return true;
    }
    /**
     * 给类补几个公开的无返回值方法，每个 ABC 只能调用一次。methods: [{ name, params: [类型名编号], code, stack, locals（参数之外的局部变量个数，可省略） }]，
     * code 接在 getlocal0 pushscope 之后、returnvoid 之前；作用域深度取自同一个类里已有的方法。
     */
    addMethods(traits, methods) {
        if (this.addedMethods) throw new Error('addMethods 只能调用一次');
        this.addedMethods = true;
        const { scope } = this.bodies.get(traits.list.find(t => this.bodies.has(t.method)).method), first = this.methodList.count;
        const grow = (list, items) => { this.splice(list.at, list.first, u30(list.count + items.length)); this.splice(list.end, list.end, cat(items)); };
        grow(this.methodList, methods.map(({ params = [] }) => cat(params.length, this.name('', 'void'), params, 0, byte(0))));
        grow(this.bodyList, methods.map(({ params = [], code, stack, locals = 0 }, i) => {
            const bytes = cat(byte(0xd0, 0x30), code, byte(0x47));
            return cat(first + i, stack, params.length + 1 + locals, scope, scope + 1, bytes.length, bytes, 0, 0);
        }));
        grow(traits, methods.map(({ name }, i) => cat(this.name('', name), byte(1), 0, first + i)));
    }
    /** 在方法最后的 returnvoid 之前插入指令；已经插过（方法以同样的指令结尾）则不动。调用方要保证没有跳转指向末尾。 */
    append(method, code, stack) {
        const body = this.bodies.get(method), end = body.codeAt + body.length, bytes = cat(code);
        if (this.bytes[end - 1] !== 0x47) throw new Error('方法不是以 returnvoid 结尾');
        if (this.bytes.subarray(end - 1 - bytes.length, end - 1).equals(bytes)) return false;
        if (body.stack < stack) this.splice(body.stackAt, body.stackEnd, u30(stack));
        this.splice(body.lengthAt, body.codeAt, u30(body.length + bytes.length));
        this.splice(end - 1, end - 1, bytes);
        return true;
    }
    build() {
        const P = this.pools, pool = list => [list.length ? list.length + 1 : 0, list];
        let rest = this.rest;
        if (this.bytes) {
            const parts = []; let at = this.start;
            for (const e of this.edits.sort((a, b) => a.from - b.from || a.to - b.to)) { if (e.from < at) throw new Error('编辑重叠'); parts.push(this.bytes.subarray(at, e.from), e.bytes); at = e.to; }
            rest = Buffer.concat([...parts, this.bytes.subarray(at)]);
        }
        return cat(this.head, [P.int, P.uint, P.double, P.string, P.namespace, P.nsSet, P.multiname].map(pool), rest);
    }
}
/** 改一个方法的指令；edit 收到 { code, at(bytes), insert, replace }，不改变栈深度。已经打过补丁（出现 mark）则不动。 */
function patchMethod(abc, method, mark, edit) {
    const body = abc.bodies.get(method), code = abc.bytes.subarray(body.codeAt, body.codeAt + body.length);
    if (code.includes(mark)) return false;
    const at = bytes => { const i = code.indexOf(bytes); if (i < 0 || code.indexOf(bytes, i + 1) >= 0) throw new Error('指令位置不唯一：' + bytes.toString('hex')); return i; };
    let next = code;
    for (const { from, to, bytes } of edit(code, at).sort((a, b) => b.from - a.from)) next = Buffer.concat([next.subarray(0, from), bytes, next.subarray(to)]);
    abc.splice(body.lengthAt, body.codeAt + body.length, cat(next.length, next));
    return true;
}

module.exports = { Abc, u30, cat, byte, patchMethod };
