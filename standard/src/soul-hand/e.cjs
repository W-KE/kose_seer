'use strict';
/** 手写段落：要对战内核另外支持的机制（技能冷却、先制上限、无视速度提升、不计克制、陷入异常时触发）。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, previous, fallen, mem, key, now, later, next, curse, absorb, addMax, heirs, clear, dispel, fillPp, drainPp, shield, raised, lowered, illness, pick, CONTROL } = K;
const k1 = key(), k2 = key(), k3 = key(), k4 = key(), k5 = key(), k6 = key();
const DRAGON = 15, draconic = (b, s) => b.typeParts(s).includes(DRAGON);
/** 4305、4257：对手下回合不能再用这回合的技能。 */
const cool = (b, o, id, turns, k) => later(b, o, () => curse(o, k, { banned: [id] }, turns));
/** 回命：体力恢复效果提升 100%（4625 的说明）。 */
const mend = o => { o.eff.mend = { turns: 3, healUp: 100, mark: 'mend' }; };
/** 4499 的两个印记。 */
function marks(b, s, o) {
  const dead = () => fallen(s).length + fallen(o).length; const n = dead(); if (n >= 2) { s.eff.body = { turns: 3, used: (b, me) => b.heal(me, 100) }; o.eff.drain = { turns: 3, bad: true, used: (b, foe) => b.direct(foe, 100) }; }
  if (n >= 4) now(s, 'noDrop', {}); if (n >= 6) now(s, 'noStatus', {}); if (n >= 8) now(s, k1, { prio: 100 }); if (n >= 10) curse(o, k2, { noAttack: 100, mute: 100 });
}
/** 4748：1 到 4 号位技能的 PP 排成二阶矩阵。 */
const rank = s => { const [a = 0, c = 0, d = 0, e = 0] = moves(s).map(m => m.pp); return !a && !c && !d && !e ? 0 : a * e - c * d === 0 ? 1 : 2; };
/** 4655 的三种减免，属性技能依次把一种换成加成。 */
function prism(e) {
  const done = e.turned; e.take = done > 0 ? undefined : () => .5; e.boost = done > 0 ? 1.5 : undefined;
  e.soak = undefined; e.soakOn = undefined; e.push = undefined;
  if (done < 2) { e.soak = 50; e.soakOn = 'flat'; } if (done === 2) { e.soak = 50; e.soakOn = 'percent'; }
}
module.exports = {
  4305: {
    '为对手所有技能附加冷却时间': [T.round((b, s, o) => { if (o.slot && !o.eff[k3]?.banned.includes(o.slot.id)) cool(b, o, o.slot.id, s.pet.hp * 2 < max(s) ? 2 : 1, k3); })],
  },
  4257: {
    '则当回合对手使用属性技能先制-1且下回合无法使用该属性技能': [
      T.begin((b, s, o) => { if (!(s.pet.hp > o.pet.hp)) return false; curse(o, k4, { prio: -1, statusOnly: true }); now(s, k5, { round: () => { const used = moveOf(o.slot); if (used && !attack(used)) cool(b, o, o.slot.id, 1, k6); } }); })],
  },
  4339: {
    '若自身已经拥有护盾则无视对手速度能力提升状态': [
      T.used((b, s) => shield(s, 300)),
      T.begin((b, s, o) => {
        if (!s.eff.shield?.hp) return false; const m = chosen(s); if (!m) return false;
        if (attack(m)) now(s, k1, { ignoreRise: true, boost: 2 }); else now(s, k1, { used: (b, me, foe) => { if (!(b.roll(70) && b.inflict(foe, ST.焚烬))) b.inflict(foe, ST.烧伤); } });
      })],
  },
  4405: {
    '奇数回合登场3回合内对手恢复体力时恢复效果减少100%': [T.enter((b, s, o) => { if ((b.round - s.arrived) === 0 && b.round % 2 === 0) curse(o, 'noHeal', {}, 3); })],
  },
  4499: {
    '≥2只：为自身附加持续3回合的回体': [T.enter(marks)],
    '≥4只：当回合免疫受到的能力下降状态': [], '≥6只：当回合免疫受到的异常状态': [], '≥8只：当回合所有技能必定先出手': [], '≥10只：当回合令对手使用的技能无效': [],
    '回合开始时若自身持有回体': { human: true, parts: [T.begin((b, s, o) => {
      const e = s.eff.body; if (!e) return false; const n = fallen(s).length; if (n) now(s, k3, { boost: 1 + .2 * n });
      e.gone = () => { if (clear(o)) later(b, o, () => curse(o, k4, { noAttack: 100 })); };
    })] },
    '回合开始时若对手持有失体': { human: true, parts: [T.begin((b, s, o) => {
      const e = o.eff.drain; if (!e) return false; const n = fallen(o).length; if (n) now(s, k5, { push: 10 * n });
      e.gone = () => { if (dispel(b, o)) later(b, o, () => curse(o, k6, { mute: 100 })); };
    })] },
    '（所有特效boss无效）': [], '回体Ⅰ：持有精灵使用技能后恢复自身100点体力': [], '失体Ⅰ：持有精灵使用技能后受到100点固定伤害': [], '根据双方当前场下的阵亡精灵总数获得如下效果': [],
  },
  4502: { '且对手的先制等级最高3': [T.enter((b, s) => { now(s, 'breach', {}, 1); now(s, k2, { foePrioCap: 3 }, 1); })] },
  4510: {
    '自身在场期间防御、特防值等于攻击、特攻值中较低的1项': [T.enter((b, s, o) => { s.stats[2] = s.stats[4] = Math.min(s.stats[1], s.stats[3]); curse(o, k3, { healUp: -50 }, 0); }), T.leave((b, s, o) => { delete o.eff[k3]; }), T.dead((b, s, o) => { delete o.eff[k3]; })],
  },
  4516: { '若对手处于异常状态则当回合受到的百分比伤害提升50%': [T.begin((b, s, o) => { const e = {}; if (illness(s)) { e.soak = 100; e.soakOn = 'percent'; } if (illness(o)) e.push = 50; now(s, k4, e); })] },
  4556: { '若当回合对手未使用技能则直到下场自身造成的攻击伤害提升20%': [T.round((b, s, o) => { if (o.slot && o.moved === b.round) return false; const e = s.eff[k5] ??= { boost: 1 }; e.boost = Math.min(2, e.boost + .2); })] },
  4569: {
    '自身每次进入异常状态时恢复自身所有技能PP': [
      T.enter((b, s) => { s.eff[k6] = { afflicted: (b, me) => { fillPp(me); me.eff.rush = { prio: 1, attackOnly: true, uses: 1, on: 'attack' }; } }; }),
      T.kill((b, s, o) => { if (illness(s) || illness(o)) o.later.push(f => f.b.inflict(f.foe, ST.麻痹)); })],
  },
  4572: {
    '对手每处于异常状态、能力下降状态、能力提升状态中的1种': [T.begin((b, s, o) => { const n = [illness(o), lowered(o), raised(o)].filter(v => v > 0).length; if (n) now(s, k1, { boost: 1 + .5 * n }); })],
  },
  4618: {
    '若对手的系别中带有龙系则本次攻击伤害不计算克制倍数': [
      T.begin((b, s, o) => { if (draconic(b, o)) now(s, k2, { neutralFoe: true }); }),
      T.foeBefore((b, s, o, x) => { if (attack(x.m) || !draconic(b, o)) return false; now(s, 'noStatus', {}); })],
  },
  4655: {
    '登场后获得50%的攻击伤害、固定伤害、百分比伤害减免': [
      T.enter((b, s) => { const e = s.eff.prism = { turned: 0 }; prism(e); }),
      T.cast((b, s) => { const e = s.eff.prism; if (!e || e.turned >= 3) return false; e.turned++; prism(e); })],
    '若本次在场未触发过转变则自身所处异常状态回合数-1': [T.foeUsed((b, s, o, x) => { if (!x.hit || s.eff.prism?.turned) return false; s.status = s.status.map(n => Math.max(0, n - 1)); })],
    '若本次在场触发过转变则恢复200点体力': [T.round((b, s) => { if (!s.eff.prism?.turned) return false; b.heal(s, 200); })],
    '若本次在场已触发全部转变则令对手瘫痪': [T.dead((b, s, o) => { if (!(s.eff.prism?.turned >= 3)) return false; b.inflict(o, ST.瘫痪); })],
  },
  4658: {
    '自身登场后的3回合内每次进入异常状态时将之转化为3回合的沉默': [T.enter((b, s) => {
      const m = mem(s); m.records = [];
      s.eff.noStatus = { odds: () => b.round - s.arrived <= 3 && m.records.length < 4 ? 100 : 0, safe: (b, me, foe, i) => { m.records.push(i); me.status[ST.沉默] = 3; } };
    })],
    '每次使用攻击技能后清除首个异常状态的记录': [T.attacked((b, s, o) => { if (!(b.round - s.arrived > 3) || !mem(s).records?.length) return false; mem(s).records.shift(); absorb(b, s, o, max(o) / 3); })],
    '自身在场时每持有1个异常状态的记录': [T.enter((b, s) => { s.eff[k3] = { tune: (b, me) => { me.eff[k3].boost = 1 + .3 * (mem(me).records?.length || 0); }, round: (b, me) => { const n = mem(me).records?.length || 0; if (n) b.heal(me, max(me) * .15 * n); } }; })],
    '自身下场时清除异常状态的记录并依次附加给己方下只出战精灵': (() => {
      const pass = (b, s) => { const list = mem(s).records?.splice(0) || []; if (list.length) heirs(s, f => { for (const i of list) f.b.inflict(f.self, i, undefined, true); }); };
      return [T.leave(pass), T.dead(pass)];
    })(),
  },
  4669: {
    '自身登场时为对手附加3回合的回命': [T.enter((b, s, o) => { if (o.eff.mend?.mark !== 'mend') return void mend(o); if (dispel(b, o) + clear(o)) b.inflict(o, ST.焚烬); })],
    '自身使用攻击技能时，若对手处于回命': [T.attacking((b, s, o) => {
      if (o.eff.mend?.mark !== 'mend') return void curse(o, k4, { healUp: -100 }, 2); if (clear(o)) now(s, k5, { boost: 2 });
    })],
  },
  4671: {
    '若自身体力不低于上回合开始则当回合技能先制+1且必定命中': [T.begin((b, s) => {
      const m = mem(s), was = m.round === b.round - 1 ? m.hp : undefined; m.hp = s.pet.hp; m.round = b.round; if (was === undefined) return false;
      if (s.pet.hp >= was) now(s, k6, { prio: 1, sureAim: true }); else now(s, k6, { used: (b, me, foe) => absorb(b, me, foe, max(foe) / 3) });
    })],
  },
  4748: {
    '设自身1-4号位技能的PP为1个2阶矩阵': [],
    '=0，免疫并反弹受到的异常状态': [T.begin((b, s) => { if (rank(s) !== 0) return false; now(s, 'noStatus', { bounce: true }); now(s, k1, { ward: 100, onWard: (b, me, foe, v) => b.direct(foe, v), round: () => { b.heal(s, max(s)); fillPp(s); } }); })],
    '=1，受到的攻击伤害减少50%': [T.begin((b, s, o) => { if (rank(s) !== 1) return false; now(s, k2, { take: () => .5, round: () => { for (const m of pick(b, moves(o).filter(v => v.pp > 0), 1)) m.pp = 0; } }); })],
    '=2，造成的攻击伤害提升100%': [T.begin((b, s) => { if (rank(s) === 2) now(s, k3, { boost: 2, noWard: true }); })],
  },
};
