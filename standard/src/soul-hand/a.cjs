'use strict';
/** 手写段落：编号 4118 及以前。键是精灵编号，里面是“认不出的那段里的一小截原文”到效果；空数组表示这一截只是名目，效果在别的段里。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, previous, bench, fallen, inBag, mem, key, now, later, next, curse, absorb, heirs, clear, steal, plague, fillPp, drainPp, shield, raised, lowered, illness, pick, SIX } = K;
const k1 = key(), k2 = key(), k3 = key(), k4 = key(), k5 = key(), k6 = key();
const dropPp = (b, s) => { for (const m of pick(b, moves(s).filter(v => v.pp > 0), 1)) m.pp = 0; };
module.exports = {
  2739: {
    '自身处于烧伤状态，则自身造成的伤害提升50%': [T.attacking((b, s) => { if (s.status[ST.烧伤]) now(s, k1, { boost: 1.5 }); })],
    '对手处于烧伤状态，则当回合结束后': [T.round((b, s, o) => { if (o.status[ST.烧伤]) b.heal(s, max(s) / 3); })],
  },
  2959: {
    '若对手先出手则当回合免疫异常状态': [T.foeBefore((b, s) => { if (!s.first) now(s, 'noStatus', {}); })],
    '带有先手效果的技能': [T.enter((b, s) => { s.eff[k2] = { take: m => m.priority > 0 ? .4 : 1 }; })],
  },
  3036: {
    '可抵御100点攻击伤害的护盾': [T.enter((b, s) => shield(s, Math.min(600, 100 + 100 * s.pets.filter(p => p.hp > 0).length)))],
    '背包内每阵亡1只精灵': [T.enter((b, s) => { const n = fallen(s).length; if (n) s.eff[k3] = { boost: 1 + Math.min(50, 10 * n) / 100 }; })],
  },
  3082: { '对手每回合随机2项-1': [T.round((b, s, o) => { for (const i of pick(b, ALL, 2)) b.shift(o, i, -1); })] },
  3105: { '当回合若受到伤害则使自身免疫下次受到的攻击伤害': [T.hurt((b, s) => { s.eff[k4] = { ward: 100, uses: 1, on: 'hit' }; })] },
  3240: { '自身造成攻击伤害的40%恢复自身体力': [T.struck((b, s, o, x) => b.heal(s, x.value * (s.pet.hp * 2 < max(s) ? .6 : .4)))] },
  3289: { '首次登场当回合自身无效对手攻击技能': [T.enter((b, s, o) => { const m = mem(s); if (!m.came) { m.came = true; curse(o, k5, { noAttack: 100 }); } else curse(o, k5, { mute: 100 }, 2); })] },
  3322: {
    '若对手使用攻击技能则造成的攻击伤害不高于': [T.foeBefore((b, s, o, x) => { if (attack(x.m)) now(s, k1, { cap: Math.floor(max(s) / 2) }); else now(s, 'noStatus', { round: () => { s.stages = s.stages.map(v => Math.max(0, v)); } }); })],
    '自身死亡后则己方下只登场精灵获得500点护盾': [T.dead((b, s) => heirs(s, f => { shield(f.self, 500); f.self.eff.noStatus = { uses: 1 }; }))],
  },
  3340: { '先出手时50%使对手技能无效': [T.before((b, s, o) => { if (!s.first) return false; if (b.roll(raised(s) ? 65 : 50)) curse(o, k1, { noAttack: 100, mute: 100 }); else shield(s, 300); })] },
  3372: {
    '当回合使用技能类型与上次相同时先制+1': [
      T.begin((b, s) => { const a = chosen(s), p = previous(s); if (a && p && attack(a) === attack(p)) now(s, k1, { prio: 1, boost: 1.5 }); }),
      T.before((b, s, o, x) => { const p = previous(s); if (!p) return false; if (attack(x.m) !== attack(p)) { b.heal(s, max(s) / 3); b.direct(o, max(s) / 3); } if (!(b.roll(50) && plague(b, o, SIX, 1))) now(s, k2, { round: () => b.direct(o, max(o) / 3) }); })],
  },
  3406: {
    '对手每处于1种能力提升状态，当回合自身攻击附加65点固定伤害': [T.begin((b, s, o) => { const n = raised(o); if (n) now(s, k1, { flat: 65 * n }); else { now(s, k1, { prio: 1, attackOnly: true }); now(s, k2, { used: (b, me, foe, x) => { if (attack(x.m) && b.roll(foe.pet.hp * 100 / max(foe))) b.inflict(foe, ST.麻痹); } }); } })],
    '使自身下3次技能先制+3': [T.round((b, s, o) => { if (!(s.pet.hp > 0 && s.pet.hp < o.pet.hp && s.pet.hp * 3 < max(s))) return false; b.heal(s, max(s)); s.stages = s.stages.map(v => Math.max(0, v)); s.status.fill(0); clear(o); delete o.eff.shield; delete o.eff.cover; later(b, s, () => { s.eff[k3] = { prio: 3, boost: 2, uses: 3, on: 'skill' }; }); })],
  },
  3890: {
    '物理攻击命中后则100%令对手烧伤': [T.used((b, s, o, x) => { if (!attack(x.m)) return false; b.inflict(o, ST.烧伤); now(s, k1, { round: () => { if (x.m.category === 1) b.heal(s, max(s) / 3); else b.direct(o, max(o) / 3); } }); })],
  },
  3891: {
    '使用攻击技能命中前30%打出致命一击': [T.attacking((b, s) => { const m = mem(s), p = m.crit ?? 30; if (b.roll(p)) now(s, 'sureCrit', {}); m.crit = Math.min(100, p + 10); })],
    '自身体力低于最大体力的1/3则吸取对手能力提升状态': [T.round((b, s, o) => { if (!(s.pet.hp * 3 < max(s))) return false; steal({ b, self: s, foe: o }); clear(o); b.heal(s, max(s)); fillPp(s); })],
  },
  3961: {
    '受到的攻击伤害低于300则自身从下回合起': [T.hurt((b, s, o, x) => { if (x.value < 300) later(b, s, () => { const e = s.eff[k1] ??= { boost: 1 }; e.boost = Math.min(1.9, e.boost + .3); }); })],
    '受到的攻击伤害高于300则自身从下回合起': [T.hurt((b, s, o, x) => { if (x.value > 300) later(b, s, () => { const e = s.eff[k2] ??= { prio: 0, attackOnly: true }; e.prio = Math.min(3, e.prio + 1); }); })],
  },
  3966: {
    '每回合开始时对手30%受到自身的影响': [T.begin((b, s, o) => { if (!(b.roll(30) && b.inflict(o, ST.睡眠))) now(s, k1, { take: () => .7 }); })],
    '自身受到攻击后下2回合造成的攻击伤害提升100%': [T.hit((b, s) => { const prio = s.pet.hp * 3 < max(s) ? 3 : s.pet.hp * 2 < max(s) ? 2 : 0; next(b, s, k2, { boost: 2, prio }, 2); })],
  },
  3970: {
    '自身每损失最大体力的25%': [T.begin((b, s) => { const n = Math.floor(lost(s) * 4 / max(s)); if (n) now(s, k1, { boost: 1 + .5 * n }); })],
    '使用攻击时，若自身当前体力低于最大体力的50%': [
      T.attacking((b, s) => { if (s.pet.hp * 10 < max(s) * 3) now(s, 'sureCrit', {}); }),
      T.attacked((b, s, o, x) => { if (!(s.pet.hp * 2 < max(s))) return false; const low = s.pet.hp * 10 < max(s) * 4, got = b.direct(o, x.value / 2); if (low) b.heal(s, got); })],
  },
  3977: {
    '则对手攻击技能命中率减少50%': [T.begin((b, s, o) => { if (raised(o) || lowered(o)) curse(o, k1, { blind: 50 }); })],
    '若对手当回合能力等级发生变化': [T.begin((b, s, o) => { const before = o.stages.join(); now(s, k2, { round: () => { if (o.stages.join() === before) return; if (b.roll(50) && b.inflict(o, ST.害怕)) return; dropPp(b, o); later(b, o, () => curse(o, k3, { prio: -1 })); } }); })],
  },
  3983: { '登场1回合内为自身附加1个自身最大体力1/3的护盾': [T.enter((b, s) => { s.eff.shield = { hp: Math.max(Math.floor(max(s) / 3), s.eff.shield?.hp || 0), turns: 1 }; })] },
  3987: {
    '若自身满体力则自身技能命中后50%令对手疲惫': [T.begin((b, s) => {
      const hp = s.pet.hp, top = max(s), full = hp >= top, heal = hp * 10 < top * 8, control = hp * 2 < top;
      if (hp * 10 < top * 3) now(s, k1, { prio: 1 });
      if (full || heal) now(s, k2, { used: (b, me, foe, x) => { if (full && b.roll(control ? 80 : 50)) b.inflict(foe, ST.疲惫); if (heal) b.heal(me, x.value / 2); } });
    })],
  },
  3991: {
    '若自身体力高于或等于回合开始时': [T.round((b, s) => { if (s.pet.hp >= s.dawn) next(b, s, k1, { used: (b, me, o, x) => { if (attack(x.m)) for (const i of ALL) b.shift(o, i, -1); } }); else next(b, s, k1, { boost: 2 }); })],
  },
  3994: {
    '登场后召唤狂怒雷电': [],
    '若自身体力高于最大体力的1/2则当回合攻击技能造成的伤害提升50%': [T.attacking((b, s) => { if (s.pet.hp * 2 > max(s)) now(s, k1, { boost: s.first ? 2 : 1.5 }); })],
    '自身已损失体力50%的百分比伤害': [T.attacked((b, s, o) => { if (!(s.pet.hp * 2 < max(s))) return false; b.direct(o, lost(s) * (s.first ? 1 : .5), true); })],
  },
  4017: {
    '自身受到攻击后下1次使用攻击造成的伤害提升100%': [T.hit((b, s) => { s.eff[k1] = { boost: inBag(s, 3983) ? 2.5 : 2, uses: 1, on: 'attack' }; })],
    '若自身体力低于对手且攻击技能先出手时': [T.attacked((b, s, o, x) => {
      if (!s.first || s.dawn === o.dawn || !(x.value > 300 || b.roll(50))) return false;
      if (s.dawn < o.dawn) now(s, 'noStatus', {}); else curse(o, k2, { mute: 100 });
    })],
  },
  4023: {
    '当回合自身使用属性技能则下回合令对手无法通过自身技能恢复体力': [T.used((b, s, o, x) => {
      const m = mem(s); if (attack(x.m)) { m.casts = 0; return false; }
      const n = m.casts = (m.cast === b.round - 1 ? m.casts : 0) + 1; m.cast = b.round;
      later(b, o, () => curse(o, 'noHeal', {})); if (n >= 2) next(b, s, 'sureCrit', {}); if (n >= 3) next(b, s, k1, { ward: 100 });
    })],
  },
  4024: {
    '自身技能先出手时吸取对手最大体力的1/3': [T.used((b, s, o) => { if (s.first) absorb(b, s, o, max(o) / 3, true); else { b.heal(s, max(s) / 3); b.direct(o, max(s) / 3, true); } })],
    '利用大地将其转换为自身的力量': [T.round((b, s) => { if (!s.taken) return false; const n = Math.min(400, Math.floor(s.taken / 2)); shield(s, n); next(b, s, k1, { used: (b, me, o, x) => { if (attack(x.m)) b.direct(o, n, true); } }); })],
  },
  4030: {
    '受到海洋的庇护': [T.round((b, s, o) => { const k = s.pet.hp * 2 < max(s) ? 2 : 1, n = b.between(200, 300) * k; b.direct(o, n); b.heal(s, n); for (const i of pick(b, ALL, 3)) b.shift(s, i, k); })],
  },
  4032: {
    '随机领悟六大界神的1个秘法': [T.round((b, s, o) => {
      [() => { shield(s, 200); s.eff.cover = { ...s.eff.cover, hp: Math.max(200, s.eff.cover?.hp || 0) }; }, () => { b.direct(o, 200); b.heal(s, 200); }, () => dropPp(b, o),
        () => next(b, s, 'sureCrit', {}), () => next(b, s, k1, { over: 400 }), () => next(b, s, k2, { prio: 1, attackOnly: true })][b.between(0, 5)]();
    })],
    '为自身附加200点护盾和200点护罩': [], '附加200点固定伤害并恢复等量体力': [], '使对手随机1项技能PP归零': [], '下回合攻击必定打出致命一击': [], '下回合免疫高于400的攻击伤害': [], '下回合攻击技能先制+1': [],
  },
  4038: {
    '自身首次登场受到的伤害高于200': [T.round((b, s, o) => {
      const first = s.outs.get(s.pet) === 1; if (!(first ? s.taken > 200 : b.round === s.arrived + 1 && s.taken > 300)) return false;
      if (b.roll(50)) later(b, o, () => curse(o, k3, { noAttack: 100 })); else b.direct(o, max(o) / 3);
    })],
  },
  4043: { '为自身附加已损失体力100%的护盾': [T.round((b, s, o) => { const n = s.pet.hp < o.pet.hp ? Math.min(600, lost(s) * 1.5) : lost(s); if (n >= 1) shield(s, Math.floor(n)); })] },
  4082: {
    '若对手处于异常状态则当回合自身攻击造成的伤害提升50%': [T.begin((b, s, o) => {
      if (illness(o)) return now(s, k1, { boost: 1.5 });
      const e = { dodge: 50, turns: 1 }; s.eff[k2] = e; now(s, k3, { round: () => { if (e.saved === undefined) b.inflict(o, b.roll(50) ? ST.冻伤 : ST.烧伤); } });
    })],
  },
  4085: {
    '自身受到的攻击伤害低于自身最大体力的25%则100%令对手石化': [T.hurt((b, s, o, x) => { if (!(x.value * 4 < max(s) && b.inflict(o, ST.石化))) drainPp(o, 1); })],
    '体力高于自身最大体力的50%则下回合免疫异常状态': [T.round((b, s) => { if (s.pet.hp * 2 > max(s)) next(b, s, 'noStatus', {}); else if (s.pet.hp * 2 < max(s)) next(b, s, k4, { take: () => .5 }); })],
  },
  4090: {
    '自身连续先出手则技能命中后': [
      T.used((b, s, o) => { if (!(s.first && mem(s).led === b.round - 1)) return false; const n = max(o) * .3, low = s.pet.hp * 2 < max(s), got = b.direct(o, n); if (low) b.heal(s, got); }),
      T.round((b, s) => { if (s.first) mem(s).led = b.round; })],
    '若对手处于异常状态则自身下回合造成的攻击伤害提升50%': [T.round((b, s, o) => { if (illness(o)) next(b, s, k5, { before: (b, me) => now(me, k6, { boost: me.first ? 2 : 1.5 }) }); })],
    '若对手处于不异常状态则自身下回合攻击先制+1': [T.round((b, s, o) => { if (!illness(o)) next(b, s, k4, { prio: 1, attackOnly: true }); })],
  },
  4094: {
    '自身死亡时，若对手体力低于250则自身残留1点体力': [T.begin((b, s, o) => { if (!mem(s).spared && o.pet.hp < 250) now(s, 'endure', { left: 1, saved: () => { mem(s).spared = true; delete s.eff.endure; } }); })],
    '当回合使用的技能类型与上回合相同则附加150-350点固定伤害': [T.used((b, s, o, x) => {
      const p = previous(s); if (!p) return false;
      if (attack(p) === attack(x.m)) b.direct(o, b.between(150, 350)); else if (!(b.roll(50) && b.inflict(o, ST.冰封))) next(b, s, k1, { prio: 1, attackOnly: true });
    })],
  },
  4118: {
    '使用属性技能则附加对手双防总和20%的固定伤害': [T.cast((b, s, o) => { const m = mem(s), p = m.wall ?? 20; b.direct(o, (o.stats[2] + o.stats[4]) * p / 100); m.wall = Math.min(50, p + 10); })],
  },
};
