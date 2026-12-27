'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), M = require('../src/main-pets.cjs'), Shop = require('../src/shop.cjs'), Rule = require('../data/main-pets.json');
const G = Rule.gates;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-mp-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.diamonds = 5000;
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return sent.find(m => m.cmd === cmd)?.result; };
  const buy = (id, n = 1) => { const b = Buffer.alloc(6); b.writeUInt32BE(id, 0); b.writeUInt16BE(n, 4); sent.length = 0; s.handle({ cmd: 1104, body: b }); return sent.find(m => m.cmd === 1104).result; };
  return { s, p, call, buy };
}
test('材料和特训石：买到中间物品，兑换成材料', t => {
  const { p, call, buy } = setup(t);
  for (const [product, mid, item, exchange, price, count] of Rule.diamonds.materials) {
    const have = p.items[item] || 0, diamonds = p.diamonds; assert.equal(buy(product), 0, `${product}`); assert.deepEqual([p.diamonds, Shop.EXCHANGES[exchange]], [diamonds - price, mid]);
    assert.equal(call(2901, exchange), 0, `${exchange}`); assert.deepEqual([p.items[item] - have, p.items[mid]], [count, 0], `${product}`);
  }
});
test('买次数：当天用过才卖，用掉一张少记一次', t => {
  const { s, p, call, buy } = setup(t), used = id => M.value(p, id) || 0;
  assert.notEqual(buy(245773), 0); p.mainPets = { day: { date: require('../src/materials.cjs').today(), n: { [G.star.count]: 6, [G.ore.count]: 2 } } };
  assert.equal(buy(245773), 0); assert.equal(call(2901, 7486), 0); assert.equal(used(G.star.count), 5);
  assert.equal(buy(245820), 0); assert.equal(call(43669, 4, 1), 0); assert.equal(used(G.ore.count), 1); assert.notEqual(call(43669, 4, 1), 0);
});
test('花盆：直接占领、立即成熟、一键战胜；熔岩之精重新激活', t => {
  const { p, call, buy } = setup(t);
  assert.equal(buy(246043), 0); assert.equal(call(47257, 3, 2), 0); assert.equal(buy(246047), 0); assert.equal(call(47257, 4, 2), 0); assert.equal(call(47257, 6, 2), 0); assert.equal(p.items[G.pots.item], G.pots.gain[1]);
  assert.equal(buy(246050), 0); assert.equal(call(47257, 7, 1), 0); assert.ok(p.forever[G.flowers.state]);
  p.forever[G.flames.state] = 16 << 2; assert.equal(buy(245823), 0); assert.equal(call(43669, 3, 3), 0); assert.equal(p.forever[G.flames.state], 0);
});
test('一键完全体：买到券以后发超进化命令，用券代替材料', t => {
  const { s, p, call, buy } = setup(t);
  for (const [id, [product, mid]] of Object.entries(Rule.diamonds.whole)) {
    const line = Rule.lines.find(l => l.full === ({ 382: 2947, 393: 2958, 404: 2966 })[id]), pet = P.create(line.evo, 100, 1000 + +id); p.bag = [pet];
    assert.equal(buy(product), 0); assert.equal(call(43076, pet.catchTime, +id), 0); assert.deepEqual([pet.id, p.items[mid]], [line.full, 0]);
  }
});
