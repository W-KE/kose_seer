'use strict';
/**
 * 把头像、元神珠这类单帧的图改成场景图标能用的三帧。场景图标平时是一张截图，鼠标移上去才把原图切到第 2 帧、移开切到第 3 帧，
 * 靠这两帧重新摆出内容；单帧的图一碰就空了，也点不到。这里让第 2、3 帧先撤下再重摆一遍。归档里的原文件不动。
 */
const zlib = require('node:zlib'), { tags, splice, replaceTag } = require('./abc.cjs');
const SPRITE = 39, PLACE = new Set([26, 70]), REMOVE = 28, SHOW = 1, SYMBOLS = 76, HEAD = 4;
/** 名叫 item 的那个影片剪辑的编号。 */
function itemId(list) { const t = list.find(v => v.code === SYMBOLS); for (let p = 2; t && p < t.data.length;) { const end = t.data.indexOf(0, p + 2); if (t.data.toString('latin1', p + 2, end) === 'item') return t.data.readUInt16LE(p); p = end + 1; } return 0; }
/** 影片剪辑里的标签。 */
function* inner(b) { for (let p = HEAD; p + 2 <= b.length;) { const h = b.readUInt16LE(p), long = (h & 63) === 63, n = long ? b.readUInt32LE(p + 2) : h & 63, end = p + (long ? 6 : 2) + n; yield { code: h >> 6, raw: b.subarray(p, end), data: b.subarray(end - n, end) }; p = end; } }
function fix(raw) {
  if (raw.toString('latin1', 0, 3) !== 'CWS') throw new Error('图标格式与预期不同'); const body = zlib.inflateSync(raw.subarray(8)), list = [...tags(body)], id = itemId(list), t = list.find(v => v.code === SPRITE && v.data.readUInt16LE(0) === id); if (!t || t.data.readUInt16LE(2) !== 1) throw new Error('图标内容与预期不同');
  const places = [...inner(t.data)].filter(v => PLACE.has(v.code)), show = Buffer.from([SHOW << 6 & 255, SHOW >> 2]), first = Buffer.concat(places.map(v => v.raw));
  // 两种摆放标签里，层号的位置差一个字节
  const clear = Buffer.concat(places.map(v => { const b = Buffer.alloc(4); b.writeUInt16LE(REMOVE << 6 | 2); v.data.copy(b, 2, v.code === 70 ? 2 : 1, v.code === 70 ? 4 : 3); return b; })), again = [clear, first, show], head = Buffer.from(t.data.subarray(0, HEAD)); head.writeUInt16LE(3, 2);
  const out = splice(body, [replaceTag(t, Buffer.concat([head, first, show, ...again, ...again, Buffer.alloc(2)]))]), h = Buffer.from(raw.subarray(0, 8)); h.write('FWS', 0, 'latin1'); h.writeUInt32LE(out.length + 8, 4); return Buffer.concat([h, out]);
}
module.exports = { fix };
