'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Battle } = require('../src/battle.cjs'), { S, EFFECTS } = require('../src/effects.cjs'), P = require('../src/pets.cjs');
const IDLE = 998001, ATTACK = { category: 1, power: 40 }; P.moves[IDLE] = { name: '发呆', category: 4, type: 8, power: 0, pp: 99, accuracy: 100, crit: 0, priority: 0, effects: [], args: [] };
let nextId = 998100; const move = (effects, args, extra = {}) => { const id = nextId++; P.moves[id] = { ...P.moves[IDLE], effects, args, ...extra }; return id; };
function duel(mine, theirs = [IDLE], random = () => .5) {
  const pet = (t, ids, level) => P.create(10, level, t, { dv: 15, nature: 0, moves: ids.map(id => ({ id, pp: 20 })) });
  return new Battle({ userId: 1, bag: [pet(1, mine, 51), pet(2, [IDLE], 51)], enemy: pet(0, theirs, 50), random });
}
const hit = () => move([], [], ATTACK), lost = s => s.stats[0] - s.pet.hp, UP = [2, 0, 1, 0, 0, 0];
test('消除能力提升：消除成功才有后续，吸取会转给自己', () => {
  const a = move([1220], [2]), b = duel([a]); b.turn(a); assert.equal(b.me.eff.sureCrit, undefined); b.foe.stages = [...UP]; b.turn(a); assert.deepEqual(b.foe.stages, [0, 0, 0, 0, 0, 0]); assert.ok(b.me.eff.sureCrit);
  const s = move([1180], [2]), c = duel([s]); c.foe.stages = [...UP]; c.turn(s); assert.deepEqual([c.me.stages, c.foe.stages], [UP, [0, 0, 0, 0, 0, 0]]);
});
test('消除回合类效果：不会帮对手清掉对它不利的效果', () => {
  const a = move([180], []), b = duel([a]); b.foe.eff.crit = { turns: 5 }; b.foe.eff.bleed = { turns: 5, amount: 3, bad: true }; b.turn(a); assert.equal(b.foe.eff.crit, undefined); assert.ok(b.foe.eff.bleed);
});
test('闪避、伤害上限、固定减伤、反弹固伤', () => {
  const h = hit(), run = (id, args) => { const m = move([id], args), b = duel([m], [h]); b.turn(m); return b; }, normal = lost(run(78, [0]).me) || lost(duelOnce(h));
  assert.equal(lost(run(78, [2]).me), 0); assert.equal(lost(run(125, [3, 4]).me), 4); assert.equal(lost(run(463, [3, 3]).me), normal - 3); assert.equal(lost(run(462, [3, 7]).foe), 7); assert.ok(Math.abs(lost(run(491, [3, 50]).me) - normal / 2) <= 1);
});
function duelOnce(h) { const b = duel([IDLE], [h]); b.turn(IDLE); return b.me; }
test('连续使用递增固伤，换技能后重来', () => {
  const a = move([429], [5, 3, 10], { category: 1, power: 0 }), b = duel([a, IDLE]), n = () => { const hp = b.foe.pet.hp; b.turn(a); return hp - b.foe.pet.hp; };
  assert.deepEqual([n(), n(), n(), n()], [5, 8, 10, 10]); b.turn(IDLE); assert.equal(n(), 5);
});
test('先制：技能自带的和“下几回合先制”的都算', () => {
  const quick = move([843], [2, 5]), b = duel([quick, IDLE], [IDLE]); b.me.stats[5] = 1; assert.equal(b.turn(quick)[0].side, b.foe); assert.equal(b.turn(IDLE)[0].side, b.me); assert.equal(b.turn(IDLE)[0].side, b.me); assert.equal(b.turn(IDLE)[0].side, b.foe);
});
test('属性技能被封：对手的属性技能落空，攻击不受影响', () => {
  const m = move([695], [2, 100]), rise = move([4], [0, 100, 1]), b = duel([m], [rise]); b.turn(m); assert.equal(b.foe.stages[0], 0); const c = duel([m], [hit()]); c.turn(m); assert.ok(lost(c.me) > 0);
});
test('没触发异常时走另一条', () => {
  const id = move([595], [0, S.SLEEP, -1, 0, 0, 0, 0, 0]), b = duel([id]); b.turn(id); assert.deepEqual([b.foe.stages[0], b.foe.status[S.SLEEP]], [-1, 0]);
  const yes = move([595], [100, S.SLEEP, -1, 0, 0, 0, 0, 0]), c = duel([yes]); c.turn(yes); assert.equal(c.foe.stages[0], 0); assert.ok(c.foe.status[S.SLEEP] > 0);
});
test('反弹异常只弹一次，双方都有反弹也不会死循环', () => {
  const m = move([191], [3]), burn = move([12], [100]), b = duel([m], [burn]); b.turn(m); assert.ok(b.foe.status[S.BURN] > 0 && !b.me.status[S.BURN]); const c = duel([m], [burn]); c.foe.eff.noStatus = { turns: 9, bounce: true }; c.turn(m); assert.ok(!c.me.status[S.BURN] && !c.foe.status[S.BURN]);
});
test('吸取只回复实际扣掉的体力；护罩挡固定伤害，护盾不挡', () => {
  const d = move([894], [50]), b = duel([d]); b.me.pet.hp = 60; b.foe.pet.hp = 10; b.turn(d); assert.equal(b.me.pet.hp, 70);
  const n = move([1170], [30]), c = duel([n]); c.foe.stages[0] = 1; c.foe.eff.cover = { hp: 20 }; c.foe.eff.shield = { hp: 99 }; c.turn(n); assert.equal(lost(c.foe), 10); assert.equal(c.foe.eff.shield.hp, 99);
});
test('冰封到期转为冻伤并降速，失神让属性技能一半落空', () => {
  const b = duel([IDLE]); b.foe.status[15] = 1; b.turn(IDLE); assert.ok(b.foe.status[S.FROSTBITE] > 0); assert.equal(b.foe.stages[4], -1);
  const m = move([4], [0, 100, 1]), c = duel([m], [IDLE], () => .4); c.me.status[29] = 2; c.turn(m); assert.equal(c.me.stages[0], 0);
});
test('倒数效果到期才触发，重复使用不叠加', () => { const m = move([571], [2, 9]), b = duel([m]); b.turn(m); b.turn(m); assert.equal(lost(b.foe), 0); b.turn(m); assert.equal(lost(b.foe), 9); });
test('击败对手后的惩罚留给下一只', () => { const b = duel([IDLE]); b.me.nextCut = 50; b.me.nextIll = 2; const full = P.statsOf(b.me.pets[1])[0]; b.switchTo(2); assert.equal(b.me.stats[0], Math.floor(full / 2)); assert.equal(b.me.status.filter(Boolean).length, 2); });
test('每种效果单独跑都不会出错，数值合法', () => {
  const real = {}; for (const [id, m] of Object.entries(P.moves)) if (+id < 900000) { let p = 0; for (const e of m.effects) { const n = P.effects[e]?.args ?? 0; if (EFFECTS[e]) (real[e] ??= []).push(m.args.slice(p, p + n)); p += n; } }
  let count = 0;
  for (const id of Object.keys(EFFECTS)) for (const args of (real[id] || []).slice(0, 2)) for (const category of [1, 2, 4]) {
    count++; const m = move([+id], args, { category, power: category === 4 ? 0 : 40 }), other = [move([4], [0, 100, 1]), hit()], b = duel([m, IDLE], other, Math.random); b.foe.stages = [1, -1, 1, -1, 0, 0]; b.me.stages = [1, -1, 0, 0, 0, 0]; b.foe.status[S.POISON] = 2;
    for (let i = 0; i < 6 && !b.over && b.me.pet.hp > 0; i++) b.turn(i % 3 === 2 ? IDLE : b.me.pet.moves[0].pp ? m : IDLE);
    for (const s of [b.me, b.foe]) { assert.ok(Number.isInteger(s.pet.hp) && s.pet.hp >= 0 && s.pet.hp <= s.stats[0], `效果 ${id} 体力 ${s.pet.hp}/${s.stats[0]}`); assert.ok(s.stages.every(v => Number.isInteger(v) && Math.abs(v) <= 6), `效果 ${id} 能力 ${s.stages}`); assert.ok(s.status.length === 45 && s.status.every(v => Number.isInteger(v) && v >= 0), `效果 ${id} 异常`); assert.ok(s.pet.moves.every(x => Number.isInteger(x.pp) && x.pp >= 0), `效果 ${id} 次数`); }
  }
  assert.ok(count > 1000, String(count));
});
