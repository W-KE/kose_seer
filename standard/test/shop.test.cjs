'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Shop = require('../src/shop.cjs');
const ACE = 240151, ACE_MID = 1721916, ACE_ITEM = 300656;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-shop-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), raw = (cmd, body) => { sent.length = 0; s.handle({ cmd, body }); return [...sent]; };
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return raw(cmd, b); };
  /** 钻石购买的数量是 2 字节 */
  const buy = (id, n) => { const b = Buffer.alloc(6); b.writeUInt32BE(id); b.writeUInt16BE(n, 4); return raw(1104, b); };
  return { p: s.player, s, call, buy, saved: () => JSON.parse(fs.readFileSync(path.join(dir, s.player.id + '.json'))) };
}
const words = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
test('赛尔豆购买：扣钱、入包、存盘', t => { const { p, call, saved } = setup(t), had = p.items[300012]; assert.deepEqual(words(call(2601, 300012, 5)[0].body), [9800, 300012, 5, 0]); assert.equal(p.items[300012], had + 5); assert.equal(saved().coins, 9800); });
test('赛尔豆购买被拒时什么都不变', t => {
  const { p, call } = setup(t), before = JSON.stringify(p), code = (...a) => call(2601, ...a)[0].result;
  assert.equal(code(300003, 13), Shop.NO_COINS); assert.equal(code(300012, 0), Shop.BAD_COUNT); assert.equal(code(300012, 0xffffffff), Shop.TOO_MANY); assert.equal(code(100044, 1), Shop.GONE); assert.equal(code(300006, 1), Shop.GONE); assert.equal(JSON.stringify(p), before);
});
test('钻石购买：先得中间物品，再换成实物，只能换一次', t => {
  const { p, call, buy } = setup(t); p.diamonds = 7; assert.deepEqual(words(call(1105)[0].body), [700, 0, 0]);
  assert.deepEqual(words(buy(ACE, 2)[0].body), [0, 600, 100]); assert.deepEqual([p.diamonds, p.items[ACE_MID], p.items[ACE_ITEM]], [1, 2, undefined]);
  const sent = call(45775, ACE_MID, 2); assert.deepEqual(sent.map(m => m.cmd), [45775, 8004]); assert.deepEqual(words(sent[1].body), [0, 0, 0, 1, ACE_ITEM, 2]); assert.equal(p.items[ACE_ITEM], 2);
  assert.equal(call(45775, ACE_MID, 1)[0].result, Shop.GONE); assert.equal(call(45775, ACE_ITEM, 1)[0].result, Shop.GONE); assert.equal(p.items[ACE_ITEM], 2);
});
test('钻石购买被拒：余额不足、数量不对、服务端还用不了的商品', t => {
  const { p, buy } = setup(t); p.diamonds = 2; const before = JSON.stringify(p); assert.equal(buy(ACE, 1)[0].result, Shop.NO_DIAMONDS); assert.equal(buy(ACE, 0)[0].result, Shop.BAD_COUNT);
  assert.equal(buy(240004, 1)[0].result, Shop.GONE); assert.equal(buy(1, 1)[0].result, Shop.GONE); assert.equal(JSON.stringify(p), before);
});
test('持有上限把没换的中间物品也算上', t => { const { p, buy } = setup(t); p.diamonds = 9999; p.items[ACE_ITEM] = Shop.max[ACE_ITEM] - 2; assert.equal(buy(ACE, 2)[0].result, 0); assert.equal(buy(ACE, 1)[0].result, Shop.TOO_MANY); });
test('打赢野生精灵只得赛尔豆，不得钻石；逃跑没有', t => {
  const { p, s, call } = setup(t); Object.assign(p.bag[0], P.create(1, 50, p.bag[0].catchTime, { moves: [{ id: 10001, pp: 35 }] }));
  s.wild = [{ id: 46, level: 4 }]; call(2408, 0); call(2410); assert.deepEqual([p.coins, p.diamonds], [10000, 0]);
  call(2408, 0); let last; for (let i = 0; i < 20 && s.battle; i++) last = call(2405, 10001).filter(m => m.cmd !== 2394 && m.cmd !== 3451 && m.cmd !== 8004); assert.deepEqual([p.coins, p.diamonds], [10060, 0]); assert.deepEqual([last.at(-1).cmd, last.at(-1).body.readUInt32BE(0)], [11187, 10060]);
});
test('商城配置里的胶囊和药剂都能买', () => { for (const id of [300002, 300003, 300012, 300013, 300014, 300017]) assert.ok(Shop.coins[id] && (P.items[id] || Shop.BALLS[id])); });
test('购物车：放入、改数量、整单结账', t => {
  const { p, call } = setup(t); assert.equal(call(45113, 1, ACE, 2)[0].result, 0); assert.equal(call(45113, 1, ACE, 1)[0].result, 0); assert.deepEqual(words(call(45115)[0].body), [1, ACE, 3]);
  assert.equal(call(45113, 1, 240004, 1)[0].result, Shop.GONE); assert.equal(call(45114, 2, ACE, 2)[0].result, 0); assert.equal(call(1110)[0].result, Shop.NO_DIAMONDS); assert.deepEqual(p.cart, { [ACE]: 2 });
  p.diamonds = 60; call(45113, 1, 240000, 1); const sent = call(1110); assert.deepEqual(sent.map(m => m.cmd), [1110, 8004]); assert.deepEqual(words(sent[0].body), [0, 5600, 400]);
  assert.deepEqual([p.diamonds, p.items[ACE_ITEM], p.items[300006], p.items[ACE_MID], p.cart], [4, 2, 1, undefined, {}]); assert.equal(call(1110)[0].result, Shop.BAD_COUNT);
  call(45113, 1, ACE, 1); call(45114, 1, ACE, 0); assert.deepEqual(words(call(45115)[0].body), [0]);
});
