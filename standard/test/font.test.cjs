'use strict';
const test = require('node:test'), assert = require('node:assert'), F = require('../src/font.cjs');
/** 只有一张字符表的小字体：ranges 是 [[起, 止]]，按顺序编字形号。 */
function font(ranges) {
  const segs = [...ranges, [0xffff, 0xffff]], n = segs.length, u16 = v => [v >> 8 & 255, v & 255], u32 = v => [...u16(v >>> 16), ...u16(v & 65535)]; let g = 1;
  const deltas = segs.map(([a, b]) => { if (a === 0xffff) return 1; const d = g - a & 65535; g += b - a + 1; return d; });
  const body = [...u16(4), ...u16(16 + n * 8), ...u16(0), ...u16(n * 2), ...u16(0), ...u16(0), ...u16(0), ...segs.flatMap(s => u16(s[1])), ...u16(0), ...segs.flatMap(s => u16(s[0])), ...deltas.flatMap(u16), ...segs.flatMap(() => u16(0))];
  const cmap = [...u16(0), ...u16(1), ...u16(3), ...u16(1), ...u32(12), ...body];
  // 自带的名字表里只有一个别的名字
  const name = [...u16(0), ...u16(1), ...u16(18), ...[3, 1, 0x404, 4, 4, 0].flatMap(u16), ...Buffer.from('體字', 'utf16le').swap16()], record = (tag, at, len) => [...Buffer.from(tag), 0, 0, 0, 0, ...u32(at), ...u32(len)];
  return Buffer.from([...u32(0x10000), ...u16(2), 0, 0, 0, 0, 0, 0, ...record('cmap', 44, cmap.length), ...record('name', 44 + cmap.length, name.length), ...cmap, ...name]);
}
/** 把几个字体装进一个集合。 */
function collection(list) {
  const head = Buffer.alloc(12 + list.length * 4); head.write('ttcf', 'latin1'); head.writeUInt32BE(0x10000, 4); head.writeUInt32BE(list.length, 8); let at = head.length;
  return Buffer.concat([head, ...list.map((f, i) => { head.writeUInt32BE(at, 12 + i * 4); const c = Buffer.from(f); for (const p of [20, 36]) c.writeUInt32BE(at + c.readUInt32BE(p), p); at += c.length; return c; })]);
}
const CJK = [0x4e00, 0x9fff], WIDE = [0xff1a, 0xff1a], full = font([[0x20, 0x7e], CJK, WIDE]), chineseOnly = font([CJK, WIDE]);
test('只有中文的字体会查出缺数字和英文，齐全的不会', () => { assert.equal(F.lacks(full), ''); assert.equal(F.lacks(chineseOnly), F.ESSENTIAL.replace(/[：威力攻击]/g, '')); assert.equal(F.lacks(full, '1é'), 'é'); });
test('字体集合取得出单个字体，单个字体原样返回', () => { const c = collection([chineseOnly, full]); assert.equal(F.single(full), full); assert.equal(F.lacks(F.single(c, 1)), ''); assert.notEqual(F.lacks(F.single(c)), ''); });
/** 字体里排在最前面的全名（编号 4），Ruffle 就用它登记。 */
function fullName(b) {
  for (let i = 0; i < b.readUInt16BE(4); i++) { const p = 12 + i * 16; if (b.toString('latin1', p, p + 4) !== 'name') continue; const t = b.subarray(b.readUInt32BE(p + 8), b.readUInt32BE(p + 8) + b.readUInt32BE(p + 12)), at = t.readUInt16BE(4);
    for (let k = 0; k < t.readUInt16BE(2); k++) { const r = 6 + k * 12; if (t.readUInt16BE(r) === 3 && t.readUInt16BE(r + 6) === 4) { const from = at + t.readUInt16BE(r + 10); return Buffer.from(t.subarray(from, from + t.readUInt16BE(r + 8))).swap16().toString('utf16le'); } } }
}
test('不管字体原来叫什么，发给页面的都是同一个名字，字形不受影响', () => { assert.equal(fullName(full), '體字'); for (const f of [full, collection([full, chineseOnly])]) { const out = F.prepare(f); assert.equal(fullName(out), F.NAME); assert.equal(F.lacks(out), ''); } });
