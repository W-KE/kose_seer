'use strict';
/**
 * 重新打开新手剧情的入口。官方后来把“是不是新手”（NewSeerTaskController.isNewseer2020）写死成否，剧情本身还留在客户端里。
 * 发送核心库时把它改回“没做完就是新手”，即 !isNewseer2020Done。归档里的原文件不动。
 */
const Abc = require('./abc.cjs'), CLASS = 'NewSeerTaskController', GETTER = 'isNewseer2020', DONE = 'isNewseer2020Done';
function patch(b) {
  const a = Abc.parse(b), body = a.bodies.get(a.classes.find(c => c.name === CLASS)?.statics[GETTER]), done = a.names.findIndex(n => n?.kind === 7 && n.name === DONE); if (!body || done < 1) throw new Error('没有找到新手判断');
  if (!b.subarray(body.start, body.end).equals(Buffer.from([0xd0, 0x30, 0x27, 0x48]))) throw new Error('新手判断与预期不同');
  return Abc.splice(b, [Abc.replaceCode(body, [0xd0, 0x30, 0xd0, 0x66, ...Abc.u30(done), 0x96, 0x48])]);
}
function fix(raw) {
  const swf = Abc.open(raw), name = Buffer.from(DONE);
  for (const t of Abc.tags(swf.body)) if (t.code === 82 && t.data.includes(name)) { const skip = t.data.indexOf(0, 4) + 1; return swf.close(Abc.splice(swf.body, [Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, skip), patch(t.data.subarray(skip))]))])); }
  throw new Error('没有找到新手判断');
}
module.exports = { fix, patch };
