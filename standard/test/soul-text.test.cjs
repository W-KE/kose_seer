'use strict';
const test = require('node:test'), assert = require('node:assert'); const { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), { compile } = require('../src/soul-text.cjs'), { SOULS, read } = require('../src/souls.cjs'), { gift } = require('../src/soul-gift.cjs'), REWORD = require('../src/soul-reword.cjs');
P.moves[990011] = { name: '打', category: 1, type: 8, power: 40, pp: 40, accuracy: 100, mustHit: true, crit: 0, priority: 0, effects: [], args: [] }; P.moves[990012] = { ...P.moves[990011], name: '等', category: 4, power: 0 }; P.moves[990013] = { ...P.moves[990011], power: 5000 };
const HIT = 990011, WAIT = 990012, KILL = 990013; let serial = 9900000;
const pet = (id, moves, t) => P.create(id, 80, t, { dv: 0, nature: 0, moves: moves.map(m => ({ id: m, pp: 40 })) });
/** 给一只普通精灵配上这段说明，双方体力都调到 2000，方便看数。 */
const fight = (tips, { theirs = WAIT, random = () => .5, boss = null, bag = [], mine = [HIT, WAIT] } = {}) => { const id = ++serial; P.pets[id] = { ...P.pets[10] }; P.souls[id] = { tips }; const b = new Battle({ userId: 1, bag: [pet(id, mine, 1), ...bag], enemy: pet(10, [theirs], 0), random, boss }); if (!boss) for (const s of [b.me, b.foe]) s.stats[0] = s.pet.hp = 2000; return b; };
const whole = tips => { const r = compile(tips); assert.deepEqual(r.missing, [], tips); return r.parts; };
test('覆盖率不倒退；改写表里的每一句都认得', () => {
  let full = 0, some = 0; for (const [id, s] of Object.entries(P.souls)) { if (id > 9900000 || !P.pets[id]) continue; const r = SOULS[id] ? { parts: [1], missing: [] } : read(id); if (!r.missing.length && (r.parts.length || r.gifts)) full++; else if (r.parts.length) some++; }
  assert.ok(full >= 1075, '全认 ' + full); assert.ok(full + some >= 1451, '有作用 ' + (full + some)); const bad = Object.values(REWORD).map(v => Array.isArray(v) ? v[0] : v).filter(t => compile(t).missing.length); assert.deepEqual(bad, []);
});
test('直接加的能力值算进面板', () => { assert.deepEqual(gift('体力+40 攻击+25 速度+11'), [40, 25, 0, 0, 0, 11]); assert.deepEqual(gift('增加250点体力上限'), [250, 0, 0, 0, 0, 0]); assert.equal(gift('每回合双防+1'), null); assert.equal(gift('双防+1'), null); });
test('一直有效的数值：条件随时变，倍数按数量算', () => {
  let b = fight('自身体力低于对手时先制+1'); b.turn(WAIT); assert.equal(b.priority(b.me, P.moves[HIT]), 0); b.me.pet.hp = 100; b.refresh(); assert.equal(b.priority(b.me, P.moves[HIT]), 1); b.me.pet.hp = 2000; b.refresh(); assert.equal(b.priority(b.me, P.moves[HIT]), 0);
  const dealt = (tips, f = () => {}) => { const x = fight(tips); f(x); x.turn(HIT); return x.foe.taken; }, base = dealt('免疫睡眠状态'), near = (v, k) => assert.ok(Math.abs(v / base - k) < .06, `${v} / ${base}`); near(dealt('攻击伤害提升100%'), 2); near(dealt('自身每处于1种能力提升状态则造成的伤害提升20%', x => { x.me.stages[1] = x.me.stages[3] = 1; }), 1.4);
});
test('回合开始、战斗阶段结束', () => {
  let b = fight('回合开始时若自身体力低于对手则为自身附加200点护盾；战斗阶段结束时恢复自身最大体力的1/10并造成等量固定伤害（boss无效）'); b.me.pet.hp = 500; b.turn(WAIT); assert.deepEqual([b.me.eff.shield.hp, b.me.pet.hp, b.foe.loss], [200, 700, 200]);
  b = fight('战斗阶段结束时若当回合自身未受到攻击伤害则自身全属性+1', { theirs: HIT }); b.turn(WAIT); assert.equal(b.me.stages[0], 0); b = fight('战斗阶段结束时若当回合自身未受到攻击伤害则自身全属性+1'); b.turn(WAIT); assert.deepEqual(b.me.stages, [1, 1, 1, 1, 1, 1]);
});
test('“当回合”只管一回合，“下回合”从下回合开始', () => {
  let b = fight('回合开始时，若自身满体力则当回合受到的攻击伤害减少100%', { theirs: HIT }); b.turn(WAIT); assert.ok(b.me.taken <= 1); b.me.pet.hp = 1000; b.turn(WAIT); assert.ok(b.me.taken > 1);
  b = fight('战斗阶段结束时，下回合自身先制+2'); const now = () => b.priority(b.me, P.moves[HIT]); assert.equal(now(), 0); b.turn(WAIT); assert.equal(now(), 2); b = fight('首次登场时下回合自身先制+2'); b.turn(WAIT); b.turn(WAIT); b.turn(WAIT); assert.equal(now(), 0);
});
test('回合开始时不能拿还没发生的事来判断：受到攻击才触发', () => { let b = fight('回合开始时，若对手不处于能力提升状态则当回合自身受到攻击时100%令对手焚烬'); b.turn(WAIT); assert.equal(b.foe.status[22], 0); b = fight('回合开始时，若对手不处于能力提升状态则当回合自身受到攻击时100%令对手焚烬', { theirs: HIT }); b.turn(WAIT); assert.ok(b.foe.status[22] > 0); });
test('两次“未触发”：前面成功过，后面的就不做', () => { const t = '自身攻击命中后则50%令对手害怕，未触发则50%令对手麻痹，均未触发则附加200点固定伤害'; let b = fight(t, { random: () => .1 }); b.turn(HIT); assert.deepEqual([b.foe.status[6] > 0, b.foe.status[0] > 0, b.foe.loss], [true, false, 0]); b = fight(t, { random: () => .9 }); b.turn(HIT); assert.deepEqual([b.foe.status[6], b.foe.status[0], b.foe.loss], [0, 0, 200]); });
test('没触发就提高下次几率；每次触发加数值，到顶为止', () => {
  const t = '自身使用攻击技能则50%附加100点固定伤害，未触发则下次触发概率提升30%'; const b = fight(t, { random: () => .7 }); b.turn(HIT); assert.equal(b.foe.loss, 0); b.turn(HIT); assert.equal(b.foe.loss, 100); b.turn(HIT); assert.equal(b.foe.loss, 0);
  const c = fight('使用属性技能附加200点固定伤害，每次使用增加100点，最高400点'), got = []; for (let i = 0; i < 4; i++) { c.turn(WAIT); got.push(c.foe.loss); } assert.deepEqual(got, [200, 300, 400, 400]);
});
test('本场战斗累加的伤害：默认下场清零，写着保留的才保留', () => {
  const t = '自身每使用一次技能则自身本次战斗中造成的伤害提升20%，最高60%', up = b => Object.values(b.me.eff).filter(e => e.acc).reduce((k, e) => k * e.boost, 1), run = tips => { const b = fight(tips, { bag: [pet(10, [WAIT], 2)] }); for (let i = 0; i < 5; i++) b.turn(WAIT); const a = up(b); b.switchTo(2); b.switchTo(1); return [a, up(b)].map(v => +v.toFixed(2)); }; assert.deepEqual(run(t), [1.6, 1]); assert.deepEqual(run(t + '（下场后保留）'), [1.6, 1.6]);
});
test('次数上限只管写着它的那一句', () => { const b = fight('战斗阶段结束时，若自身体力高于对手则自身攻击+1，若自身体力低于对手则附加300点固定伤害（每场战斗仅触发1次）'); b.me.pet.hp = 100; b.turn(WAIT); assert.equal(b.foe.loss, 300); b.turn(WAIT); assert.equal(b.foe.loss, 0); b.foe.pet.hp = 50; b.turn(WAIT); b.turn(WAIT); assert.equal(b.me.stages[0], 2); });
test('致死保命一场一次；死亡时重生、消除、强化下一只', () => {
  let b = fight('受到致死伤害时残留1点体力', { theirs: KILL }); b.turn(WAIT); assert.equal(b.me.pet.hp, 1); b.turn(WAIT); assert.equal(b.me.pet.hp, 0); b = fight('自身死亡时100%重生', { theirs: KILL }); b.turn(WAIT); assert.equal(b.me.pet.hp, 2000); assert.equal(b.over, null);
  b = fight('自身死亡时消除对手能力提升状态，同时使己方下只出战精灵下2次受到的攻击伤害减少100%（BOSS无效）', { theirs: KILL, bag: [pet(10, [WAIT], 2)] }); b.foe.stages[0] = 2; b.turn(WAIT); assert.equal(b.foe.stages[0], 0); b.switchTo(2); b.turn(WAIT); assert.ok(b.me.pet.hp > 0 && b.me.taken <= 1);
});
test('受到攻击时的当回合减伤，赶在这一击之前', () => { const b = fight('自身受到攻击时50%令自身当回合受到的攻击伤害减少100%', { theirs: HIT, random: () => .1 }); b.turn(WAIT); assert.ok(b.me.taken <= 1); });
test('对 BOSS 无效照官方写的：只管标了的那几段', () => { const boss = { hp: 9999, rules: {}, exp: 1 }, t = '战斗阶段结束时自身攻击+1（boss有效）|战斗阶段结束时自身防御+1|（boss无效）'; let b = fight(t, { boss }); b.turn(WAIT); assert.deepEqual(b.me.stages.slice(0, 2), [1, 0]); b = fight(t); b.turn(WAIT); assert.deepEqual(b.me.stages.slice(0, 2), [1, 1]); });
test('认不准的宁可不做：以下效果、层数、状态说明、乘不上去的倍数、没写清主语的', () => {
  for (const t of ['自身使用技能时从以下效果中随机触发1项|①.附加250点固定伤害|②.恢复自身250点体力', '4层：免疫并反弹自身受到的固定伤害', '登场时进入玫瑰绽放|玫瑰绽放：造成的攻击伤害提升50%', '对手使用攻击技能时若处于能力下降状态则50%进入害怕', '自身位于出战背包时，己方精灵免疫混乱状态']) assert.equal(compile(t).parts.length, 0, t);
  whole('回合开始时，若对手每处于1种能力下降状态则当回合攻击附加80点固定伤害'); assert.equal(compile('战斗阶段结束时随机令对手3项-1（切换精灵时翻倍）').missing.length, 1);
});
test('锁着特性的三主宠、对手一方，都不生效', () => { const b = fight('战斗阶段结束时自身攻击+1'); b.me.pet.locked = { trait: true }; b.send(b.me, b.me.pet); b.turn(WAIT); assert.equal(b.me.stages[0], 0); assert.equal(b.foe.soul, null); });
test('条件句：该成立的成立，不该成立的不成立', () => {
  const up = s => { s.stages[1] = 1; }, down = s => { s.stages[1] = -1; }, ill = (s, i = 2) => { s.status[i] = 9; }, hp = (s, n) => { s.pet.hp = n; }, shield = s => { s.eff.shield = { hp: 9999 }; }, cover = s => { s.eff.cover = { hp: 9999 }; }, timed = s => { s.eff.zz = { turns: 9 }; };
  const CASES = [ // 条件, 成立的局面, 不成立的局面（都从双方 2000 满体力、没有任何状态开始）
    ['自身存在护盾', b => shield(b.me)], ['自身拥有护罩', b => cover(b.me)], ['对手存在回合类效果', b => timed(b.foe)], ['自身不存在护盾', () => {}, b => shield(b.me)], ['对手没有异常状态', () => {}, b => ill(b.foe)], ['自身处于能力提升状态', b => up(b.me)], ['对手处于能力下降状态', b => down(b.foe)], ['自身不处于能力提升状态', () => {}, b => up(b.me)], ['自身未处于能力提升状态', () => {}, b => up(b.me)],
    ['对手处于烧伤状态', b => ill(b.foe)], ['对手不处于烧伤状态', () => {}, b => ill(b.foe)], ['对手处于烧伤或冻伤状态', b => ill(b.foe, 5)], ['双方任意一方处于异常状态', b => ill(b.me)], ['双方任意一方处于烧伤状态', b => ill(b.foe)], ['双方均不处于能力提升状态', () => {}, b => up(b.foe)], ['双方任意一方不处于烧伤状态', () => {}, b => { ill(b.me); ill(b.foe); }], ['自身处于能力下降状态或异常状态', b => ill(b.me)],
    ['自身体力高于对手', b => hp(b.foe, 900)], ['自身体力低于对手', b => hp(b.me, 900)], ['自身体力不低于对手', () => {}, b => hp(b.me, 900)], ['自身体力等于对手', () => {}, b => hp(b.me, 900)], ['对手体力高于自身', b => hp(b.me, 900)], ['自身满体力', () => {}, b => hp(b.me, 900)], ['自身未满体力', b => hp(b.me, 900)], ['自身体力低于最大体力的1/2', b => hp(b.me, 900)], ['自身体力高于1/2', () => {}, b => hp(b.me, 900)], ['对手体力低于30%', b => hp(b.foe, 500)], ['对手体力低于300', b => hp(b.foe, 200)], ['自身体力不高于最大体力的1/2', b => hp(b.me, 1000)], ['对手当前体力低于自身最大体力的1/2', b => hp(b.foe, 900)], ['自身体力百分比低于对手', b => hp(b.me, 900)],
    ['自身速度处于提升状态', b => { b.me.stages[4] = 1; }], ['自身处于防御提升状态', b => up(b.me)], ['自身处于双防提升状态', b => up(b.me)], ['自身不处于双防提升状态', () => {}, b => up(b.me)], ['自身攻击高于对手', b => { b.me.stats[1] = 9999; }, b => { b.foe.stats[1] = 9999; }], ['对手速度值高于自身', b => { b.foe.stats[5] = 9999; }, b => { b.me.stats[5] = 9999; }], ['自身能力等级高于对手', b => up(b.me)], ['对手任意1项技能PP归零', b => { b.foe.pet.moves.push({ id: 990012, pp: 0 }); }], ['对手选择了属性技能', () => {}, null, '战斗阶段结束时'], ['当回合自身使用了攻击技能', null, () => {}, '战斗阶段结束时'], ['当回合自身未使用攻击技能', () => {}, null, '战斗阶段结束时'], ['当回合对手使用了属性技能', () => {}, null, '战斗阶段结束时'], ['对手使用攻击技能', null, () => {}, '战斗阶段结束时'], ['自身后出手', b => { b.foe.stats[5] = 9999; }, b => { b.me.stats[5] = 9999; }, '战斗阶段结束时'], ['对手先出手', b => { b.foe.stats[5] = 9999; }, b => { b.me.stats[5] = 9999; }, '战斗阶段结束时'], ['当回合自身未造成攻击伤害', () => {}, null, '战斗阶段结束时'],
  ];
  for (const [cond, yes, no, time = '战斗阶段结束时'] of CASES) { const run = f => { const b = fight(time + '若' + cond + '则自身命中+1'); f(b); b.turn(WAIT); return b.me.stages[5]; }; whole(time + '若' + cond + '则自身命中+1'); if (yes) assert.equal(run(yes), 1, cond + ' 应当成立'); const other = no === undefined ? () => {} : no; if (other) assert.equal(run(other), 0, cond + ' 应当不成立'); }
});
test('奥斯里安：开场护盾，护盾还在就让对手全属性 -1', () => { const b = new Battle({ userId: 1, bag: [pet(3331, [WAIT], 1)], enemy: pet(10, [WAIT], 0), random: () => .5 }); b.turn(WAIT); assert.equal(b.me.eff.shield.hp, 250); assert.deepEqual(b.foe.stages, [-1, -1, -1, -1, -1, -1]); });
test('每种触发时机都会响', () => {
  const { text } = require('../src/effects.cjs'), foeUses = (tips, words, setup = () => {}, theirs = WAIT) => { const b = fight(tips, { theirs }); b.foe.eff.zz = { turns: 99, used: (_, s, o) => {} }; setup(b); if (words) { const go = text.souls.inner(words); b.foe.eff.zz.used = (x, s, o, i) => go(x, s, o, i); } b.turn(WAIT); return b.me.stages[5]; }, T = '自身命中+1';
  const hit = { 先: b => { b.me.stats[5] = 9999; }, 后: b => { b.foe.stats[5] = 9999; } };
  for (const [when, words, setup, theirs] of [
    ['登场时', ''], ['首次登场时', ''], ['回合开始时', ''], ['战斗阶段结束时', ''], ['自身使用技能后', ''], ['自身使用属性技能后', ''], ['自身使用技能命中前', ''], ['自身先出手时', '', hit.先], ['自身后出手时', '', hit.后], ['每次对手使用技能后', ''], ['对手使用属性技能时', ''], ['对手使用技能命中前', ''], ['自身受到攻击时', '', undefined, HIT], ['自身受到攻击伤害后', '', undefined, HIT], ['自身受到的攻击伤害低于900时', '', undefined, HIT],
    ['自身护盾消失时', '', b => { b.me.eff.shield = { hp: 1 }; }, HIT], ['自身能力提升状态被消除时', '消除对手能力提升状态', b => { b.me.stages[0] = 1; }], ['自身回合类效果被消除时', '消除对手回合类效果', b => { b.me.eff.t = { turns: 9 }; }], ['每次受到固定伤害、百分比伤害后', '附加100点固定伤害'], ['对手恢复体力时', '恢复自身100点体力', b => { b.foe.pet.hp = 500; }], ['对手攻击技能未命中时', '', b => { b.me.eff.d = { dodge: 100 }; P.moves[990014] = { ...P.moves[990011], mustHit: false }; b.foe.pet.moves = [{ id: 990014, pp: 40 }]; }],
  ]) assert.ok(foeUses(when + T, words, setup, theirs) >= 1, when);
  let b = fight('自身使用攻击技能后自身命中+1；自身造成的攻击伤害低于900则自身防御+1；自身攻击未打出致命一击则自身特防+1；自身使用攻击技能命中前自身攻击+1'); b.turn(HIT); assert.deepEqual([b.me.stages[5], b.me.stages[1], b.me.stages[3], b.me.stages[0]], [1, 1, 1, 1]);
  b = fight('自身击败对手时自身命中+1'); b.foe.pet.hp = 1; b.turn(HIT); assert.equal(b.me.stages[5], 1); b = fight('自身主动下场时使己方下只精灵登场后全属性+1', { bag: [pet(10, [WAIT], 2)] }); b.turn(WAIT); b.switchTo(2); assert.equal(b.me.stages[0], 1);
  b = fight('每3回合自身命中+1'); const got = []; for (let i = 0; i < 7; i++) { b.turn(WAIT); got.push(b.me.stages[5]); } assert.deepEqual(got, [0, 0, 0, 1, 1, 1, 2]);
});
