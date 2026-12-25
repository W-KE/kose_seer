'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Battle } = require('../src/battle.cjs'), { S, EFFECTS, text, HEX, BOUND, CURSE } = require('../src/effects.cjs'), P = require('../src/pets.cjs');
const IDLE = 997001, BASE = { name: '发呆', category: 4, type: 8, power: 0, pp: 99, accuracy: 100, crit: 0, priority: 0, effects: [], args: [] }, ATTACK = { category: 1, power: 40 }; P.moves[IDLE] = { ...BASE };
let nextId = 997100; const move = (effects, args, extra = {}) => { const id = nextId++; P.moves[id] = { ...BASE, effects, args, ...extra }; return id; };
/** 双方体力 900，我方先出手，随机数固定。 */
function duel(mine, theirs = [IDLE], random = () => .5) {
  const pet = (t, ids) => P.create(10, 50, t, { dv: 15, nature: 0, moves: ids.map(id => ({ id, pp: 20 })) }), b = new Battle({ userId: 1, bag: [pet(1, mine), pet(2, [IDLE])], enemy: pet(0, theirs), random });
  for (const s of [b.me, b.foe]) { s.stats[0] = s.pet.hp = 900; } b.me.stats[5] = 999; return b;
}
const lost = s => s.stats[0] - s.pet.hp, hit = (extra = {}) => move([], [], { ...ATTACK, ...extra }), UP = [2, 0, 1, 0, 0, 0], NONE = [0, 0, 0, 0, 0, 0];
const real = {}; for (const [id, m] of Object.entries(P.moves)) if (+id < 900000) { let p = 0; for (const e of m.effects) { const n = P.effects[e]?.args ?? 0; (real[e] ??= new Map()).set(m.args.slice(p, p + n) + '', m.args.slice(p, p + n)); p += n; } }

test('认不出或只认得一部分的说明都当作没做', () => {
  assert.equal(text.compile(2105, []), null); assert.ok(text.parse('令对手害怕，然后跳一支舞').fail); assert.ok(text.parse('若对手处于异常状态').fail);
  const id = move([2105], []), b = duel([id]); b.turn(id); assert.deepEqual([...b.missing], [2105]);
});
test('消除回合类效果：成功才有后续', () => {
  const m = move([942], [4]), b = duel([m]); b.turn(m); assert.equal(lost(b.foe), 0); b.foe.eff.crit = { turns: 5 }; b.turn(m); assert.equal(lost(b.foe), 225);
});
test('“若对手不处于能力提升状态”看的是吸取之前', () => {
  const m = move([1127], [1]), b = duel([m]); b.foe.stages = [...UP]; b.turn(m); assert.deepEqual([b.me.stages, b.foe.stages], [UP, NONE]); b.turn(m); assert.deepEqual(b.foe.stages, [-1, -1, -1, -1, -1, -1]);
});
test('未击败、击败对手', () => {
  const m = move([833], [4], ATTACK), b = duel([m]); b.me.pet.hp = 100; b.turn(m); assert.equal(b.me.pet.hp, 325); const c = duel([m]); c.me.pet.hp = 100; c.foe.pet.hp = 1; c.turn(m); assert.equal(c.me.pet.hp, 100);
  const k = move([672], [], ATTACK), d = duel([k]); d.me.pet.hp = 100; d.foe.pet.hp = 1; d.turn(k); assert.equal(lost(d.me), 0);
});
test('击败后给对手的效果留给下一只，回合数从上场算起', () => {
  const m = move([910], [2], ATTACK), rise = move([4], [0, 100, 1]), b = duel([m], [m]); b.me.pet.hp = 1; b.me.stats[5] = 1; b.turn(m); assert.equal(b.me.pet.hp, 0); b.me.pets[1].moves.push({ id: rise, pp: 9 }); b.switchTo(2);
  const mute = Object.values(b.me.eff).find(e => e.mute); assert.equal(mute.turns, 2); b.foe.pet.moves[0].pp = 0; b.turn(rise); b.turn(rise); assert.equal(b.me.stages[0], 0); b.turn(rise); assert.equal(b.me.stages[0], 1);
});
test('下 N 次：用掉才扣，刚加上的那次不算', () => {
  const m = move([933], [1]), h = hit(), b = duel([m, h, IDLE]); b.turn(m); b.turn(IDLE); const [a] = b.turn(h); assert.ok(a.crit); assert.equal(b.turn(h)[0].crit, false);
  const cut = move([1128], [1], ATTACK), c = duel([cut], [h]); c.foe.eff.x = { noAttack: 100, on: 'attack', uses: 1 }; c.turn(cut); assert.equal(lost(c.me), 0); c.turn(cut); assert.ok(lost(c.me) > 0);
  const safe = move([928], [1]), burn = move([12], [100]), d = duel([safe], [burn]); d.foe.eff.crit = { turns: 5 }; d.turn(safe); assert.equal(d.me.status[S.BURN], 0); d.turn(safe); assert.ok(d.me.status[S.BURN] > 0);
});
test('攻击技能无效对必中技能也有效，也不影响属性技能', () => {
  const m = move([1923], [1]), b = duel([m], [hit({ mustHit: true })]); b.turn(m); assert.equal(lost(b.me), 0); const c = duel([m], [move([4], [0, 100, 1])]); c.turn(m); assert.equal(c.foe.stages[0], 1);
});
test('递增、上限和翻倍', () => {
  const m = move([906], [20, 10, 40]), b = duel([m]), n = () => { const hp = b.foe.pet.hp; b.foe.pet.hp = 900; b.turn(m); return 900 - b.foe.pet.hp; }; assert.deepEqual([n(), n(), n(), n()], [180, 270, 360, 360]);
  const t = move([977], [4, 2]), c = duel([t]); c.me.pet.hp = 400; c.turn(t); assert.equal(lost(c.foe), 450); assert.equal(c.me.pet.hp, 850);
});
test('未触发时走另一条', () => {
  const m = move([1040], [0, S.FEAR, 1]), b = duel([m]); b.turn(m); assert.deepEqual(b.me.stages, [1, 1, 1, 1, 1, 1]); const y = move([1040], [100, S.FEAR, 1]), c = duel([y]); c.turn(y); assert.deepEqual(c.me.stages, NONE); assert.ok(c.foe.status[S.FEAR] > 0);
});
test('每回合的句子每次都重新判断条件', () => {
  const m = move([1855], [4, 2, 3]), b = duel([m, IDLE]); b.me.pet.hp = 100; b.turn(m); assert.equal(b.me.pet.hp, 550); assert.equal(lost(b.foe), 300); b.me.stages = [...UP]; b.turn(IDLE); assert.equal(lost(b.foe), 300); assert.equal(lost(b.me), 0);
});
test('不带“额外”的第二档替换第一档', () => { const m = move([1519], [100, 1, 100, 2]), b = duel([m], [IDLE, hit(), hit(), hit()]); b.foe.stages[0] = -1; b.turn(m); assert.equal(b.foe.pet.moves.filter(x => x.pp === 0).length, 2); });
test('克制不会微弱、先制、连续使用时先制', () => {
  const weak = P.types.names && Object.keys(P.types.names).map(Number).find(t => { const r = P.typeRate(t, P.pets[10].type); return r > 0 && r < 1; }), m = move([760], [], { ...ATTACK, type: weak }), b = duel([m]); assert.equal(b.turn(m)[0].rate, 1);
  const q = move([1080], []), c = duel([q]); c.me.stats[5] = 1; assert.equal(c.turn(q)[0].side, c.foe); assert.equal(c.turn(q)[0].side, c.me);
});
test('受到的伤害转化为体力，护罩消失时触发', () => {
  const m = move([1219], []), b = duel([m, IDLE], [IDLE]); b.foe.eff.crit = { turns: 5 }; b.turn(m); b.me.pet.hp = 500; b.foe.pet.moves = [{ id: hit(), pp: 9 }]; b.turn(IDLE); assert.ok(b.me.pet.hp > 500);
  const g = move([1422], [100, 50]), c = duel([g, IDLE]); c.turn(g); c.me.pet.hp = 500; c.direct(c.me, 150); assert.equal(c.me.pet.hp, 500); assert.equal(c.me.eff.cover, undefined);
});
test('属性技能附加的固定伤害也算数', () => { const m = move([29], [50]), b = duel([m]); b.turn(m); assert.equal(lost(b.foe), 50); });
test('诅咒到期随机变成三种之一；束缚让先制失效，结束时掉八分之一', () => {
  const b = duel([IDLE]); b.foe.status[CURSE] = 1; b.turn(IDLE); assert.ok(Object.values(HEX).some(i => b.foe.status[i] > 0));
  const q = move([], [], { priority: 3 }), c = duel([q]); c.me.stats[5] = 1; c.me.status[BOUND] = 1; c.me.bound = true; assert.equal(c.turn(q)[0].side, c.foe); assert.equal(lost(c.me), 112); assert.equal(c.turn(q)[0].side, c.me);
});
test('按说明认出的每种效果都能跑，数值合法', () => {
  let count = 0;
  for (const [id, set] of Object.entries(real)) for (const args of EFFECTS[id] ? [] : [...set.values()].slice(0, 2)) {
    if (!text.compile(id, args)) continue; count++;
    for (const category of [1, 4]) for (const low of [false, true]) {
      const m = move([+id], args, { category, power: category === 4 ? 0 : 40 }), b = duel([m, IDLE], [m, move([4], [0, 100, 1]), hit()], Math.random); b.foe.eff.crit = { turns: 3 }; b.foe.stages = low ? [-1, 0, 0, 0, 0, 0] : [...UP]; b.me.stages = low ? [1, 0, 0, 0, 0, 0] : [-1, 0, 0, 0, 0, 0]; if (low) { b.me.pet.hp = 200; b.foe.status[S.BURN] = 2; b.foe.eff.shield = { hp: 50 }; }
      for (let i = 0; i < 6 && !b.over; i++) { if (b.me.pet.hp <= 0) { b.switchTo(2); b.me.pet.moves = [{ id: m, pp: 9 }, { id: IDLE, pp: 9 }]; } const x = b.me.pet.moves.find(v => v.pp > 0); b.turn(x ? x.id : 0); }
      for (const s of [b.me, b.foe]) { const what = `效果 ${id} [${args}]`; assert.ok(Number.isInteger(s.pet.hp) && s.pet.hp >= 0 && s.pet.hp <= s.stats[0], `${what} 体力 ${s.pet.hp}`); assert.ok(s.stages.every(v => Number.isInteger(v) && Math.abs(v) <= 6), `${what} 能力 ${s.stages}`); assert.ok(s.status.length === 31 && s.status.every(v => Number.isInteger(v) && v >= 0), `${what} 异常 ${s.status}`); assert.ok(s.pet.moves.every(v => Number.isInteger(v.pp) && v.pp >= 0), `${what} 次数`); }
    }
  }
  assert.ok(count > 900, String(count));
});
