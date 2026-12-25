'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Battle } = require('../src/battle.cjs'), { S } = require('../src/effects.cjs'), P = require('../src/pets.cjs'), L = require('../src/layouts.cjs');
const IDLE = 999001; P.moves[IDLE] = { name: '发呆', category: 4, type: 8, power: 0, pp: 99, accuracy: 100, crit: 0, priority: 0, effects: [], args: [] };
let nextId = 999100;
/** 造一个只带指定效果的技能。 */
const move = (effects, args, extra = {}) => { const id = nextId++; P.moves[id] = { ...P.moves[IDLE], category: 1, power: 40, effects, args, ...extra }; return id; };
/** 双方同种 50 级普通精灵；random 固定为 .5，我方速度快，所以总是我方先手。 */
function duel(mine, theirs = [IDLE], options = {}) {
  const pet = (t, ids, level) => P.create(10, level, t, { dv: 15, nature: 0, moves: ids.map(id => ({ id, pp: 20 })) });
  return new Battle({ userId: 1, bag: [pet(1, mine, 51), pet(2, [IDLE], 51)], enemy: pet(0, theirs, 50), random: () => .5, ...options });
}
test('中毒每回合扣八分之一体力，到回合数后解除', () => {
  const b = duel([move([11], [100], { category: 4 }), IDLE]), max = b.foe.stats[0], part = Math.floor(max / 8);
  const acts = b.turn(b.me.pet.moves[0].id); assert.equal(b.foe.pet.hp, max - part); assert.equal(acts[1].loss, part); assert.equal(b.foe.status[S.POISON], 1);
  b.turn(IDLE); b.turn(IDLE); assert.equal(b.foe.pet.hp, max - 2 * part);
});
test('麻痹时不能出手，也不消耗技能次数', () => {
  const hit = move([], []), b = duel([move([10], [100], { category: 4 })], [hit]), acts = b.turn(b.me.pet.moves[0].id);
  assert.equal(acts[1].move, 0); assert.equal(b.foe.pet.moves[0].pp, 20); assert.equal(b.me.pet.hp, b.me.stats[0]);
});
test('对方已行动后才中的控制类异常，至少挡住下一回合', () => {
  const b = duel([move([10], [100], { category: 4, priority: -1 }), IDLE], [IDLE], { random: () => 0 }), id = b.me.pet.moves[0].id;
  assert.equal(b.turn(id)[0].side, b.foe); const acts = b.turn(IDLE); assert.equal(acts.find(a => a.side === b.foe).move, 0);
});
test('疲惫从下回合起挡住自己', () => { const id = move([20], [100, 1]), b = duel([id]); b.turn(id); assert.equal(b.turn(id)[0].move, 0); assert.equal(b.turn(id)[0].move, id); });
test('睡眠被打会醒', () => { const b = duel([move([], [])]); b.foe.status[S.SLEEP] = 3; const acts = b.turn(b.me.pet.moves[0].id); assert.equal(acts[1].move, IDLE); });
test('烧伤时攻击伤害减半', () => { const id = move([], [], { power: 100 }), a = duel([id]), b = duel([id]); b.me.status[S.BURN] = 3; const x = a.turn(id)[0].damage, y = b.turn(id)[0].damage; assert.ok(y < x * .6, `${y} / ${x}`); });
test('多次攻击：次数和总伤害都报给客户端', () => { const one = move([], []), many = move([31], [3, 3]), x = duel([one]).turn(one)[0], y = duel([many]).turn(many)[0]; assert.equal(y.times, 3); assert.equal(y.damage, x.damage * 3); });
test('效果参数不会错位：31 之后的效果仍取到自己的参数', () => { const id = move([31, 4], [2, 2, 0, 100, 1]), b = duel([id]); b.turn(id); assert.equal(b.me.stages[0], 1); });
test('防护：抵挡次数、护盾、减半、余一血', () => {
  const hit = move([], []), full = duel([IDLE], [hit]); full.turn(IDLE); const normal = full.me.stats[0] - full.me.pet.hp; assert.ok(normal > 5);
  const lost = (effect, args) => { const id = move([effect], args, { category: 4 }), b = duel([id], [hit]); b.turn(id); return b.me.stats[0] - b.me.pet.hp; };
  assert.equal(lost(46, [1]), 0); assert.equal(lost(49, [5]), normal - 5); assert.ok(Math.abs(lost(50, [2]) - normal / 2) <= 1); assert.equal(lost(44, [2]), normal);
  const id = move([68], [1], { category: 4 }), b = duel([id], [hit]); b.me.pet.hp = 2; b.turn(id); assert.equal(b.me.pet.hp, 1);
});
test('寄生对草系无效，其他属性会把体力吸给我方', () => {
  const id = move([13], [3], { category: 4 }), b = duel([id]); b.me.pet.hp = 10; const acts = b.turn(id); assert.ok(acts[1].loss > 0); assert.equal(b.me.pet.hp, 10 + acts[1].loss);
  const g = duel([id]); g.foe.pet.id = 1; g.turn(id); assert.equal(g.foe.status[S.LEECHED], 0);
});
test('反伤打死自己也算倒下', () => { const id = move([6], [1], { power: 100 }), b = duel([id]); b.me.pet.hp = 1; b.turn(id); assert.equal(b.me.pet.hp, 0); assert.equal(b.over, null); });
test('换精灵会清掉异常和能力变化', () => { const b = duel([IDLE]); b.me.status[S.POISON] = 3; b.me.stages[0] = 2; b.switchTo(2); assert.ok(b.me.status.every(n => !n)); assert.deepEqual(b.me.stages, [0, 0, 0, 0, 0, 0]); });
test('药剂：体力不超上限，活力不超上限，解除对应异常', () => {
  const b = duel([IDLE]); b.me.pet.hp -= 5; assert.equal(b.useItem({ hp: 20, pp: 0 }), 5); b.me.pet.moves[0].pp = 97; b.useItem({ hp: 0, pp: 5 }); assert.equal(b.me.pet.moves[0].pp, 99);
  b.me.status[S.POISON] = 2; b.me.status[S.LEECHED] = 2; b.useItem({ cure: [S.POISON] }); assert.deepEqual([b.me.status[S.POISON], b.me.status[S.LEECHED]], [0, 2]);
});
test('结算包带异常的剩余回合', () => { const id = move([12], [100]), b = duel([id]), body = L.useSkill(b.turn(id)); assert.ok(body.includes(Buffer.from([31, 0, 0, 1, 0, 0]))); });
test('随机对战：所有野生精灵家族都不会算出非法数值', () => {
  const ids = new Set([1, 4, 7]); for (const t of Object.values(require('../data/wild-pets.json').maps)) for (const e of t) ids.add(e[0]);
  for (let q of [...ids]) while (P.pets[q]?.to) { q = P.pets[q].to; ids.add(q); }
  const list = [...ids], pick = a => a[Math.floor(Math.random() * a.length)], make = t => { const id = pick(list), all = P.pets[id].moves.map(([m]) => m); return P.create(id, 60, t, { moves: Array.from({ length: 4 }, () => pick(all)).filter((m, i, a) => a.indexOf(m) === i).map(m => ({ id: m, pp: P.moves[m].pp })) }); };
  const missing = new Set();
  for (let n = 0; n < 3000; n++) {
    const b = new Battle({ userId: 1, bag: [make(1), make(2)], enemy: make(0) });
    for (let i = 0; i < 60 && !b.over; i++) {
      if (b.me.pet.hp <= 0) b.switchTo(b.me.pets.find(p => p.hp > 0).catchTime);
      const acts = b.turn(pick(b.me.pet.moves.filter(m => m.pp > 0))?.id || 0); L.useSkill(acts);
      for (const s of [b.me, b.foe]) assert.ok(Number.isInteger(s.pet.hp) && s.pet.hp >= 0 && s.pet.hp <= s.stats[0], `${P.pets[s.pet.id].name} 体力 ${s.pet.hp}/${s.stats[0]}`);
      for (const a of acts) assert.ok([a.damage, a.loss, a.gain, a.times].every(v => Number.isInteger(v) && v >= 0));
    }
    for (const e of b.missing) missing.add(e);
  }
  assert.deepEqual([...missing], []);
});
