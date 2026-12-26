'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), G = require('../src/gear.cjs'), Marks = require('../src/marks.cjs'), { Battle } = require('../src/battle.cjs');
const suit = id => G.suits.find(s => s.id === id).cloths, max = pet => P.statsOf(pet)[0];
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-gear-')); t.after(() => fs.rmSync(dir, { recursive: true })); const s = new Session({ store: new Store(dir), log() {}, send() {} }), p = s.player;
  const wear = ids => { for (const id of ids) p.items[id] = 1; const b = Buffer.alloc(4 + ids.length * 4); b.writeUInt32BE(ids.length); ids.forEach((x, i) => b.writeUInt32BE(x, 4 + i * 4)); s.handle({ cmd: 2604, body: b }); }; return { s, p, wear };
}
/** 双方各一只，随机数固定；moves 是只留这一招。 */
function duel(id, { random = () => .5, mine = {}, move = 10001, foes = {}, pets = 1 } = {}) {
  const make = (t, x) => P.create(261, 100, t, { dv: 31, nature: 0, moves: [{ id: move, pp: 99 }], ...x }), bag = Array.from({ length: pets }, (_, i) => make(i + 1, mine)), foe = make(0, foes);
  return new Battle({ userId: 1, bag, enemy: foe, random, gear: id ? [G.SUITS[id]].filter(Boolean) : null });
}
const hit = (b, side = b.me) => b.act(side, b.other(side), { id: side.pet.moves[0].id, pp: 9 }, true).damage;
const near = (a, b, why) => assert.ok(Math.abs(a - b) <= 1, `${why}：${a} 与 ${b}`);

test('杰出新兵套装：数值和 2021 年实况里一致，仓库里的也加；缺一件就没有，当前体力跟着变', t => {
  const { s, p, wear } = setup(t); p.bag = [P.create(2858, 65, 1, { dv: 30, nature: 1 }), P.create(3582, 100, 2, { dv: 19, nature: 0 })]; p.storage = [P.create(3889, 80, 3, { dv: 22, nature: 0 })];
  Marks.add(p, 40916); Object.assign(p.marks[0], { adj: [55, 0, 0, 0, 0, 110], mon: 3582, pet: 2, hole: 0 }); Marks.refresh(p, 2); P.heal(p.bag[1]); assert.deepEqual([...p.bag, ...p.storage].map(max), [270, 551, 371]);
  wear(suit(423).slice(1)); assert.equal(max(p.bag[0]), 270); wear(suit(423)); assert.deepEqual([...p.bag, ...p.storage].map(max), [325, 606, 426]); assert.deepEqual(P.statsOf(p.bag[0]).slice(1), [254, 200, 160, 200, 225]);
  assert.deepEqual([p.bag[0].hp, p.storage[0].hp], [325, 426]); wear([]); assert.deepEqual([max(p.bag[0]), p.bag[0].hp], [270, 270]); assert.equal(p.bag[0].gear, undefined);
  wear(suit(423)); p.storage.push(P.create(2826, 65, 9, { dv: 30, nature: 1 })); s.changed(); assert.equal(max(p.storage.at(-1)), 325);
});
test('百分比、只对指定精灵、单件服装；百分比不算刻印', t => {
  const { p, wear } = setup(t), pet = p.bag[0] = P.create(70, 100, 1, { dv: 31, nature: 0 }), base = P.statsOf(pet); wear(suit(370)); assert.deepEqual(P.statsOf(pet), base.map(n => n + Math.floor(n / 10)));
  wear(suit(351)); assert.deepEqual(P.statsOf(pet), base); p.bag.push(P.create(2931, 100, 2, { dv: 31, nature: 0 })); const two = P.statsOf(p.bag[1]); wear(suit(351)); assert.deepEqual(P.statsOf(p.bag[1]).map((n, i) => n - two[i]), [65, 24, 22, 24, 22, 18]);
  wear([1300895]); assert.deepEqual(P.statsOf(pet).map((n, i) => n - base[i]), [0, 0, 0, 30, 0, 15]);
});
test('增伤、减伤、先出手、致命一击伤害', () => {
  const plain = hit(duel(0)); assert.ok(plain > 20); near(hit(duel(371), undefined), plain, '减伤不影响自己打人');
  for (const [id, rate] of [[365, 1.6], [377, 1.4], [430, 1.13], [448, 0], [458, 1.15], [477, 1.25]]) if (rate) near(hit(duel(id)), Math.floor(plain * rate), id);
  const taken = (id, x) => { const b = duel(id, x); return hit(b, b.foe); }; near(taken(371), plain * .9, 371); near(taken(428), plain * .85, 428); near(taken(474), plain * .9, 474); near(taken(428, { mine: { hp: 1 } }) >= 0 ? taken(428) : 0, plain * .85, 428);
  const crit = id => { const b = duel(id); b.me.eff.sureCrit = {}; return hit(b); }, bare = crit(0); near(crit(421), bare * 1.15, 421); near(crit(465), bare * 1.35, 465); near(crit(458), bare * 1.3, 458);
});
test('致命一击几率：普通 1/16 不中的随机数，加了几率就中', () => {
  const lucky = (id, v, more) => { const b = duel(id, more); b.random = () => v; const c = b.me, seen = []; const act = b.act(c, b.foe, { id: 10001, pp: 9 }, true); seen.push(act.crit); return seen[0]; };
  assert.equal(lucky(0, .1), false); for (const id of [377, 465, 438]) assert.equal(lucky(id, .1), true, String(id)); assert.equal(lucky(421, .1), true); assert.equal(lucky(421, .13), false);
  assert.equal(lucky(389, .2), false); const b = duel(389); b.foe.pet.hp = 100; b.random = () => .2; assert.equal(b.act(b.me, b.foe, { id: 10001, pp: 9 }, true).crit, true); const c = duel(477, { random: () => .9 }); assert.equal(c.act(c.me, c.foe, { id: 10001, pp: 9 }, true).crit, false); c.foe.pet.hp = 100; assert.equal(c.act(c.me, c.foe, { id: 10001, pp: 9 }, true).crit, true);
});
test('命中后、回合结束、首发：附加伤害、回复、护盾、瞬杀、递增', () => {
  const plain = hit(duel(0)), lost = b => b.foe.stats[0] - b.foe.pet.hp; let b = duel(425); hit(b); near(lost(b), plain + 120, 425); b = duel(425, { mine: { id: 4237 } }); const own = hit(b); near(lost(b), Math.min(b.foe.stats[0], own + 240), '乾古通兽翻倍');
  b = duel(411, { mine: {} }); b.me.pet.hp = 100; b.foe.pet.moves = []; b.turn(0); assert.equal(b.me.pet.hp, 150); b = duel(437); b.me.pet.hp = 100; b.turn(0); b.me.pet.hp = 100; b.heal(b.me, 100); assert.equal(b.me.pet.hp, 230); b = duel(437); b.me.pet.hp = 300; b.heal(b.me, 100); assert.equal(b.me.pet.hp, Math.min(b.me.stats[0], 415));
  b = duel(402); const by = []; for (let i = 0; i < 5; i++) { b.foe.pet.hp = b.foe.stats[0]; by.push(hit(b)); } [1.15, 1.2, 1.25, 1.3, 1.3].forEach((r, i) => near(by[i], plain * r, `402 第 ${i + 1} 次`));
  b = duel(448, { random: () => .9, pets: 2 }); assert.equal(b.me.eff.shield.hp, 300); assert.equal(b.act(b.me, b.foe, { id: 10001, pp: 9 }, true).crit, true); assert.equal(b.act(b.me, b.foe, { id: 10001, pp: 9 }, true).crit, false); b.switchTo(2); assert.equal(b.act(b.me, b.foe, { id: 10001, pp: 9 }, true).crit, false);
  b = duel(403, { random: () => .005, pets: 3 }); b.foe.stats[1] = 9999; b.foe.eff = {}; hit(b); assert.ok(b.foe.pet.hp > 0); b.me.pets[1].hp = 0; hit(b); assert.equal(b.foe.pet.hp, 0); b = duel(413, { random: () => .005 }); hit(b); assert.equal(b.foe.pet.hp, 0);
  b = duel(442); b.fire('begin', b.me); G.run('begin', b, b.me); near(hit(b), plain * 1.2, 442); b = duel(400, { random: () => .5 }); b.turn(10001); const first = lost(b); b.foe.pet.hp = b.foe.stats[0]; b.turn(10001); assert.ok(lost(b) > first * 1.1);
});
test('命中、闪避、免疫致命伤害；借来的精灵没有加成', () => {
  const b = duel(423); b.me.stages[5] = -6; b.random = () => .27; assert.equal(b.act(b.me, b.foe, { id: 10001, pp: 9 }, true).hit, true); const c = duel(0); c.me.stages[5] = -6; c.random = () => .27; assert.equal(c.act(c.me, c.foe, { id: 10001, pp: 9 }, true).hit, false);
  assert.equal(G.accuracy({ gear: null }, { gear: [G.parts[1300871]] }), -3); const d = duel(0, { random: () => .05 }); d.me.gear = G.effects({ clothes: [1300613] }); d.me.pet.hp = 5; hit(d, d.foe); assert.equal(d.me.pet.hp, 1);
});
