'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), M = require('../src/materials.cjs'), F = require('../src/forms.cjs'), Shop = require('../src/shop.cjs');
const ORE = 400001, GAS = 400002, SEED = 1, GRASS = 2, FLOWER = 3, MODUN = 373, GULIAN = 374;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-mat-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], logs = [];
  const s = new Session({ store: new Store(dir), log: (...a) => logs.push(a), send: (cmd, u, result, body) => sent.push({ cmd, result, body }) });
  return { s, p: s.player, logs, call: (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; } };
}
const nums = b => Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4));

test('采矿：每次 1 个，到每日上限为止，各采集点分开计，第二天重新计', t => {
  const { p, call } = setup(t); assert.deepEqual(nums(call(2701, 1)[0].body), [0]);
  for (let i = 0; i < 5; i++) assert.deepEqual(nums(call(2702, 1)[0].body), [0, 1, ORE, 1]);
  assert.equal(call(2702, 1)[0].result, M.LIMIT); assert.equal(p.items[ORE], 5); assert.deepEqual(nums(call(2701, 1)[0].body), [5]);
  call(2702, 3); call(2702, 4); assert.deepEqual([p.items[ORE], p.items[GAS]], [6, 1]);
  p.mined.day = '2000-1-1'; assert.deepEqual(nums(call(2701, 1)[0].body), [0]); call(2702, 1); assert.deepEqual([p.items[ORE], p.mined.count], [7, { 1: 1 }]);
});
test('不在采集表里的每日领取不给东西，只记日志', t => { const { p, call, logs } = setup(t), had = { ...p.items }; call(2701, 1004); assert.equal(call(2702, 1004)[0].result, 0); assert.deepEqual(p.items, had); assert.equal(logs.filter(l => l[0] === '未实现').length, 2); });
test('采满材料后莫顿能进化，材料扣掉', t => {
  const { p, call } = setup(t), pet = P.create(MODUN, 34, 77); p.bag.push(pet); p.items[ORE] = 99; assert.equal(call(2314, 77, 1)[0].result, P.EVOLVE.UNMET);
  call(2702, 1); assert.equal(call(2314, 77, 1)[0].result, 0); assert.deepEqual([pet.id, p.items[ORE]], [GULIAN, 0]);
});
test('现在能得到的精灵，进化材料都有来源', () => {
  const have = new Set([...Object.values(M.mines).map(m => m.item), ...Object.values(M.drops).map(d => d[0])]), wild = new Set(Object.values(P.wild).flat().map(e => e[0]));
  for (const id of Object.keys(M.drops)) assert.ok(wild.has(+id), id); const seen = new Set([SEED, 4, 7, ...wild]);
  for (const id of seen) { const c = P.pets[id]; if (c.to) seen.add(c.to); for (const b of P.evolutions[c.evolveFlag] || []) { seen.add(b.to); if (b.item) assert.ok(have.has(b.item), `${c.name} 需要 ${b.item}`); } }
});
test('掉落按概率，进背包并通知客户端', t => {
  const { s, p, call } = setup(t), me = p.bag[0]; Object.assign(me, P.create(SEED, 50, me.catchTime, { moves: [{ id: 10001, pp: 35 }] })); assert.equal(M.drop(p, 10, () => 0.9), 0); assert.equal(M.drop(p, 1, () => 0), 0);
  t.mock.method(Math, 'random', () => 0.1); s.wild = [{ id: 10, level: 2 }]; call(2408, 0); let last = []; for (let i = 0; i < 9 && s.battle; i++) last = call(2405, 10001).filter(m => m.cmd !== 2394 && m.cmd !== 3451);
  assert.equal(p.items[400004], 1); assert.deepEqual(nums(last.at(-1).body).slice(-2), [400004, 1]); assert.equal(last.at(-1).cmd, 8004);
});
test('形态固定：照常进化，只记下固定的样子；还原后去掉', t => {
  const { p, call } = setup(t), pet = p.bag[0], c = pet.catchTime; Object.assign(pet, P.create(SEED, 17, c)); assert.equal(call(9113, c, SEED)[0].result, F.NO_ITEM);
  p.items[F.FIX] = 3; p.items[F.FREE] = 2; assert.equal(call(9113, c, FLOWER)[0].result, F.BAD_FORM); assert.deepEqual(nums(call(9113, c, SEED)[0].body), [c, SEED, 1]); assert.equal(call(9113, c, SEED)[0].result, F.BAD_FORM);
  P.gainExp(pet, P.expOf(pet, 18)); assert.equal(pet.id, GRASS); assert.deepEqual(nums(call(9112)[0].body), [1, c, SEED]);
  assert.deepEqual(nums(call(9113, c, 0)[0].body), [c, 0, 0]); assert.equal(call(9113, c, 0)[0].result, F.BAD_FORM); assert.deepEqual(nums(call(9112)[0].body), [0]); assert.deepEqual([p.items[F.FIX], p.items[F.FREE]], [2, 1]);
  Object.assign(pet, P.create(FLOWER, 40, c)); assert.equal(call(9113, c, FLOWER)[0].result, F.FINAL);
});
test('两种形态胶囊都能在商城买到', t => { const { p } = setup(t); p.diamonds = 55; assert.equal(Shop.buyWithDiamonds(p, 240070, 1), 0); assert.equal(Shop.buyWithDiamonds(p, 240071, 1), 0); assert.deepEqual([p.items[F.FIX], p.items[F.FREE], p.diamonds], [1, 1, 0]); });
