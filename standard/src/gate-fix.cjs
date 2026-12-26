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
/** 官方把老场景整个换成新的（地图表的 replaceMapId）；这里列出的仍能进。 */
function mapXml(s) {
  for (const id of Open.maps) { const next = s.replace(new RegExp(`(<map id="${id}"[^>]*?)\\s+replaceMapId="\\d+"`), '$1'); if (next === s) throw new Error(`地图表里没有要放行的 ${id}`); s = next; } return s;
}
function maps(raw) {
  const swf = Abc.open(raw), edits = [];
  for (const t of Abc.tags(swf.body)) if (t.code === BINARY && Open.maps.some(id => t.data.includes(`<map id="${id}"`) && t.data.includes('replaceMapId'))) edits.push(Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, HEAD), Buffer.from(mapXml(t.data.toString('utf8', HEAD)))])));
  if (!edits.length) throw new Error('没有找到地图表'); return swf.close(Abc.splice(swf.body, edits));
}
/**
 * 旧场景的脚本进场时都会弹“精灵太空站已消失在时空中”，点确认就被送走。把 Open.scenes 这几个场景里的这句换成空指令，长度不变。
 */
const RETIRED = '精灵太空站已消失在时空中', NOP = 0x02, GETLEX = 0x60, PUSHSTRING = 0x2c, NEWFUNCTION = 0x40, CALLVOID = 0x4f;
function scenes(raw) {
  const swf = Abc.open(raw), body = Buffer.from(swf.body), left = new Set(Open.scenes.map(id => `MapProcess_${id}`));
  for (const t of Abc.tags(body)) {
    if (t.code !== 82) continue; let q = 4; while (t.data[q++]); const data = t.data.subarray(q), abc = Abc.parse(data), at = abc.strings.findIndex(s => s?.startsWith(RETIRED)); if (at < 0) continue; const push = Buffer.from([PUSHSTRING, ...Abc.u30(at)]);
    for (const c of abc.classes) {
      if (!left.has(c.name)) continue; const m = abc.bodies.get(c.methods.init); if (!m) continue; const code = data.subarray(m.start, m.end), i = code.indexOf(push); if (i < 0) continue;
      /** 这句是 getlex Alarm、pushstring、newfunction、callvoid show(2)：往前找 getlex，往后数两条。 */
      let from = i - 1; while (from >= 0 && code[from] !== GETLEX) from--; const skip = p => { while (code[p++] & 128); return p; }; let to = i + push.length; if (from < 0 || code[to] !== NEWFUNCTION) continue; to = skip(to + 1); if (code[to] !== CALLVOID) continue; to = skip(skip(to + 1));
      code.fill(NOP, from, to); left.delete(c.name);
    }
  }
  if (left.size) throw new Error(`没有找到要拿掉提示的场景：${[...left].join('、')}`); return swf.close(body);
}
module.exports = { Open, scenes, bookXml, mapXml, maps, panels, times: raw => replaceEntry(raw, ENTRY, timetable), timetable };
