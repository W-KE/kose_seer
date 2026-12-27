'use strict';
/** 手写段落：10 周年许愿兑换等新增途径带来的 3000 到 3500 号精灵。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, mem, key, now, later, next, curse, absorb, clear, raised } = K;
const k1 = key(), k2 = key(), k3 = key();
module.exports = {
  3115: {
    '50%免疫对手造成的攻击伤害，若触发则60%反弹免疫伤害的40%': [T.enter((b, s) => { s.eff[k1] = { ward: 50, onWard: (b, me, foe, v) => { if (b.roll(60)) b.direct(foe, v * .4); } }; })],
  },
  3117: {
    '连续使用攻击技能时，技能造成的伤害提升50%，连续使用属性技能时，消除对手回合类效果': [T.before((b, s, o, x) => {
      const m = mem(s), kind = attack(x.m) ? 'hit' : 'cast', again = m.kind === kind && m.at === b.round - 1; m.kind = kind; m.at = b.round; if (!again) return false;
      if (attack(x.m)) now(s, k2, { boost: 1.5 }); else clear(o);
    })],
  },
  3302: {
    '对手攻击技能命中前令对手烧伤，未触发则消除对手回合类效果': [T.incoming((b, s, o) => { if (!b.inflict(o, ST.烧伤)) clear(o); })],
    '若对手处于烧伤状态则自身下次使用的攻击技能先制+2': [T.round((b, s, o) => {
      if (o.status[ST.烧伤]) { s.eff[k3] = { prio: 2, boost: 2, attackOnly: true, uses: 1, on: 'attack' }; return; }
      const n = Math.floor(max(s) / 3); b.heal(s, n); b.direct(o, n, true);
    })],
  },
  3326: {
    '若自身体力高于回合开始时，则自身全属性+1、双防额外+2': [T.round((b, s) => { if (!(s.pet.hp > s.dawn)) return false; for (const i of ALL) b.shift(s, i, 1); b.shift(s, 1, 2); b.shift(s, 3, 2); })],
    '自身体力低于1/2时额外附加恢复量的固定伤害': [T.round((b, s, o) => { if (!(s.pet.hp < s.dawn)) return false; const low = s.pet.hp * 2 < max(s), before = s.pet.hp; b.heal(s, max(s) / 3); if (low) b.direct(o, s.pet.hp - before); })],
  },
  3347: {
    '首次登场后第1回合技能先制+2': [T.enter((b, s) => { const m = mem(s), n = m.came ? 1 : 2; m.came = true; now(s, k1, { prio: n }); })],
    '自身先出手时50%使自身造成的攻击伤害翻倍': [T.attacking((b, s, o) => { if (!s.first) return false; if (b.roll(50)) now(s, k2, { boost: 2 }); else absorb(b, s, o, 250); })],
  },
  3395: {
    '初始致命概率30%，每回合致命概率提升10%最高100%': [
      T.enter((b, s) => { s.eff[k3] = { critOdds: 30 }; }),
      T.round((b, s) => { const e = s.eff[k3]; if (!e) return false; e.critOdds = Math.min(100, e.critOdds + 10); })],
  },
  3476: {
    '当回合受到的攻击伤害转化为恢复自身体力': [T.begin((b, s) => { if (K.illness(s)) now(s, k1, { convert: true }); })],
    '每次使用攻击技能后60%威力翻倍': [
      T.attacking((b, s) => { const hit = b.roll(60); s.eff[k2] = { turns: 1, hit }; if (hit) now(s, k3, { boost: 2 }); }),
      T.attacked((b, s, o, x) => { if (s.eff[k2]?.hit !== false) return false; b.direct(o, x.value * .6); })],
    '若未击败当前对手，则下回合开始时50%使对手害怕': [T.round((b, s, o) => { if (o.pet.hp <= 0) return false; later(b, s, () => now(s, 'rouse', { begin: () => { if (!(b.roll(50) && b.inflict(o, ST.害怕))) b.shift(s, 2, 2); } })); })],
  },
};
