'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), A = require('../src/akexiya.cjs'), K = require('../src/kings.cjs'), P = require('../src/pets.cjs');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-buy-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.diamonds = 9999;
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return sent.find(m => m.cmd === cmd)?.result; };
  const buy = id => { const b = Buffer.alloc(6); b.writeUInt32BE(id, 0); b.writeUInt16BE(1, 4); sent.length = 0; s.handle({ cmd: 1104, body: b }); return sent.find(m => m.cmd === 1104).result; };
  return { s, p, call, buy };
}
test('阿克希亚：按顺序一键过四关，只卖当前这一步', t => {
  const { p, call, buy } = setup(t), d = A.Rule.diamonds;
  assert.notEqual(buy(d.stages[1][0]), 0);
  for (const k of [1, 2]) { assert.equal(buy(d.stages[k - 1][0]), 0); assert.equal(call(42375, 15, k), 0); assert.equal(p.akexiya.step, k); }
  assert.equal(buy(d.rounds[0][0]), 0); assert.equal(call(42375, 17, 1), 0); assert.equal(p.akexiya.round, 1); assert.equal(buy(d.stages[2][0]), 0); assert.equal(call(42375, 15, 3), 0);
  for (const k of [1, 2, 3]) { assert.equal(buy(d.fusions[k - 1][0]), 0); assert.equal(call(42375, 18, k), 0); assert.equal(p.akexiya.fusion, k); }
  assert.equal(buy(d.stages[3][0]), 0); assert.equal(call(42375, 15, 4), 0); assert.equal(call(2901, 11770), 0); assert.ok(p.akexiya.got);
  assert.equal(buy(d.heart[0]), 0); assert.equal(call(2901, 11776), 0); assert.equal(p.items[A.Rule.item], 1);
});
test('阿克希亚：至尊获得和买当天次数', t => {
  const { p, call, buy } = setup(t), d = A.Rule.diamonds;
  assert.notEqual(buy(d.times[0][0]), 0); p.akexiya = { step: 0, damage: 0, form: 0, at: 0, round: 0, fusion: 0, day: { n: Math.floor((A.clock.now() + 8 * 3600) / 86400), s1: 3 } };
  assert.equal(buy(d.times[0][0]), 0); assert.equal(call(2901, 11771), 0); assert.equal(p.akexiya.day.s1, 2);
  assert.equal(buy(d.all[0]), 0); assert.equal(call(2901, 11769), 0); const pet = [...p.bag, ...p.storage].find(x => x.id === A.Rule.pet); assert.equal(pet.locked, undefined); assert.equal(p.marks.filter(m => m.id === A.Rule.mark).length, 1); assert.notEqual(buy(d.all[0]), 0);
});
test('六界神王殿：买次数和直接通过一位界王', t => {
  const { p, call, buy } = setup(t), [times] = [K.Rule.diamonds.times], [pass] = [K.Rule.diamonds.pass];
  assert.notEqual(buy(pass[0]), 0); assert.equal(call(45767, 32, 1), 0); assert.notEqual(buy(times[0]), 0);
  p.kings.times = 24; assert.equal(buy(times[0]), 0); assert.equal(call(45767, 33, 0), 0); assert.equal(p.kings.times, 23);
  assert.equal(buy(pass[0]), 0); assert.equal(call(45767, 33, 2), 0); assert.equal(p.kings.stars[2], 3); assert.ok(p.items[K.IMPRINT] > 0); assert.notEqual(call(45767, 33, 2), 0);
});
test('圣灵谱尼：一关关一键通过，只卖当前这一关；用过的次数买得回来', t => {
  const { p, call, buy } = setup(t), H = require('../src/holy-puni.cjs'), d = H.Rule.diamonds;
  assert.notEqual(buy(d.passes[1][0]), 0); assert.notEqual(buy(d.times[0][0]), 0);
  assert.equal(buy(d.passes[0][0]), 0); assert.equal(call(46342, 1, 1), 0); assert.equal(p.holy.level, 1);
  p.holy.day.memory = 4; assert.equal(buy(d.times[0][0]), 0); assert.equal(call(2901, 10488), 0); assert.equal(p.holy.day.memory, 3);
  for (const k of [2, 3, 4, 5, 6]) { assert.equal(buy(d.passes[k - 1][0]), 0); assert.equal(call(46342, 1, k), 0); assert.equal(p.holy.level, k); }
});
test('元旦：花钻石买福气值', t => {
  const { p, call, buy } = setup(t); assert.equal(buy(255149), 0); assert.equal(call(2901, 12247), 0); assert.equal(p.newYear.luck, 50); assert.equal(p.diamonds, 9991);
});
test('S 级精灵关卡：至尊获得、买因子、买次数、买扫荡券', t => {
  const { p, call, buy } = setup(t), S = require('../src/spet.cjs'), id = 7, d = S.designs[id], [direct, factor, times] = d.shop.exchange, [sweep] = d.shop.sweep;
  assert.equal(buy(sweep[0]), 0); assert.equal(p.items[sweep[2]], 1);
  const have = p.items[d.item] || 0; assert.equal(buy(factor[0]), 0); assert.equal(call(2901, factor[3]), 0); assert.equal(p.items[d.item], have + 1);
  assert.notEqual(buy(times[0]), 0);
  assert.equal(buy(direct[0]), 0); assert.equal(call(2901, direct[3]), 0); const pet = [...p.bag, ...p.storage].find(x => x.id === d.pet); assert.ok(pet); assert.equal(pet.locked, undefined); assert.equal(p.marks.filter(m => m.id === d.mark).length, d.mark ? 1 : 0); assert.notEqual(buy(direct[0]), 0);
  assert.equal(p.diamonds, 9999 - sweep[1] - factor[1] - direct[1]);
});
