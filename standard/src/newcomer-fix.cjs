'use strict';
/**
 * 重新打开新手剧情的入口。官方后来把“是不是新手”（NewSeerTaskController.isNewseer2020）写死成否，剧情本身还留在客户端里。
 * 发送核心库时把它改回“没做完就是新手”，即 !isNewseer2020Done。归档里的原文件不动。
 *
 * 另外改引导表里的一处：最后一步开头“点精灵按钮”的箭头标了 skip，只有断线重进才显示。连着玩下来时背包已经关了，
 * 没有箭头，剧情一声不响地等玩家自己打开背包，看着像卡住；真打开了又会连推两步，把“拖到首位”跳过去。
 * 去掉标记，让箭头总是显示，就和断线重进走同一条路。第 10 步也有 skip，那时背包还开着，不用改。
 */
const Abc = require('./abc.cjs'), CLASS = 'NewSeerTaskController', GETTER = 'isNewseer2020', DONE = 'isNewseer2020Done', BINARY = 87, LAST = '<steps step="28"', SKIP = 'skip="1"';
function patch(b) {
  const a = Abc.parse(b), body = a.bodies.get(a.classes.find(c => c.name === CLASS)?.statics[GETTER]), done = a.names.findIndex(n => n?.kind === 7 && n.name === DONE); if (!body || done < 1) throw new Error('没有找到新手判断');
  if (!b.subarray(body.start, body.end).equals(Buffer.from([0xd0, 0x30, 0x27, 0x48]))) throw new Error('新手判断与预期不同');
  return Abc.splice(b, [Abc.replaceCode(body, [0xd0, 0x30, 0xd0, 0x66, ...Abc.u30(done), 0x96, 0x48])]);
}
/** 去掉最后一步第一小步的 skip。 */
function guide(d) {
  const from = d.indexOf(LAST), at = d.indexOf(SKIP, from); if (from < 0 || at < 0 || at > d.indexOf('/>', from)) throw new Error('新手引导表与预期不同');
  return Buffer.concat([d.subarray(0, at), Buffer.from('skip="0"'), d.subarray(at + SKIP.length)]);
}
function fix(raw) {
  const swf = Abc.open(raw), name = Buffer.from(DONE), edits = [];
  for (const t of Abc.tags(swf.body)) {
    if (t.code === 82 && t.data.includes(name)) { const skip = t.data.indexOf(0, 4) + 1; edits.push(Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, skip), patch(t.data.subarray(skip))]))); }
    else if (t.code === BINARY && t.data.includes(LAST)) edits.push(Abc.replaceTag(t, guide(t.data)));
  }
  if (edits.length !== 2) throw new Error('没有找到新手判断和引导表'); return swf.close(Abc.splice(swf.body, edits));
}
module.exports = { fix, patch, guide };
