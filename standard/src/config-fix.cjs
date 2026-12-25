'use strict';
/**
 * 改客户端的场景图标配置。resource/xml/prexml.swf 其实是 ZIP，里面的 mapobject_config.xml 写着每个场景图标点了做什么。
 * 精灵中心的“三主宠进阶”和另外两张地图的“三主宠超进化”原来的面板官方已经下架，只剩一句“请前往微端”并跳到官网；这里改成打开精灵进化仓。归档里的原文件不动。
 */
const zlib = require('node:zlib');
const FILE = '/resource/xml/prexml.swf', ENTRY = 'mapobject_config.xml';
const ICONS = [['type="func">threePetRedoBtn<', 'type="module">app/EvolvePetPanel<']];
const crc32 = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 8; k--;) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
/** 换掉 ZIP 里一个文件的内容，其余文件的压缩数据原样搬过来。 */
function replaceEntry(zip, name, change) {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06')); if (end < 0) throw new Error('不是 ZIP'); const count = zip.readUInt16LE(end + 10), files = [], heads = []; let p = zip.readUInt32LE(end + 16), at = 0, found = false;
  for (let i = 0; i < count; i++) {
    const n = zip.readUInt16LE(p + 28), size = 46 + n + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32), head = Buffer.from(zip.subarray(p, p + size)), local = zip.readUInt32LE(p + 42), title = head.subarray(46, 46 + n); p += size;
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28); let data = zip.subarray(from, from + head.readUInt32LE(20));
    if (title.toString() === name) { const old = head.readUInt16LE(10) ? zlib.inflateRawSync(data) : data, text = change(old); data = zlib.deflateRawSync(text); found = true; head.writeUInt16LE(8, 10); head.writeUInt32LE(crc32(text), 16); head.writeUInt32LE(data.length, 20); head.writeUInt32LE(text.length, 24); }
    head.writeUInt16LE(head.readUInt16LE(8) & ~8, 8); head.writeUInt32LE(at, 42); // 长度直接写在文件头里，不用尾随的数据描述
    const start = Buffer.alloc(30); start.write('PK\x03\x04', 'latin1'); head.copy(start, 4, 6, 30); files.push(start, title, data); heads.push(head); at += 30 + n + data.length;
  }
  if (!found) throw new Error(`没有 ${name}`); const dir = Buffer.concat(heads), tail = Buffer.from(zip.subarray(end)); tail.writeUInt32LE(dir.length, 12); tail.writeUInt32LE(at, 16); return Buffer.concat([...files, dir, tail]);
}
/** raw 为官方文件原文，返回改好的 ZIP。 */
const fix = raw => replaceEntry(raw, ENTRY, b => { let s = b.toString('utf8'); for (const [from, to] of ICONS) { if (s.split(from).length !== 3) throw new Error('场景配置与预期不同'); s = s.replaceAll(from, to); } return Buffer.from(s); });
module.exports = { FILE, ENTRY, fix, replaceEntry };
