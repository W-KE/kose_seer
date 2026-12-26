'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Gear = require('../src/gear.cjs'), Shop = require('../src/shop.cjs'), Sources = require('../src/gear-sources.cjs'), Clothes = require('../src/clothes.cjs'), Bosses = require('../src/bosses.cjs'), Abc = require('../src/abc.cjs'), config = require('../src/config.cjs');
const { readAmf3, TRAITS } = require('../src/amf3.cjs'), { Writer } = require('../src/bytes.cjs');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-gear-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), raw = (cmd, body) => { sent = []; s.handle({ cmd, body }); return sent; };
  const call = (cmd, ...v) => raw(cmd, new Writer().u32(...v).done()), buy = (id, n = 1) => { const b = Buffer.alloc(6); b.writeUInt32BE(id); b.writeUInt16BE(n, 4); return raw(1104, b); };
  return { s, p: s.player, call, buy };
}
const words = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
const items = [...Sources.shop, ...Sources.achieve, ...Sources.drops].flatMap(e => e.items);
/** 这些另有来源：商城原来卖的强化腰带、新手剧情、重建太空站；其余看板上有对应的活动任务。 */
const ELSEWHERE = [332, 354, 356, 358, 367, 377, 392, 403, 419, 423], PARTS_ELSEWHERE = [100524, 100525, 100526, 1300838, 1300949, 1300954];
test('每套和每件单件恰好有一个去处，部件都穿得上', () => {
  const seen = new Set(); for (const id of items) { assert.ok(Clothes.isCloth(id), id); assert.ok(!seen.has(id), `${id} 放了两处`); seen.add(id); }
  for (const s of Gear.suits) assert.equal(s.cloths.every(id => seen.has(id)), !ELSEWHERE.includes(s.id), `套装 ${s.id}`);
  const inSuit = new Set(Gear.suits.flatMap(s => s.cloths)); for (const id of Object.keys(Gear.parts).map(Number)) if (!inSuit.has(id)) assert.equal(seen.has(id), !PARTS_ELSEWHERE.includes(id), `单件 ${id}`);
  for (const d of Sources.drops) assert.equal(Bosses.bosses.find(b => b.task === d.task)?.name, d.boss);
});
test('商城整套：扣一份钱给齐部件，穿上有加成；有全了不再卖', t => {
  const { p, s, call, buy } = setup(t), suit = Sources.shop.find(e => e.name === '天尊战铠'); p.diamonds = suit.price - 1; assert.equal(buy(suit.product)[0].result, Shop.NO_DIAMONDS); p.diamonds = suit.price * 3;
  assert.equal(buy(suit.product, 2)[0].result, Shop.BAD_COUNT); const out = buy(suit.product); assert.deepEqual(out.map(m => m.cmd).filter(c => c === 1104 || c === 8004), [1104, 8004]); assert.deepEqual(words(out.find(m => m.cmd === 8004).body).slice(4), suit.items.flatMap(id => [id, 1]));
  assert.equal(p.diamonds, suit.price * 2); const before = P.statsOf(p.bag[0])[0]; call(2604, suit.items.length, ...suit.items); s.changed(); assert.ok(P.statsOf(p.bag[0])[0] > before); assert.equal(Gear.worn(p).suits[0].id, 400);
  assert.equal(buy(suit.product)[0].result, Shop.TOO_MANY); assert.equal(p.diamonds, suit.price * 2);
});
test('购物车结账整套服装，已有的部件不重复给', t => {
  const { p, call } = setup(t), suit = Sources.shop.find(e => e.name === '黄蜂套装'), one = Sources.shop.find(e => e.name === '光羽目镜'); p.diamonds = 1000; p.items[suit.items[0]] = 1;
  assert.equal(call(45113, 2, suit.product, 1, one.product, 1)[0].result, 0); const out = call(1110); assert.deepEqual(out.map(m => m.cmd), [1110, 8004]); assert.equal(p.diamonds, 1000 - suit.price - one.price); for (const id of [...suit.items, ...one.items]) assert.equal(p.items[id], 1);
});
test('成就达成就发对应的套装，老存档登录时补发', t => {
  const { p, s } = setup(t), a = Sources.achieve.find(e => e.branch === 9); assert.ok(!a.items.some(id => p.items[id])); p.bag[0] = P.create(1, 100, p.bag[0].catchTime); s.changed();
  for (const id of a.items) assert.equal(p.items[id], 1); assert.ok(s.news.some(n => n[0] === 8004));
  delete p.items[a.items[0]]; s.changed(); assert.equal(p.items[a.items[0]], 1);
});
test('打赢 BOSS 按几率掉还没有的部件，齐了不再掉', t => {
  const { p } = setup(t), d = Sources.drops[0], boss = Bosses.bosses.find(b => b.task === d.task);
  assert.deepEqual(Sources.drop(p, boss, () => d.chance), []); assert.deepEqual(Sources.drop(p, { ...boss }, () => 0), []);
  for (let i = 0; i < d.items.length; i++) assert.equal(Sources.drop(p, boss, () => 0).length, 1); for (const id of d.items) assert.equal(p.items[id], 1); assert.deepEqual(Sources.drop(p, boss, () => 0), []);
});
test('对战胜利后掉落的部件进背包', t => {
  const { s, p, call } = setup(t), d = Sources.drops.find(x => x.boss === '钢牙鲨'), random = Math.random; t.after(() => { Math.random = random; });
  p.map = 22; const hit = 10001; p.bag[0] = P.create(1, 100, p.bag[0].catchTime, { moves: [{ id: hit, pp: 35 }] }); call(2411, 0, 0); s.battle.foe.pet.hp = 1; Math.random = () => 0; call(2405, hit);
  assert.equal(s.battle, null); assert.equal(d.items.filter(id => p.items[id]).length, 1);
});
test('商城配置和核心库补上了新增的商品', () => {
  const xml = Sources.config(fs.readFileSync(path.join(config.client, Sources.CONFIG))).toString(); for (const e of Sources.shop) assert.ok(xml.includes(`productID="${e.product}"`), e.name);
  const swf = Abc.open(Sources.library(fs.readFileSync(path.join(config.client, Sources.LIBRARY)))), tables = [...Abc.tags(swf.body)].filter(t => t.code === 87 && t.data[6] === 0x78).map(t => { try { return readAmf3(zlib.inflateSync(t.data.subarray(6))); } catch { return null; } });
  const goods = tables.find(v => v?.[0]?.productID); for (const e of Sources.shop) assert.equal(goods.find(g => +g.productID === e.product)?.price, e.price, e.name);
  // 客户端按类名还原商品对象：追加的行要和原来的同一个类、同样的成员
  const kind = g => [g[TRAITS].name, g[TRAITS].keys]; assert.ok(kind(goods[0])[0]); for (const g of Sources.goods()) assert.deepEqual(kind(goods.find(x => +x.productID === g.productID)), kind(goods[0]), g.name);
});
test('四圣兽空间里客户端发的区域号是 0，四只都要找得到，掉落才拿得到', () => {
  const { find } = require('../src/bosses.cjs'); assert.deepEqual([401, 403, 483, 318].map(map => find(map, 0)?.task), [145, 146, 147, 148]);
});
