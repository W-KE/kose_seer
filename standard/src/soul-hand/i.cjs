'use strict';
/** 手写段落：最后一批能得到的精灵（4726 以后）。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, mem, key, now, later, next, curse, absorb, clear, dispel, fillPp, shield, raised, illness } = K;
const k = Array.from({ length: 24 }, key);
const sum = s => s.stages.reduce((n, v) => n + v, 0);
/** 4744 触发成功的三条效果；入梦失败一次，就把一条改为每回合开始触发。 */
function dream(b, s, o) {
  const m = s.eff[k[0]]; if (!m || m.at !== undefined && b.round - m.at <= m.gap) return false; m.at = b.round;
  if (b.roll(50) && b.inflict(o, ST.睡眠)) {
    if (!m.every.includes(0)) s.eff[k[1]] = { before: (b, me, foe, x) => { if (!attack(x.m)) return; dispel(b, foe); delete me.eff[k[1]]; } };
    if (!m.every.includes(1)) s.eff[k[2]] = { before: (b, me, foe, x) => { if (attack(x.m)) return; clear(foe); delete me.eff[k[2]]; } };
    if (!m.every.includes(2)) s.eff.noStatus ??= { uses: 1 };
  } else { m.gap = Math.max(0, m.gap - 1); const i = [0, 1, 2].find(n => !m.every.includes(n)); if (i !== undefined) m.every.push(i); }
}
/** 4738 的三种随机效果。 */
const LUCK = [(b, s) => b.heal(s, 250), (b, s) => { for (const i of ALL) b.shift(s, i, 1); }, (b, s) => { s.eff[k[3]] = { take: () => .5, uses: 1, on: 'hit' }; }];
/** 4753 用过“能力总级数到 36”之后不再有条件；对手到 36 则整个特性失效。 */
function fate(b, s, o) {
  const m = mem(s); if (m.gone) return false;
  for (const t of [s, o]) for (const i of [0, 1, 2, 3, 4, 5]) b.shift(t, i, i === 4 ? -1 : 1);
  const mine = sum(s), theirs = sum(o), calm = () => { now(s, k[4], { take: () => .5 }); curse(o, k[5], { mute: 100 }); };
  const drop = () => { const n = Math.abs(s.stages[4]); if (n) for (const i of ALL) b.shift(o, i, -n); }, stun = () => { b.inflict(o, ST.麻痹); b.inflict(o, ST.睡眠, undefined, true); };
  if (m.free) { calm(); drop(); stun(); } else if (mine > theirs) calm(); else if (mine < theirs) drop(); else stun();
}
module.exports = {
  4726: {
    '双方任意一方使用技能后自身双攻值之差': { human: true, parts: ['used', 'foeUsed'].map(time => ({ time, run: (b, s, o) => {
      const gap = s.stats[1] + s.stats[3] - o.stats[1] - o.stats[3]; if (gap <= 0) return false; const got = absorb(b, s, o, gap); if (got >= 2) shield(s, Math.floor(got / 2));
      const m = s.eff[k[6]] ??= { n: 0, tune: () => {} }; const n = Math.floor(got / 8); if (n) later(b, s, () => { m.n += n; m.boost = 1 + m.n / 100; });
    } })) },
  },
  4738: {
    '若本次的触发效果与上次一致': [],
    '战斗阶段结束时，随机触发以下效果': { human: true, parts: [
      T.round((b, s) => {
        const m = mem(s); m.moved ??= []; const left = [0, 1, 2].filter(i => !m.moved.includes(i)); if (!left.length) return false; const i = left[Math.floor(b.random() * left.length)];
        LUCK[i](b, s); if (m.luck === i) m.moved.push(i); m.luck = i;
      }),
      T.used((b, s) => { if (!s.first || !mem(s).moved?.length) return false; for (const i of mem(s).moved) LUCK[i](b, s); })] },
  },
  4739: {
    '自身的上述效果每有一个追加触发条件': { human: true, parts: [T.begin((b, s) => { const n = mem(s).terms || 0; if (!n) return false; now(s, k[7], { boost: 1 + .25 * n, used: (b, me, foe) => absorb(b, me, foe, 200) }); })] },
    '自身使用技能后80%令对手冰封': { human: true, parts: [T.used((b, s, o, x) => {
      const m = mem(s), n = m.terms || 0, met = [x.crit, x.value > 300, s.slot?.pp === 1].slice(0, n).some(Boolean); if (!(b.roll(80) || met) || !b.inflict(o, ST.冰封)) return false; m.terms = Math.min(3, n + 1);
    })] },
  },
  4740: (() => {
    const state = s => mem(s).drain ??= { rate: 40, cuts: 0 };
    const none = (b, s, o) => { if (!clear(o)) return; b.inflict(o, ST.混乱); Object.assign(state(s), { rate: 40, cuts: 0 }); };
    return {
      '自身登场之后，对手每次使用属性技能后': { human: true, parts: [T.foeUsed((b, s, o, x) => {
        if (attack(x.m)) return false; const m = state(s); if (m.rate > 0 && absorb(b, s, o, max(o) * m.rate / 100, true) > 0) { m.rate -= 10; m.cuts++; } else none(b, s, o);
      })] },
      '登场效果的比例减少后': { human: true, parts: [T.attacked((b, s, o) => { const m = state(s); if (!m.cuts) return false; if (!(absorb(b, s, o, max(o) * Math.min(40, 10 * m.cuts) / 100, true) > 0)) none(b, s, o); })] },
      '若对手未因上述任一效果受到百分比伤害': [],
    };
  })(),
  4743: {
    '自身使用攻击技能时，附加自身能力提升的能力下降状态': [T.attacking((b, s, o) => {
      let done = false; for (const i of ALL) if (s.stages[i] > 0) { const was = o.stages[i]; b.shift(o, i, -s.stages[i]); if (o.stages[i] < was) done = true; } if (!done) shield(o, 200);
    })],
  },
  4744: {
    '自身登场的当回合战斗阶段结束时触发1次入梦': { human: true, parts: [
      T.enter((b, s) => { s.eff[k[0]] = { gap: 3, every: [] }; }),
      T.round(dream),
      T.begin((b, s, o) => { const m = s.eff[k[0]]; if (!m?.every.length) return false; if (m.every.includes(0)) dispel(b, o); if (m.every.includes(1)) clear(o); if (m.every.includes(2)) s.eff.noStatus ??= { uses: 1 }; })] },
    '自身的入梦间隔为0回合时': { human: true, parts: [T.begin((b, s) => { if (s.eff[k[0]]?.gap !== 0) return false; now(s, k[8], { freePp: true, noWard: true }); })] },
  },
  4752: {
    '战斗阶段结束时，若对手所处的冻伤回合数达到5': { human: true, parts: [T.round((b, s, o) => {
      if (o.status[ST.冻伤] >= 5) return next(b, s, k[9], { used: (b, me, foe) => b.direct(foe, max(foe), true) }); b.heal(s, max(s) / 3); next(b, s, 'sureCrit', {});
    })] },
  },
  4753: {
    '回合开始时，令对手与自身速度-1': { human: true, parts: [T.begin(fate)] },
    '战斗阶段结束时，若自身所有能力等级之和为36': { human: true, parts: [T.round((b, s, o) => {
      const m = mem(s); if (sum(s) === 36) m.free = true; if (sum(o) !== 36) return false; m.gone = true; for (const key of Object.keys(s.eff)) if (/^p\d+$/.test(key)) delete s.eff[key];
    })] },
  },
  5000: {
    '自身首次于对手出手回合受到致死伤害时当回合保留': { human: true, parts: [
      T.begin((b, s) => { mem(s).snap = { pp: moves(s).map(m => m.pp), stages: [...s.stages], hp: s.pet.hp }; return false; }),
      { time: 'lethal', left: 1, run: (b, s) => { s.eff[k[10]] = { turns: 1, round: (b, me) => { const was = mem(me).snap; if (!was) return; me.pet.hp = was.hp; me.stages = [...was.stages]; moves(me).forEach((m, i) => { m.pp = was.pp[i]; }); } }; } }] },
  },
};
