'use strict';
/**
 * 界面通用字体文件的读取和检查。浏览器里的 Ruffle 只会用这一个字体，缺哪个字就空着，不会去别的字体里找；
 * 有的中文字体（例如 Droid Sans Fallback）没有数字和英文，界面上的数值就全部看不见。
 */
/** 页面按这个名字找字体。 */
const NAME = 'SeerUI';
const ESSENTIAL = '0123456789:/+-%ABCXYZabcxyz：威力攻击';
/** 字体集合（.ttc）取出其中第 index 个，另拼成单个字体文件；本来就是单个字体的原样返回。 */
function single(b, index = 0) {
  if (b.toString('latin1', 0, 4) !== 'ttcf') return b;
  const at = b.readUInt32BE(12 + index * 4), n = b.readUInt16BE(at + 4), head = Buffer.from(b.subarray(at, at + 12 + n * 16)), parts = [head]; let size = head.length;
  for (let i = 0; i < n; i++) { const p = 12 + i * 16, from = head.readUInt32BE(p + 8), len = head.readUInt32BE(p + 12), pad = -len & 3; head.writeUInt32BE(size, p + 8); parts.push(b.subarray(from, from + len), Buffer.alloc(pad)); size += len + pad; }
  return Buffer.concat(parts);
}
/**
 * 把字体自带的名字全部换成 NAME。Ruffle 用字体里排在最前面的全名登记，各字体的次序和语言不一样
 * （文泉驿微米黑排第一的是繁体名），按原名去找很容易对不上，对不上时所有通用文字都会空白。
 */
function rename(b) {
  const text = Buffer.from(NAME, 'utf16le').swap16(), ids = [1, 4, 6], t = Buffer.alloc(6 + ids.length * 12); t.writeUInt16BE(ids.length, 2); t.writeUInt16BE(t.length, 4);
  ids.forEach((id, i) => [3, 1, 0x409, id, text.length, 0].forEach((v, k) => t.writeUInt16BE(v, 6 + i * 12 + k * 2)));
  const head = Buffer.from(b.subarray(0, 12 + b.readUInt16BE(4) * 16)), pad = Buffer.alloc(-b.length & 3); let p = 12; while (p < head.length && head.toString('latin1', p, p + 4) !== 'name') p += 16; if (p >= head.length) throw new Error('字体里没有 name 表');
  head.writeUInt32BE(b.length + pad.length, p + 8); head.writeUInt32BE(t.length + text.length, p + 12); return Buffer.concat([head, b.subarray(head.length), pad, t, text]);
}
/** 字体文件 → 发给页面的字体。 */
const prepare = b => rename(single(b));
const table = (b, tag) => { for (let i = 0, n = b.readUInt16BE(4); i < n; i++) { const p = 12 + i * 16; if (b.toString('latin1', p, p + 4) === tag) return b.subarray(b.readUInt32BE(p + 8), b.readUInt32BE(p + 8) + b.readUInt32BE(p + 12)); } throw new Error(`字体里没有 ${tag} 表`); };
/** text 里这个字体没有的字。只看各种字体都有的格式 4 字符表。 */
function lacks(font, text = ESSENTIAL) {
  const c = table(font, 'cmap'); let t; for (let i = 0; i < c.readUInt16BE(2); i++) { const s = c.subarray(c.readUInt32BE(8 + i * 8)); if (s.readUInt16BE(0) === 4 && c.readUInt16BE(4 + i * 8) !== 1) t = s; } if (!t) throw new Error('字体没有可用的字符表');
  const n = t.readUInt16BE(6) / 2, u = (part, i) => t.readUInt16BE(14 + part * n * 2 + (part ? 2 : 0) + i * 2);
  const glyph = ch => { for (let i = 0; i < n; i++) if (u(0, i) >= ch) { const start = u(1, i), delta = u(2, i), range = u(3, i); if (start > ch) return 0; if (!range) return ch + delta & 65535; const g = t.readUInt16BE(16 + 3 * n * 2 + i * 2 + range + (ch - start) * 2); return g && g + delta & 65535; } return 0; };
  return [...text].filter(ch => !glyph(ch.codePointAt(0))).join('');
}
module.exports = { ESSENTIAL, NAME, single, prepare, lacks };
