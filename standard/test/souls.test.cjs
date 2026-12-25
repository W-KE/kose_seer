'use strict';
const test = require('node:test'), assert = require('node:assert'); const { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), { SOULS } = require('../src/souls.cjs');
P.moves[990001] = { name: '打', category: 1, type: 8, power: 40, pp: 40, accuracy: 100, mustHit: true, crit: 0, priority: 0, effects: [], args: [] }; P.moves[990002] = { ...P.moves[990001], name: '等', category: 4, power: 0 }; P.moves[990003] = { ...P.moves[990001], power: 5000 };
const HIT = 990001, WAIT = 990002, KILL = 990003, pet = (id, moves, t, level = 80) => P.create(id, level, t, { dv: 0, nature: 0, moves: moves.map(m => ({ id: m, pp: 40 })) });
const fight = (id, { mine = [HIT, WAIT], theirs = WAIT, random = () => .5, bag = [], boss = null, foe = 10 } = {}) => new Battle({ userId: 1, bag: [pet(id, mine, 1), ...bag], enemy: pet(foe, [theirs], 0), boss, random });
test('表里的精灵都存在，对电脑一方不起作用；每只都能打完一场不出错', () => {
  for (const id of Object.keys(SOULS)) { assert.ok(P.pets[id], id); let n = 0; const b = new Battle({ userId: 1, bag: [P.create(+id, 60, 1), P.create(10, 60, 2)], enemy: P.create(+id, 60, 0) }); assert.equal(b.foe.eff.soul, undefined); while (!b.over && n++ < 200) { if (b.me.pet.hp <= 0) b.switchTo(b.me.pets.find(p => p.hp > 0).catchTime); const m = P.movesOf(b.me.pet).find(x => x.pp > 0); b.turn(m ? m.id : 0); } assert.ok([b.me, b.foe].every(s => s.pet.hp >= 0 && Number.isInteger(s.pet.hp)), id); }
});
test('加能力的魂印算进能力值', () => { const base = P.pets[2754].base[0]; assert.equal(P.statsOf(pet(2754, [HIT], 1, 100))[0], base * 2 + 110 + 250); });
test('免疫：满体力免异常，不满时一半几率；谱尼免疫异常但对 BOSS 无效', () => {
  let b = fight(2496, { random: () => .6 }); b.turn(WAIT); assert.equal(b.inflict(b.me, 1), false); b.me.pet.hp -= 1; assert.equal(b.inflict(b.me, 1), true); b = fight(300); b.turn(WAIT); assert.equal(b.inflict(b.me, 1), false); const boss = { hp: 9999, rules: {}, exp: 1 }; b = fight(300, { boss }); b.turn(WAIT); assert.equal(b.inflict(b.me, 1), true); b = fight(2546); b.turn(WAIT); b.shift(b.me, 0, -1); assert.equal(b.me.stages[0], 0); b.me.pet.hp--; b.shift(b.me, 0, -1); assert.equal(b.me.stages[0], -1);
});
test('异常只持续一回合', () => { const b = fight(1633); b.turn(WAIT); b.inflict(b.me, 1, 3); assert.equal(b.me.status[1], 1); });
test('首次上场残留体力；第二次上场没有', () => {
  const b = fight(2933, { theirs: KILL, bag: [pet(10, [WAIT], 2)] }); b.foe.stages[0] = 2; b.turn(WAIT); assert.ok(b.me.pet.hp > 1); assert.equal(b.foe.stages[0], 0); b.turn(WAIT); assert.equal(b.me.pet.hp, 0); const c = fight(2713, { theirs: KILL, bag: [pet(10, [WAIT], 2)] }); c.turn(WAIT); assert.equal(c.me.pet.hp, 1); assert.equal(c.me.eff.soulHaste.prio, 2); c.switchTo(2); c.switchTo(1); c.turn(WAIT); assert.equal(c.me.pet.hp, 0);
});
test('反弹伤害、受伤减半、回合恢复和吸取', () => {
  let b = fight(3010, { theirs: HIT }); b.turn(WAIT); assert.equal(b.foe.loss, Math.floor(b.me.taken / 2)); b = fight(3010, { theirs: KILL }); b.foe.pet.hp = 5; b.turn(WAIT); assert.equal(b.foe.pet.hp, 1); b = fight(3513, { foe: 143 }); b.foe.pet.hp = b.foe.stats[0]; b.me.pet.hp = 10; b.turn(WAIT); assert.deepEqual([b.me.pet.hp, b.foe.loss], [110, 100]);
  const taken = id => { const x = fight(id, { theirs: HIT }); x.me.stats[2] = 100; x.typeOf = () => 8; x.turn(WAIT); return x.me.taken; }; assert.ok(Math.abs(taken(3043) / taken(1) - .5) < .06);
});
test('封属性技能：头两回合，或对手烧伤时', () => { let b = fight(2545); const used = () => b.turn(WAIT).find(a => a.side === b.foe).hit; assert.deepEqual([used(), used(), used()], [false, false, true]); b = fight(2666); assert.equal(used(), true); b.inflict(b.foe, 2, 3); assert.equal(used(), false); });
test('攻击附带异常、死亡时让对手瘫痪、死后强化下一只', () => {
  let b = fight(2562, { random: () => .2, foe: 143 }); b.turn(HIT); assert.ok(b.foe.pet.hp < b.foe.stats[0] && b.foe.loss >= 80); b = fight(2736, { theirs: KILL, random: () => .4, foe: 143, bag: [pet(10, [HIT], 2)] }); b.turn(WAIT); assert.equal(b.me.pet.hp, 0); assert.ok(b.foe.status[0] > 0);
  b = fight(3389, { theirs: KILL, bag: [pet(10, [HIT], 2)] }); b.turn(WAIT); b.switchTo(2); assert.deepEqual([b.me.eff.soulHeir.boost, b.foe.eff.soulWeak.prio], [2, -2]);
});
test('苍龙：掉血就附加伤害，回血就给下一次攻击加伤害', () => { const b = fight(3282, { foe: 143 }); b.foe.stats[0] = b.foe.pet.hp = 9999; b.me.pet.hp -= 50; b.turn(WAIT); assert.equal(b.foe.loss, 0); b.dawn = 0; b.me.eff.x = { turns: 9, round: (_, s) => b.heal(s, 20) }; const eff = b.me.eff.soul; delete b.me.eff.soul; b.me.eff.soul = eff; b.turn(WAIT); assert.ok(b.me.eff.soulFlat.flat > 0); b.turn(HIT); assert.equal(b.foe.taken > Math.floor(b.me.pet.hp / 4) - 10, true); });
