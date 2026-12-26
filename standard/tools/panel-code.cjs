'use strict';
/** 读一个官方面板的字节码，找出它发什么命令、打开哪些面板、用哪些素材。只按顺序走一遍指令并跟踪栈上的常量，不执行、不看分支；运行时才算出来的参数记为 null。 */
const zlib = require('node:zlib'), { tags, parse } = require('../src/abc.cjs');
/** 去掉官方的几种包装，得到 SWF 正文；不是 SWF 的返回 null。 */
function swfBody(b) {
  for (let i = 0; i < 3; i++) {
    const sig = b.toString('latin1', 0, 3); if (sig === 'FWS') return b.subarray(8); if (sig === 'CWS') return zlib.inflateSync(b.subarray(8), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    let next = null; for (const at of [7, 0, 4, 8]) if (b[at] === 0x78) try { next = zlib.inflateSync(b.subarray(at)); break; } catch {} if (!next) return null; b = next;
  }
  return null;
}
/** SWF 里的各段 ABC。 */
function* programs(body) { for (const t of tags(body)) { if (t.code === 82) { let q = 4; while (t.data[q++]); yield t.data.subarray(q); } else if (t.code === 72) yield t.data; if (!t.code) break; } }
const ONE = new Set([4, 5, 6, 8, 0x25, 0x2c, 0x2d, 0x2e, 0x2f, 0x31, 0x40, 0x41, 0x42, 0x49, 0x53, 0x55, 0x56, 0x58, 0x59, 0x5a, 0x5d, 0x5e, 0x5f, 0x60, 0x61, 0x62, 0x63, 0x65, 0x66, 0x68, 0x6a, 0x6c, 0x6d, 0x6e, 0x6f, 0x80, 0x86, 0x92, 0x94, 0xb2, 0xc2, 0xc3, 0xf0, 0xf1, 0xf2]);
const TWO = new Set([0x32, 0x43, 0x44, 0x45, 0x46, 0x4a, 0x4c, 0x4e, 0x4f]);
/** 弹出几个、压入几个未知值；没列的是不动栈或单独处理的。 */
const PLAIN = { 0x07: [1, 0], 0x11: [1, 0], 0x12: [1, 0], 0x0c: [2, 0], 0x0d: [2, 0], 0x0e: [2, 0], 0x0f: [2, 0], 0x13: [2, 0], 0x14: [2, 0], 0x15: [2, 0], 0x16: [2, 0], 0x17: [2, 0], 0x18: [2, 0], 0x19: [2, 0], 0x1a: [2, 0], 0x1b: [1, 0], 0x1c: [1, 0], 0x1e: [2, 1], 0x1f: [2, 1], 0x20: [0, 1], 0x21: [0, 1], 0x23: [2, 1], 0x28: [0, 1], 0x29: [1, 0], 0x30: [1, 0], 0x32: [0, 1], 0x48: [1, 0], 0x57: [0, 1], 0x59: [1, 1], 0x5a: [0, 1], 0x64: [0, 1], 0x65: [0, 1], 0x6c: [1, 1], 0x6d: [2, 0], 0x6e: [0, 1], 0x6f: [1, 0], 0x87: [2, 1], 0x90: [1, 1], 0x91: [1, 1], 0x93: [1, 1], 0x95: [1, 1], 0x96: [1, 1], 0x97: [1, 1], 0xb1: [2, 1], 0xb2: [1, 1], 0xb3: [2, 1], 0xb4: [2, 1], 0xc0: [1, 1], 0xc1: [1, 1], 0xc4: [1, 1], 0x03: [1, 0], 0x58: [1, 1] };
for (let op = 0xa1; op <= 0xb0; op++) PLAIN[op] = [2, 1]; for (const op of [0xc5, 0xc6, 0xc7]) PLAIN[op] = [2, 1];
/** 依次给出方法里的调用和赋值：{ kind: 'call' | 'set', name, on, args }。常量是数字或字符串，数组是 JS 数组，类和属性是 { path }，拼出来的字符串是 { text }，其余 null。 */
function* events(abc, data, method, seen = new Set()) {
  const body = abc.bodies.get(method); if (!body || seen.has(method)) return; seen.add(method);
  let p = body.start; const { names, strings, ints } = abc, stack = [], locals = [], inner = [];
  const u = () => { let r = 0, s = 0, x; do { x = data[p++]; r |= (x & 127) << s; s += 7; } while (x & 128 && s < 35); return r >>> 0; }, pop = () => stack.length ? stack.pop() : null, take = n => { const a = []; while (n-- > 0) a.unshift(pop()); return a; };
  /** 运行时才定的名字还要从栈上取。 */
  const named = i => { const n = names[i] || {}, extra = { 15: 1, 16: 1, 17: 2, 18: 2, 27: 1, 28: 1 }[n.kind] || 0; let key = null; for (let k = extra; k--;) key = pop(); return n.name ?? (typeof key === 'string' ? key : null); };
  while (p < body.end) {
    const op = data[p++]; let a = 0, b = 0;
    if (ONE.has(op)) a = u(); else if (TWO.has(op)) { a = u(); b = u(); } else if (op >= 0x0c && op <= 0x1a) p += 3; else if (op === 0x1b) { p += 3; p += 3 * (u() + 1); } else if (op === 0x24) a = data.readInt8(p++); else if (op === 0xef) { p++; u(); p++; u(); }
    const plain = PLAIN[op]; if (plain) { take(plain[0]); if (plain[1]) stack.push(null); continue; }
    switch (op) {
      case 0x24: stack.push(a); break; case 0x25: stack.push(a << 16 >> 16); break; case 0x2c: stack.push(strings[a] ?? ''); break; case 0x2d: stack.push(ints[a]); break; case 0x2e: case 0x2f: case 0x31: stack.push(null); break;
      case 0x26: stack.push(1); break; case 0x27: stack.push(0); break;
      case 0x2a: { const v = pop(); stack.push(v, v); break; } case 0x2b: { const y = pop(), x = pop(); stack.push(y, x); break; }
      case 0x40: inner.push(a); stack.push(null); break;
      case 0x41: { take(a); pop(); pop(); stack.push(null); break; } case 0x42: { take(a); pop(); stack.push(null); break; } case 0x49: { const args = take(a); pop(); yield { kind: 'call', name: 'super', on: null, args }; break; } case 0x53: take(a); break;
      case 0x55: take(a * 2); stack.push(null); break; case 0x56: stack.push(take(a)); break;
      case 0x5d: case 0x5e: { const n = named(a); stack.push({ path: n, found: true }); break; } case 0x5f: stack.push(null); break; case 0x60: stack.push({ path: names[a]?.name }); break;
      case 0x62: stack.push(locals[a] ?? null); break; case 0x63: locals[a] = pop(); break; case 0xd0: stack.push({ path: 'this' }); break; case 0xd1: case 0xd2: case 0xd3: stack.push(locals[op - 0xd0] ?? null); break; case 0xd4: case 0xd5: case 0xd6: case 0xd7: locals[op - 0xd4] = pop(); break;
      case 0x61: case 0x68: case 0x05: { const value = pop(), name = named(a); pop(); yield { kind: 'set', name, value }; break; }
      case 0x66: case 0x04: { const name = named(a), on = pop(); stack.push(on?.path && on.path !== 'this' && !on.found ? { path: `${on.path}.${name}` } : { path: name }); break; }
      case 0x6a: named(a); pop(); stack.push(null); break;
      case 0x43: case 0x44: take(b); pop(); stack.push(null); break;
      case 0x45: case 0x4e: case 0x46: case 0x4c: case 0x4f: case 0x4a: { const args = take(b), name = named(a), on = pop(); if (op !== 0x4e && op !== 0x4f) stack.push({ path: `${name}()`, args }); yield { kind: 'call', name, on: on?.path ?? null, args }; break; }
      case 0xa0: { const y = pop(), x = pop(), t = v => typeof v === 'string' || typeof v === 'number' ? String(v) : v?.text ?? '*'; stack.push(typeof x === 'string' && typeof y === 'string' ? x + y : typeof x === 'number' && typeof y === 'number' ? x + y : typeof x === 'string' || typeof y === 'string' || x?.text || y?.text ? { text: t(x) + t(y) } : null); break; }
      default: break;
    }
  }
  for (const m of inner) yield* events(abc, data, m, seen);
}
module.exports = { swfBody, programs, events, parse };
