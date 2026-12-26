'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Battle } = require('../src/battle.cjs'), { S, EFFECTS, text, RARE, effectOf } = require('../src/effects.cjs'), P = require('../src/pets.cjs');
const IDLE = 996001, BASE = { name: '发呆', category: 4, type: 8, power: 0, pp: 99, accuracy: 100, crit: 0, priority: 0, effects: [], args: [] }; P.moves[IDLE] = { ...BASE };
let nextId = 996100; const move = (effects, args, extra = {}) => { const id = nextId++; P.moves[id] = { ...BASE, effects, args, ...extra }; return id; }, HIT = { category: 1, power: 40 }, hit = (extra = {}) => move([], [], { ...HIT, ...extra });
function duel(mine, theirs = [IDLE], random = () => .5) {
  const pet = (t, ids) => P.create(10, 50, t, { dv: 31, nature: 0, moves: ids.map(id => ({ id, pp: 20 })) }), b = new Battle({ userId: 1, bag: [pet(1, mine), pet(2, [IDLE])], enemy: pet(0, theirs), random });
  for (const s of [b.me, b.foe]) s.stats[0] = s.pet.hp = 900; b.me.stats[5] = 999; return b;
}
const lost = s => s.stats[0] - s.pet.hp, UP = [1, 1, 0, 0, 0, 0], ALL1 = [1, 1, 1, 1, 1, 1], ZERO = [0, 0, 0, 0, 0, 0];
const only = (b, id) => { b.foe.pet.moves = [{ id, pp: 20 }]; };

test('27000 个以上的技能效果全部做了', () => {
  let full = 0; for (const [id, m] of Object.entries(P.moves)) { if (+id >= 900000 || !m.effects?.length) continue; let p = 0; if (m.effects.every(e => { const n = P.effects[e]?.args ?? 0, a = m.args.slice(p, p + n); p += n; return effectOf(e, a); })) full++; } assert.ok(full > 27000, String(full));
});
test('改写过的说明都还认得出', () => {
  const seen = {}; for (const [id, m] of Object.entries(P.moves)) if (+id < 900000) { let p = 0; for (const e of m.effects || []) { const n = P.effects[e]?.args ?? 0; seen[e] ??= m.args.slice(p, p + n); p += n; } }
  for (const id of Object.keys(require('../src/effect-reword.cjs'))) if (seen[id]) assert.ok(effectOf(+id, seen[id]), `${id} ${text.render(+id, seen[id])}`);
});
test('受到攻击时触发，几率没中走“未触发”', () => {
  const m = move([1322], [4, 100, S.FEAR, 1]), b = duel([m, IDLE], [hit()]); b.turn(m); assert.ok(b.foe.status[S.FEAR] > 0); const n = move([1322], [4, 0, S.FEAR, 1]), c = duel([n], [hit()]); c.turn(n); assert.deepEqual(c.foe.stages, ALL1.map(() => -1)); const d = duel([n]); d.turn(n); assert.deepEqual(d.foe.stages, ZERO);
});
test('挡攻击：挡住后扣体力，没挡住走另一条', () => {
  const m = move([1011], [4, 100]), b = duel([m], [hit()]); b.turn(m); assert.equal(lost(b.me), 0); assert.ok(lost(b.foe) > 0); const n = move([1235], [3, 0, 1]), c = duel([n], [hit()]); c.foe.pet.moves[0].pp = 5; c.turn(n); assert.ok(lost(c.me) > 0);
});
test('免疫高于、低于多少的伤害，伤害变体力、变护盾', () => {
  const big = move([741], [2, 1]), b = duel([big], [hit()]); b.turn(big); assert.equal(lost(b.me), 0); const small = move([1018], [3, 400]), c = duel([small], [hit()]); c.turn(small); assert.equal(lost(c.me), 0); assert.ok(lost(c.foe) > 0);
  const heal = move([128], [1]), d = duel([heal], [hit()]); d.me.pet.hp = 500; d.turn(heal); assert.ok(d.me.pet.hp > 500); const bank = move([1768], [1, 300]), e = duel([bank], [hit()]); e.turn(bank); assert.ok(e.me.eff.shield.hp > 0); assert.equal(lost(e.me), 0);
});
test('固定和百分比伤害的增减，按次数算的用掉才扣', () => {
  const cut = move([1475], [3, 50]), b = duel([cut]); b.turn(cut); b.direct(b.me, 100); assert.equal(lost(b.me), 50); const once = move([1121], [1, 50]), c = duel([once]); c.turn(once); c.direct(c.me, 100); c.direct(c.me, 100); assert.equal(lost(c.me), 150);
  const more = move([1469], [3, 50]), d = duel([more]); d.turn(more); d.direct(d.foe, 100); assert.equal(lost(d.foe), 150);
});
test('能力提升被消除时触发；给己方下一只留效果', () => {
  const m = move([1109], [3, 3]), wipe = move([33], []), b = duel([m], [wipe]); b.me.stages = [...UP]; b.turn(m); assert.equal(lost(b.foe), 300);
  const next = move([1702], [200]), c = duel([next, IDLE]); c.turn(next); c.me.pets[1].hp = 50; c.switchTo(2); assert.ok(c.me.pet.hp > 50 || c.me.pet.hp === c.me.stats[0]);
});
test('对手主动换精灵时触发', () => { const m = move([1510], [2, 100, 1]), b = duel([IDLE], [m]); b.turn(IDLE); b.switchTo(2); assert.ok(b.me.status.some(n => n > 0)); });
test('先制且必中；必中不看命中率', () => { const m = move([2000], [], { ...HIT, accuracy: 0 }), b = duel([m]); assert.equal(b.turn(m)[0].hit, false); b.foe.stages = [...UP]; assert.equal(b.turn(m)[0].hit, true); });
test('不消耗次数', () => { const m = move([2232], [2]), b = duel([m, IDLE]); b.turn(m); b.turn(IDLE); assert.equal(b.me.pet.moves[1].pp, 20); });
test('自身所处异常每解除一项回一份体力，每消除一级附加一份伤害', () => {
  const m = move([2482], [1, 30]), b = duel([m]); b.me.pet.hp = 100; b.me.status[S.POISON] = 3; b.me.status[11] = 3; b.turn(m); assert.equal(b.me.pet.hp, 640); const k = move([2342], [1, 40]), c = duel([k]); c.foe.stages = [2, 1, 0, 0, 0, 0]; c.turn(k); assert.equal(lost(c.foe), 120);
});
test('查资料得来的公式：体力越少威力越大、天赋威力、等级伤害、补真实伤害、自然庇佑', () => {
  const power = (id, hp, args = []) => { let got; const m = move([id], args, { ...HIT, power: 0 }), b = duel([m]); b.me.pet.hp = hp; const c = { b, self: b.me, foe: b.foe, m: P.moves[m], power: 0, flat: 0, mult: 1, damage: 0, first: true }; EFFECTS[id].power(c, args); got = c; return got; };
  assert.equal(power(100, 900).power, 100); assert.equal(power(100, 450).power, 132); assert.equal(power(1444, 450).power, 190); assert.equal(power(1470, 900).power, 180); assert.equal(power(111, 900).flat, 75);
  const t = move([1533], [350], { ...HIT, power: 1 }), b = duel([t]), [a] = b.turn(t); assert.equal(lost(b.foe), a.damage + Math.floor(1.2 * (350 - a.damage))); const g = move([1296], [3, 100]), c = duel([g], [hit({ power: 1 })]); c.me.pet.hp = 300; c.turn(g); assert.ok(c.me.pet.hp > 550);
});
test('威力递增的上限加在面板威力上；惩罚只看对应的攻防等级', () => {
  const c = { power: 100, streak: 9, m: { category: 1 }, foe: { stages: [1, 2, 6, 6, 6, 6] } }; EFFECTS[9].power(c, [10, 40]); assert.equal(c.power, 140); EFFECTS[35].power(c); assert.equal(c.power, 200);
});
test('罕见状态：臣服打不出伤害、狂暴翻倍、神游结束变失神、凝滞不能换也不吃控制', () => {
  const h = hit(), b = duel([h]), base = b.turn(h)[0].damage; b.me.status[RARE.SUBMIT] = 2; assert.equal(b.turn(h)[0].damage, 0); const c = duel([h]); c.me.status[RARE.RAGE] = 2; assert.ok(Math.abs(c.turn(h)[0].damage - 2 * base) <= 2);
  const d = duel([IDLE]); d.foe.status[39] = 1; d.turn(IDLE); assert.ok(d.foe.status[29] > 0); const e = duel([IDLE]); e.me.status[RARE.STUCK] = 2; assert.equal(e.switchTo(2), null); assert.equal(e.inflict(e.me, S.FEAR), false);
});
test('保留一点体力只管一次', () => { const m = move([2281], []), b = duel([m, IDLE], [hit()]); b.me.pet.hp = 2; b.turn(m); assert.equal(b.me.pet.hp, 1); b.turn(IDLE); assert.equal(b.me.pet.hp, 0); });
test('复制对手的技能：后出手才有得复制', () => { const m = move([457], []), x = move([4], [0, 100, 2]), b = duel([m], [x]); b.turn(m); assert.equal(b.me.stages[0], 0); const c = duel([m], [x]); c.me.stats[5] = 1; c.turn(m); assert.equal(c.me.stages[0], 2); });
test('条件变了，持续数值跟着变', () => { const m = move([522], [5, 9999]), b = duel([m, IDLE], [hit()]); b.turn(m); assert.ok(lost(b.me) > 0); const n = lost(b.me); b.me.status[S.POISON] = 9; b.turn(IDLE); assert.equal(lost(b.me), n + 112); });
test('每种效果用真实参数各打几回合，数值都合法', () => {
  const real = {}; for (const [id, m] of Object.entries(P.moves)) if (+id < 900000) { let p = 0; for (const e of m.effects || []) { const n = P.effects[e]?.args ?? 0; const a = m.args.slice(p, p + n); (real[e] ??= new Map()).set(a + '', a); p += n; } }
  let count = 0; for (const [id, set] of Object.entries(real)) for (const args of [...set.values()].slice(0, 2)) {
    if (!effectOf(+id, args)) continue; count++;
    for (const [category, first] of [[1, 999], [4, 1]]) {
      const m = move([+id], args, { category, power: category === 4 ? 0 : 40 }), b = duel([m, IDLE], [m, hit(), move([33], [])], Math.random); b.me.stats[5] = first; b.me.stages = [1, -1, 0, 0, 0, 0]; b.foe.stages = [...UP]; b.me.status[S.POISON] = 2; b.foe.status[RARE.RAGE] = 2; b.foe.eff.shield = { hp: 60 };
      for (let i = 0; i < 7 && !b.over; i++) { if (b.me.pet.hp <= 0 || i === 4) b.switchTo(2) && (b.me.pet.moves = [{ id: m, pp: 9 }, { id: IDLE, pp: 9 }]); const x = b.me.pet.moves.find(v => v.pp > 0); if (b.me.pet.hp > 0) b.turn(x ? x.id : 0); }
      for (const s of [b.me, b.foe]) { const what = `效果 ${id} [${args}]`; assert.ok(Number.isInteger(s.pet.hp) && s.pet.hp >= 0 && s.pet.hp <= s.stats[0], `${what} 体力 ${s.pet.hp}/${s.stats[0]}`); assert.ok(s.stages.every(v => Number.isInteger(v) && Math.abs(v) <= 6), `${what} 能力 ${s.stages}`); assert.ok(s.status.length === 45 && s.status.every(v => Number.isInteger(v) && v >= 0 && v < 256), `${what} 异常 ${s.status}`); assert.ok(s.pet.moves.every(v => Number.isInteger(v.pp) && v.pp >= 0), `${what} 次数`); for (const k of ['shield', 'cover']) if (s.eff[k]) assert.ok(Number.isInteger(s.eff[k].hp), `${what} ${k} ${s.eff[k].hp}`); }
    }
  }
  assert.ok(count > 1500, String(count));
});
test('技能写明的战后奖励：每天有上限，泰坦之灵要弹提示', () => {
  const { prize } = require('../src/materials.cjs'), p = { coins: 0, items: {} }, m = move([445], [], { ...HIT, power: 200 }), b = duel([m]); b.turn(m); b.turn(m); assert.deepEqual(b.prize, { coins: 1000 });
  assert.deepEqual(prize(p, {}), []); assert.deepEqual(prize(p, b.prize), []); assert.equal(p.coins, 1000); prize(p, { coins: 9000 }); assert.equal(p.coins, 5000); assert.deepEqual(prize(p, { titan: 500 }), [[1400352, 500]]); assert.equal(p.items[1400352], 500);
  for (let i = 0; i < 12; i++) prize(p, { lucky: 5000 }); assert.equal(p.items[1400352], 50500);
});
