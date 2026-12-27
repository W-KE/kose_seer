'use strict';
/** 一键超级极品：买单价、命令 43138 改精灵。 */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Shop = require('../src/shop.cjs'), Care = require('../src/care.cjs'), One = require('../src/one-key.cjs');
const ALL = 63, AUTO_EV = [0, 0, 0, 0, 0, 0];
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-onekey-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), raw = (cmd, body) => { sent.length = 0; s.handle({ cmd, body }); return [...sent]; };
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return raw(cmd, b); }, buy = (id, n) => { const b = Buffer.alloc(6); b.writeUInt32BE(id); b.writeUInt16BE(n, 4); return raw(1104, b); };
  const p = s.player, pet = p.bag[0]; return { s, p, pet, buy, use: (bits, nature = One.AUTO, ev = AUTO_EV) => call(43138, pet.catchTime, bits, nature, ...ev)[0].result };
}
test('面板的价格：全选 62 个单价共 620 钻石，只发单价不发奖励面板', t => {
  const { p, buy } = setup(t); p.diamonds = 1000; assert.equal(One.UNITS.reduce((a, b) => a + b), 62);
  assert.deepEqual(buy(241554, 62).map(m => [m.cmd, m.result]), [[1104, 0]]); assert.deepEqual([p.diamonds, p.items[One.MID]], [380, 62]);
  assert.equal(buy(241554, 39)[0].result, Shop.NO_DIAMONDS); assert.equal(p.items[One.MID], 62);
});
test('全选：100 级、天赋 31、体力上限 20、默认学习力和性格、换一个特性', t => {
  const { p, pet, use } = setup(t); p.items[One.MID] = 62; const style = P.pets[pet.id].style, max = P.statsOf(pet)[0]; pet.hp = max - 3;
  assert.ok(style >= 0 && style <= 6); assert.equal(use(ALL | One.PAID), 0);
  assert.deepEqual([pet.level, pet.dv, pet.hpUp, p.items[One.MID]], [100, 31, 20, 0]); assert.equal(pet.ev.reduce((a, b) => a + b), 510); assert.equal(pet.ev.filter(n => n === 255).length, 2);
  assert.notEqual(pet.nature, One.AUTO); assert.ok(pet.trait); assert.equal(pet.hp, P.statsOf(pet)[0] - 3);
});
test('只改勾选的项；自选性格和学习力', t => {
  const { p, pet, use } = setup(t); p.items[One.MID] = 30; const level = pet.level, dv = pet.dv, sent = [250, 100, 80, 40, 30, 10]; // 面板顺序：攻击、防御、特攻、特防、速度、体力
  assert.equal(use(One.STUDY | One.NATURE | One.PAID, 16, sent), 0); assert.deepEqual([pet.level, pet.dv, pet.ev, pet.nature, pet.trait, p.items[One.MID]], [level, dv, [10, 250, 100, 80, 40, 30], 16, undefined, 0]);
});
test('免费次数优先扣次数，不动单价', t => {
  const { p, pet, use } = setup(t); Object.assign(p.items, { [One.FREE_CHANCE]: 1, [One.MID]: 6 });
  assert.equal(use(One.LEVEL | One.FREE), 0); assert.deepEqual([pet.level, p.items[One.FREE_CHANCE], p.items[One.MID]], [100, 0, 6]); assert.equal(use(One.DV | One.FREE), Care.CANNOT);
});
test('单价不够、没勾选、学习力不对、对战中，都原样不动', t => {
  const { s, p, pet, use } = setup(t); p.items[One.MID] = 62; const before = JSON.stringify([pet, p.items]);
  assert.equal(use(One.PAID), Care.CANNOT); assert.equal(use(ALL), Care.CANNOT); assert.equal(use(One.STUDY | One.PAID, One.AUTO, [255, 255, 1, 0, 0, 0]), Care.CANNOT); assert.equal(use(One.NATURE | One.PAID, 99), Care.CANNOT);
  assert.equal(JSON.stringify([pet, p.items]), before); p.items[One.MID] = 5; assert.equal(use(One.LEVEL | One.PAID), Shop.NO_DIAMONDS);
  p.items[One.MID] = 62; s.battle = {}; assert.equal(use(ALL | One.PAID), Care.CANNOT); assert.equal(p.items[One.MID], 62);
});
