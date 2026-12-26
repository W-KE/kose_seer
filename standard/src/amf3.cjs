'use strict';
/** 官方主程序里的配置表是 zlib 压过的 AMF3。读出来的对象是普通对象，类名和成员顺序记在 TRAITS 上。 */
const TRAITS = Symbol('traits');
function readAmf3(b) {
  let p = 0; const strings = [], objects = [], traits = [];
  const u29 = () => { let v = 0; for (let i = 0; i < 3; i++) { const c = b[p++]; v = v << 7 | c & 127; if (c < 128) return v; } return v << 8 | b[p++]; };
  const str = () => { const n = u29(); if (!(n & 1)) return strings[n >> 1]; const s = b.toString('utf8', p, p += n >> 1); if (s) strings.push(s); return s; };
  const value = () => {
    const t = b[p++];
    switch (t) {
      case 0: case 1: return null; case 2: return false; case 3: return true;
      case 4: { const v = u29(); return v & 0x10000000 ? v - 0x20000000 : v; }
      case 5: p += 8; return b.readDoubleBE(p - 8);
      case 6: return str();
      case 9: { const n = u29(); if (!(n & 1)) return objects[n >> 1]; const a = []; objects.push(a); for (let k; (k = str());) a[k] = value(); for (let i = 0; i < n >> 1; i++) a.push(value()); return a; }
      case 10: {
        const n = u29(); if (!(n & 1)) return objects[n >> 1]; let tr;
        if (!(n & 2)) tr = traits[n >> 2]; else { tr = { dynamic: !!(n & 8), name: str(), keys: [] }; for (let i = 0; i < n >> 4; i++) tr.keys.push(str()); traits.push(tr); }
        const o = { [TRAITS]: tr }; objects.push(o); for (const k of tr.keys) o[k] = value(); if (tr.dynamic) for (let k; (k = str());) o[k] = value(); return o;
      }
      default: throw new Error(`AMF3 类型 ${t} 不支持`);
    }
  };
  return value();
}
/**
 * 在一个数组末尾追加几个同类对象。原有字节一个不动（客户端按类名还原对象，重新编码会丢类名）；
 * 新对象的类名、成员顺序照第一个元素，字符串都直接写出，不引用前面的表。
 */
function appendAmf3(b, rows) {
  const read = (at, n = 0) => { for (let i = 0; i < 3; i++) { const c = b[at++]; n = n << 7 | c & 127; if (c < 128) return [n, at]; } return [n << 8 | b[at], at + 1]; };
  const u29 = v => Buffer.from(v < 0x80 ? [v] : v < 0x4000 ? [v >> 7 | 128, v & 127] : v < 0x200000 ? [v >> 14 | 128, v >> 7 & 127 | 128, v & 127] : [v >> 22 & 127 | 128, v >> 15 & 127 | 128, v >> 8 & 127 | 128, v & 255]);
  const str = s => { const x = Buffer.from(s); return Buffer.concat([u29(x.length * 2 + 1), x]); }, byte = n => Buffer.from([n]);
  const first = readAmf3(b)[0]?.[TRAITS]; if (b[0] !== 9 || !first) throw new Error('不是对象数组'); const [head, body] = read(1); if (b[body] !== 1) throw new Error('不是对象数组');
  const value = v => {
    if (typeof v === 'string') return Buffer.concat([byte(6), str(v)]);
    if (Number.isInteger(v) && v >= -0x10000000 && v < 0x10000000) return Buffer.concat([byte(4), u29(v & 0x1fffffff)]);
    if (typeof v === 'number') { const x = Buffer.alloc(9); x[0] = 5; x.writeDoubleBE(v, 1); return x; }
    throw new Error(`AMF3 写不了 ${v}`);
  };
  const object = row => Buffer.concat([byte(10), u29(first.keys.length << 4 | (first.dynamic ? 8 : 0) | 3), str(first.name), ...first.keys.map(str), ...first.keys.map(k => value(row[k])), ...first.dynamic ? [str('')] : []]);
  return Buffer.concat([byte(9), u29(((head >> 1) + rows.length) * 2 + 1), b.subarray(body), ...rows.map(object)]);
}
module.exports = { readAmf3, appendAmf3, TRAITS };
