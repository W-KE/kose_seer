'use strict';
/**
 * 主宠本源的小游戏结束后，官方回到新手村那一版面板（ThreePetRedoNewMainPanel）；那一版的价格是 60、30，也没有完全体的入口。
 * 这里改成回到打开它的 ThreePetRedoPanel（80、40），一套流程只用一个面板。归档里的原文件不动。
 */
const zlib = require('node:zlib');
const FILES = ['Start', 'End'].map(n => `/module/com/robot/module/app/ThreePetRedoGame${n}Panel.swf`), FROM = 'ThreePetRedoNewMainPanel', TO = 'ThreePetRedoPanel', ABC = 82;
const { tags, splice, replaceTag } = require('./abc.cjs'), pooled = s => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)]);
/** raw 为官方面板原文。这两个面板是普通的 CWS 文件，要换的名字在字符串表里只出现一次。 */
function fix(raw) {
  if (raw.toString('latin1', 0, 3) !== 'CWS') throw new Error('面板格式与预期不同'); const body = zlib.inflateSync(raw.subarray(8)), from = pooled(FROM), edits = [];
  for (const t of tags(body)) { if (t.code !== ABC) continue; const at = t.data.indexOf(from); if (at < 0) continue; if (t.data.indexOf(from, at + 1) >= 0) throw new Error('面板内容与预期不同'); edits.push(replaceTag(t, splice(t.data, [[at, at + from.length, pooled(TO)]]))); }
  if (edits.length !== 1) throw new Error('没有找到面板代码'); const out = splice(body, edits), head = Buffer.from(raw.subarray(0, 8)); head.write('FWS', 0, 'latin1'); head.writeUInt32LE(out.length + 8, 4); return Buffer.concat([head, out]);
}
module.exports = { FILES, FROM, TO, fix };
