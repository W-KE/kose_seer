'use strict';
/** 读改 SWF 里的 AS3 字节码（ABC）。只解析到能找出“某个类的某个方法”的代码段，并把代码段换掉重新拼好。 */
const zlib = require('node:zlib');
/** 官方 DLL 是 7 字节头加 zlib 压缩的 SWF；返回未压缩的 SWF 正文（文件头 8 字节之后）和重新包装的函数。 */
function open(raw) {
  const swf = zlib.inflateSync(raw.subarray(7)), sig = swf.toString('latin1', 0, 3); if (sig !== 'CWS' && sig !== 'FWS') throw new Error('不认识的 DLL 格式');
  const body = sig === 'CWS' ? zlib.inflateSync(swf.subarray(8)) : swf.subarray(8);
  return { body, close(b) { const h = Buffer.from(swf.subarray(0, 8)); h.write('FWS', 0, 'latin1'); h.writeUInt32LE(b.length + 8, 4); return Buffer.concat([raw.subarray(0, 7), zlib.deflateSync(Buffer.concat([h, b]))]); } };
}
/** SWF 正文里的各个标签：{ code, start（标签头）, data, end } */
function* tags(b) {
  let p = Math.ceil((5 + (b[0] >> 3) * 4) / 8) + 4;
  while (p < b.length) { const start = p, h = b.readUInt16LE(p); p += 2; let n = h & 63; if (n === 63) { n = b.readUInt32LE(p); p += 4; } yield { code: h >> 6, start, data: b.subarray(p, p + n), end: p + n }; p += n; }
}
const u30 = n => { const out = []; do { out.push(n & 127 | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return out; };
/** 解析一段 ABC：名字池和每个方法体的位置。 */
function parse(b) {
  let p = 4; const u = () => { let r = 0, s = 0, x; do { x = b[p++]; r |= (x & 127) << s; s += 7; } while (x & 128 && s < 35); return r >>> 0; };
  const pool = f => { const a = [null]; for (let i = 1, n = u(); i < n; i++) a.push(f()); return a; };
  const ints = pool(() => u() | 0); pool(u); pool(() => { p += 8; }); const stringsAt = p, strings = pool(() => { const n = u(); p += n; return b.toString('utf8', p - n, p); }), stringsEnd = p;
  const spaces = pool(() => ({ kind: b[p++], name: strings[u()] })); pool(() => { for (let n = u(); n--;) u(); });
  const namesAt = p, names = pool(() => {
    const kind = b[p++]; if (kind === 7 || kind === 13) { const space = u(); return { kind, space, ns: spaces[space], name: strings[u()] }; } if (kind === 15 || kind === 16) return { kind, name: strings[u()] }; if (kind === 17 || kind === 18) return { kind };
    if (kind === 9 || kind === 14) { const name = strings[u()]; u(); return { kind, name }; } if (kind === 27 || kind === 28) { u(); return { kind }; } if (kind === 29) { u(); for (let n = u(); n--;) u(); return { kind }; } throw new Error(`不认识的名字种类 ${kind}`);
  }), namesEnd = p;
  const methods = u(); for (let i = 0; i < methods; i++) { const n = u(); u(); for (let k = n; k--;) u(); u(); const f = b[p++]; if (f & 8) for (let k = u(); k--;) { u(); p++; } if (f & 128) for (let k = n; k--;) u(); }
  for (let n = u(); n--;) { u(); for (let k = u(); k--;) { u(); u(); } }
  const traits = (consts = {}) => { const out = {}; for (let n = u(); n--;) { const name = names[u()]?.name, k = b[p++], t = k & 15; u(); const v = u(); if (t === 0 || t === 6) { const at = u(); if (at && b[p++] === 3) consts[name] = ints[at]; } else out[name] = v; if (k & 64) for (let m = u(); m--;) u(); } return out; };
  const classes = [], nc = u(); for (let i = 0; i < nc; i++) { const { name, ns } = names[u()] || {}; u(); if (b[p++] & 8) u(); for (let k = u(); k--;) u(); const init = u(); classes.push({ name, space: ns?.name, init, methods: traits() }); }
  for (let i = 0; i < nc; i++) { const c = classes[i]; c.staticInit = u(); c.consts = {}; c.statics = traits(c.consts); } for (let n = u(); n--;) { u(); traits(); }
  const bodies = new Map(); for (let n = u(); n--;) { const m = u(); u(); u(); u(); u(); const at = p, len = u(), start = p; p += len; bodies.set(m, { at, start, end: p }); for (let k = u(); k--;) for (let i = 5; i--;) u(); traits(); }
  if (p !== b.length) throw new Error('字节码没有读到末尾'); return { names, strings, ints, classes, bodies, pools: { strings: [stringsAt, stringsEnd, strings.length], names: [namesAt, namesEnd, names.length] } };
}
/** 在 b 里做一组互不重叠的替换：[起, 止, 新内容]。 */
function splice(b, edits) { const out = []; let p = 0; for (const [from, to, bytes] of [...edits].sort((x, y) => x[0] - y[0])) { out.push(b.subarray(p, from), Buffer.from(bytes)); p = to; } return Buffer.concat([...out, b.subarray(p)]); }
/** 换掉方法的代码。 */
const replaceCode = (body, code) => [body.at, body.end, [...u30(code.length), ...code]];
/** 往名字池里加一个与 like 同一命名空间的名字，返回它的编号和需要的替换。 */
function addName(b, a, name, like) {
  const s = Buffer.from(name), [sa, se, sn] = a.pools.strings, [na, ne, nn] = a.pools.names, width = n => u30(n).length;
  return { index: nn, edits: [[sa, sa + width(sn), u30(sn + 1)], [se, se, [...u30(s.length), ...s]], [na, na + width(nn), u30(nn + 1)], [ne, ne, [7, ...u30(like.space), ...u30(sn)]]] };
}
/** 换掉一个标签的内容（一律用长标签头）。 */
const replaceTag = (t, data) => { const h = Buffer.alloc(6); h.writeUInt16LE(t.code << 6 | 63); h.writeUInt32LE(data.length, 2); return [t.start, t.end, Buffer.concat([h, data])]; };
module.exports = { open, tags, parse, u30, splice, replaceCode, addName, replaceTag };
