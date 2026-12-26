'use strict';
/**
 * 放行已经做好、但被官方标成“活动已结束”的活动。客户端有两道拦截：核心库里的面板名单（两份，按日期选用），和按编号查的活动时间表。
 * 只放行 data/open-events.json 里列的。归档里的原文件不动。
 */
const Abc = require('./abc.cjs'), { replaceEntry } = require('./config-fix.cjs'), Open = require('../data/open-events.json');
const BINARY = 87, HEAD = 6, MARK = 'moduleName="app/', BOOK = '<HotPet', ENTRY = 'activityTimeControl.xml';
/** 图鉴表（也有两份）：给精灵写上“前往获得”去哪个面板。 */
function bookXml(s) {
  for (const [pet, panel] of Object.entries(Open.book)) { const next = s.replace(new RegExp(`<Monster ID="${pet}"[^>]*?(?=\\s*/?>)`), tag => `${tag.replace(/\s(Redirect|Go)="[^"]*"/g, '')} Redirect="module" Go="app/${panel}"`); if (next === s) throw new Error(`图鉴里没有 ${pet}`); s = next; } return s;
}
/** 从名单里删掉这些面板的条目（两份名单合起来都要找得到），再补图鉴入口。 */
function panels(raw) {
  const swf = Abc.open(raw), edits = [], left = new Set(Open.panels);
  for (const t of Abc.tags(swf.body)) {
    if (t.code !== BINARY) continue; if (t.data.includes(BOOK)) edits.push(Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, HEAD), Buffer.from(bookXml(t.data.toString('utf8', HEAD)))]))); if (!t.data.includes(MARK)) continue; let s = t.data.toString('utf8', HEAD);
    for (const name of Open.panels) s = s.replace(new RegExp(`[ \\t]*<item\\s[^>]*moduleName="app/${name}"[^>]*/>\\r?\\n?`, 'g'), () => { left.delete(name); return ''; });
    edits.push(Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, HEAD), Buffer.from(s)])));
  }
  if (!edits.length || left.size) throw new Error(`名单里没有 ${[...left].join('、') || '面板'}`); return swf.close(Abc.splice(swf.body, edits));
}
function timetable(b) {
  let s = b.toString('utf8'); for (const id of Open.times) { const next = s.replace(new RegExp(`(<item\\s+id="${id}"\\s[^>]*endTime\\s*=\\s*")[^"]*"`), '$1*"'); if (next === s) throw new Error(`时间表里没有 ${id}`); s = next; } return Buffer.from(s);
}
module.exports = { Open, bookXml, panels, times: raw => replaceEntry(raw, ENTRY, timetable), timetable };
