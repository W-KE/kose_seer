'use strict';
/** 手写段落：编号 4600 及以后。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, previous, bench, fallen, timed, mem, key, now, later, next, curse, absorb, addMax, heirs, clear, dispel, steal, slay, plague, fillPp, drainPp, shield, raised, lowered, illness, pick } = K;
const k1 = key(), k2 = key(), k3 = key(), k4 = key(), k5 = key(), k6 = key();
const drop = (b, s, n) => { for (const m of pick(b, moves(s).filter(v => v.pp > 0), 1)) m.pp = Math.max(0, m.pp - n); };
const cover = (s, n) => { s.eff.cover = { ...s.eff.cover, hp: Math.max(n, s.eff.cover?.hp || 0) }; };
const controlled = s => K.CONTROL.filter(i => s.status[i] > 0), weakened = s => K.WEAK.filter(i => s.status[i] > 0).length;
/** 帕诺：免疫对手这一系的攻击；别的系的攻击让自己技能 PP 减 2 换一样清除。 */
function armour(type, gain, clean) {
  return T.incoming((b, s, o, x) => {
    if (x.m.type === type) { now(s, k1, { ward: 100, onWard: () => gain(b, s) }); return; }
    drainPp(s, 2); delete s.eff[k1]; clean(b, s, o);
  });
}
const WATER = 2, FIRE = 3, GRASS = 1;
/** 4625 的回命、失命。 */
const heal3 = (side, by) => { side.eff[k2] = { turns: 3, healUp: by, mark: by > 0 ? 'mend' : 'wither', ...(by > 0 && { bad: false }) }; };
const flip = s => { s.pet.hp = Math.max(1, max(s) - s.pet.hp); };
module.exports = {
  4603: {
    '己方场下每有1个精灵存活自身受到的攻击伤害减少10%': [
      T.begin((b, s) => { const n = bench(s).length; if (n) now(s, k1, { take: () => 1 - .1 * n }); }),
      T.used((b, s, o) => { const n = fallen(s).length; if (!n) return false; b.direct(o, max(o) * .07 * n, true); })],
  },
  4605: {
    '战斗每开始1个回合，自身攻击技能提升5点威力': [T.begin((b, s) => now(s, k1, { addPower: 5 * (b.round + 1), prio: Math.floor((b.round + 1) / 10) }))],
    '若自身不处于能力提升状态则当回合自身技能将对手能力提升视为能力下降': [T.begin((b, s, o) => {
      const e = {}; if (!raised(s)) e.invert = true; if (!lowered(s)) { if (s.pet.hp < o.pet.hp) e.soak = 60; else if (s.pet.hp > o.pet.hp) e.push = 30; }
      now(s, k2, e);
    })],
  },
  4608: {
    '自身额外提升200点最大体力，自身体力高于对手时能力提升状态无法被消除': [
      T.enter((b, s) => addMax(s, 200)),
      T.begin((b, s, o) => { if (s.pet.hp > o.pet.hp) now(s, 'firm', {}); else if (s.pet.hp < o.pet.hp) { b.shift(o, 4, -2); b.shift(o, 1, -2); } })],
    '自身被击败后反转对手能力提升状态': [T.dead((b, s, o) => { if (!raised(o) || o.eff.firm) return false; o.stages = o.stages.map(v => -Math.abs(v)); curse(o, 'stuck', {}, 2); })],
  },
  4611: {
    '对手使用技能后令对手流血': [
      T.begin((b, s) => { const took = s.eff[k3] = { turns: 1, soaked: (b, me, foe, x) => { took[x.percent ? 'percent' : 'flat'] = true; } }; }),
      T.foeUsed((b, s, o, x) => {
        if (!x.hit) return false; b.inflict(o, ST.流血); if (s.taken) next(b, s, k4, { take: () => .5 });
        const took = s.eff[k3]; if (took?.flat) b.direct(o, max(o) / 3, true); if (took?.percent) b.heal(s, max(s) / 3);
      })],
    '若自身处于异常状态则自身攻击技能先制+1且造成伤害提升100%': [T.begin((b, s, o) => { if (!illness(s)) return false; now(s, k5, { prio: 1, attackOnly: true, boost: 2 }); if (controlled(s).length) curse(o, k6, { mute: 100 }); })],
  },
  4612: {
    '双方每次使用技能后自身吸取对手所有技能1点PP': (() => {
      const run = (b, s, o) => { drainPp(o, 1); fillPp(s, 1); if (moves(s).every(m => m.pp >= P.maxPp(s.pet, m.id))) shield(s, 300); };
      return [T.used(run), T.foeUsed(run)];
    })(),
    '若自身处于能力提升则消除双方回合类效果与能力提升': [T.begin((b, s, o) => {
      if (!raised(s)) return false; const done = [clear(s), clear(o), dispel(b, s), dispel(b, o)].some(n => n > 0); if (!done) return;
      now(s, 'noStatus', {}); const n = Math.floor((s.eff.shield?.hp || 0) / 300); if (n) now(s, k1, { boost: 1 + .5 * n });
    })],
  },
  4613: {
    '对手先出手时当回合自身受到的攻击伤害减少20%': [T.incoming((b, s, o) => {
      if (s.first) return false; const nemesis = P.typeRate(b.typeOf(o), b.typeOf(s)) > 1; now(s, k2, nemesis ? { take: () => .6, soak: 40, soakOn: 'percent' } : { take: () => .8 });
    })],
    '自身先出手时当回合自身造成的攻击伤害提升30%': [T.attacking((b, s, o) => {
      if (!s.first) return false; const nemesis = P.typeRate(b.typeOf(s), b.typeOf(o)) > 1; now(s, k3, nemesis ? { boost: 1.6, push: 60 } : { boost: 1.3 });
    })],
    '每回合结束后自身恢复当前体力的30%': [T.round((b, s) => { b.heal(s, s.pet.hp * .3); if (s.pet.hp >= max(s)) for (const i of ALL) b.shift(s, i, 1); else next(b, s, k4, { prio: 1 }); })],
  },
  4617: {
    '自身使用攻击技能后随机附加烧伤、失明中的1种异常状态': [T.attacked((b, s, o) => {
      const i = b.roll(50) ? ST.烧伤 : ST.失明; if (!b.inflict(o, i)) return; if (i === ST.烧伤) b.direct(o, 300); else drop(b, o, 99);
    })],
  },
  4618: {
    '若对手没有窥目则附加窥目并吸取对手300点体力': (() => {
      const run = (b, s, o) => {
        if (!o.eff.peek) { o.eff.peek = { bad: true }; absorb(b, s, o, 300); return; }
        delete o.eff.peek; if (illness(o)) { o.status.fill(0); b.inflict(o, ST.诅咒); } else b.inflict(o, ST.害怕);
      };
      return [T.attacked(run), T.hit(run)];
    })(),
  },
  4623: {
    '对手先出手时当回合自身受到的攻击伤害与百分比伤害减少20%': [
      T.incoming((b, s) => { if (s.first) return false; now(s, k5, { take: () => .8, soak: 20, soakOn: 'percent' }); }),
      T.hurt((b, s) => { if (s.first || !illness(s)) return false; s.status.fill(0); b.inflict(s, ST.流血); }),
      T.attacking((b, s) => { if (s.first) now(s, k6, { boost: 1.5, push: 50 }); }),
      T.struck((b, s, o, x) => { if (!s.first) return false; s.eff.shield = { ...s.eff.shield, hp: Math.max(s.eff.shield?.hp || 0, Math.min(300, (s.eff.shield?.hp || 0) + x.value)) }; })],
    '若自身满体力则全属性+1且恢复攻击技能1点PP': [T.round((b, s) => {
      if (s.pet.hp >= max(s)) { for (const i of ALL) b.shift(s, i, 1); for (const m of moves(s)) if (attack(P.moves[m.id])) m.pp = Math.min(P.maxPp(s.pet, m.id), m.pp + 1); return; }
      next(b, s, k1, { prio: 1, before: (b, me, o, x) => { if (attack(x.m)) now(me, 'sureCrit', {}); } });
    })],
  },
  4625: {
    '回命：体力恢复效果提升100%': [], '失命：体力恢复效果减少100%': [],
    '自身每次登场时，若自身体力低于对手则获得3回合的失命': [T.enter((b, s, o) => { if (s.pet.hp < o.pet.hp) { heal3(s, -100); heal3(o, 100); } })],
    '回合开始时，若对手持有回命则当回合对手造成的攻击伤害减少': [
      T.begin((b, s, o) => { if (o.eff[k2]?.mark === 'mend') now(s, k3, { minus: Math.floor(Math.abs(o.pet.hp - s.pet.hp) / 2) }); }),
      T.begin((b, s, o) => { const gap = Math.floor(Math.abs(o.pet.hp - s.pet.hp) / 2); if (s.eff[k2]?.mark === 'wither' && gap) now(s, k4, { used: (b, me, foe, x) => { if (attack(x.m)) b.direct(foe, gap, true); } }); })],
    '若当回合自身持有的失命消失则反转自身当前体力与已损失体力': [T.begin((b, s, o) => {
      const mine = s.eff[k2], theirs = o.eff[k2]; if (mine?.mark === 'wither') mine.gone = () => later(b, s, () => flip(s)); if (theirs?.mark === 'mend') theirs.gone = () => later(b, s, () => flip(o));
    })],
  },
  4631: {
    '对手每次使用技能后若自身双防能力等级之和高于对手则令对手石化': [T.foeUsed((b, s, o, x) => {
      if (!x.hit || !(s.stages[1] + s.stages[3] > o.stages[1] + o.stages[3])) return false;
      if (!b.inflict(o, ST.石化)) { const n = Math.floor(max(s) / 3); b.heal(s, n); shield(s, n); }
    })],
    '自身每次使用技能后若自身双防能力等级之和高于对手则令对手流血': [T.used((b, s, o) => { if (!(s.stages[1] + s.stages[3] > o.stages[1] + o.stages[3])) return false; if (b.inflict(o, ST.流血)) absorb(b, s, o, max(o) / 3); })],
  },
  4632: {
    '解除成功则获得最大体力最大体力的10%并全属性+1': { limit: 4, parts: [T.begin((b, s) => { if (!illness(s)) return false; s.status.fill(0); addMax(s, Math.floor(max(s) / 10)); for (const i of ALL) b.shift(s, i, 1); })] },
    '若自身体力高于对手则附加双方体力差30%的百分比伤害': [T.used((b, s, o) => {
      if (s.pet.hp > o.pet.hp) b.direct(o, (s.pet.hp - o.pet.hp) * .3, true); else if (s.pet.hp < o.pet.hp) plague(b, o, [ST.烧伤, ST.冻伤, ST.中毒], 1); else return false;
    })],
  },
  4633: {
    '使用技能后吸取携带的攻击技能威力之和的体力': [T.begin((b, s, o) => {
      const sum = moves(s).reduce((n, m) => n + (attack(P.moves[m.id]) ? P.moves[m.id].power : 0), 0);
      if (!illness(o)) now(s, k5, { prio: 1, used: (b, me, foe) => absorb(b, me, foe, sum) });
      if (!lowered(o)) { b.shift(o, 4, -3); now(s, k6, { cap: sum }); }
    })],
    '若自身处于能力下降状态则令对手寄生': [T.foeUsed((b, s, o, x) => {
      if (!x.hit) return false; const down = lowered(s) > 0, ill = illness(s) > 0, k = down && ill ? 2 : 1;
      if (down && !b.inflict(o, ST.寄生)) b.heal(s, 200 * k);
      if (ill && !b.inflict(o, ST.流血)) s.status = s.status.map(n => n > 1 ? Math.max(1, n - k) : n);
    })],
  },
  4635: {
    '每次登场时为自身附加2回合的寄生、流血': [T.enter((b, s, o) => {
      const turns = 2 + fallen(s).length + fallen(o).length; b.inflict(s, ST.寄生, turns); b.inflict(s, ST.流血, turns, true);
      for (const side of [s, o]) { let got = 0; for (const m of moves(side)) { const top = P.maxPp(side.pet, m.id); got += Math.max(0, top - m.pp); m.pp = Math.max(m.pp, top); } b.heal(side, got * 50); }
    })],
    '之后自身每处于1种异常状态，自身受到的攻击伤害': [T.enter((b, s) => { s.eff[k1] = { tune: (b, me) => { const n = Math.min(5, illness(me)); me.eff[k1].take = () => 1 - .2 * n; me.eff[k1].soak = 20 * n; } }; })],
    '自身每处于1种弱化类异常状态令所处的控制类异常状态回合数-1': [T.round((b, s, o) => {
      const n = weakened(s); if (n) for (const i of controlled(s)) s.status[i] = Math.max(1, s.status[i] - n);
      if (illness(s) < 4) return; clear(o); s.status.fill(0); next(b, s, k2, { freePp: true, noWard: true, noCap: true });
    })],
  },
  4642: {
    '自身选择属性技能时下回合攻击技能必定打出致命一击': [T.cast((b, s, o) => {
      const m = mem(s), n = m.casts = (m.cast === b.round - 1 ? m.casts : 0) + 1; m.cast = b.round;
      next(b, s, k3, { before: (b, me, foe, x) => { if (attack(x.m)) now(me, 'sureCrit', {}); }, used: (b, me, foe, x) => { if (attack(x.m)) b.inflict(foe, ST.失神); } });
      later(b, o, () => curse(o, 'noHeal', {}, 2)); if (n >= 2) next(b, s, 'noStatus', {}, 2); if (n >= 3) next(b, s, k4, { ward: 100 }, 2);
    })],
  },
  4646: {
    '自身技能结束时若该技能PP等于0': [
      T.used((b, s) => { if (!s.slot || s.slot.pp > 0) return false; const m = mem(s); m.floor = Math.min(600, (m.floor || 0) + 150); s.eff[k5] = { least: m.floor }; }),
      T.enter((b, s) => { if (mem(s).floor) s.eff[k5] = { least: mem(s).floor }; })],
  },
  4650: {
    '自身攻击技能50%先制+1': [T.begin((b, s, o) => {
      const p = s.pet.hp < o.pet.hp ? 100 : 50, m = chosen(s); if (!m) return false;
      if (attack(m)) { if (b.roll(p)) now(s, k6, { prio: 1, attackOnly: true }); } else now(s, k6, { freeOdds: p });
    })],
  },
  4651: {
    '自身每次受到异常状态时，消耗自身PP不为0的首位技能': [T.enter((b, s) => { s.eff.noStatus = { odds: () => { const m = moves(s).find(v => v.pp > 0); if (!m) return 0; m.pp = 0; return 100; } }; })],
    '自身每有1项技能PP为0随机1项+2': [T.begin((b, s, o) => {
      for (let n = moves(s).filter(m => m.pp <= 0).length; n > 0; n--) b.shift(s, b.between(0, 5), 2);
      if (!(s.stages.reduce((a, v) => a + v, 0) > o.stages.reduce((a, v) => a + v, 0))) return; dispel(b, o); clear(o); now(s, k1, { used: (b, me, foe) => absorb(b, me, foe, max(foe) / 3) });
    })],
  },
  4653: {
    '自身每次使用攻击技能后对手造成的攻击伤害': [T.attacked((b, s) => { const e = s.eff[k2] ??= { n: 0 }; const n = e.n = Math.min(3, e.n + 1); e.take = () => 1 - .2 * n; e.soak = 20 * n; })],
    '自身受到的攻击伤害低于300时恢复自身最大体力的1/3': [T.hurt((b, s, o, x) => {
      if (!(x.value < 300)) return false; b.heal(s, max(s) / 3); if (s.pet.hp < max(s)) return; for (const i of ALL) b.shift(s, i, 1); s.eff[k3] = { boost: 2, uses: 1, on: 'attack' };
    })],
  },
  4657: {
    '则消耗自身所有护盾、护罩并造成等量固定伤害': [T.attacked((b, s, o) => { if (!illness(o)) return false; const n = (s.eff.shield?.hp || 0) + (s.eff.cover?.hp || 0); if (!n) return false; delete s.eff.shield; delete s.eff.cover; b.direct(o, n); })],
  },
  4662: {
    '若当回合自身攻击打出了致命一击': [
      T.struck((b, s, o, x) => { if (!x.crit) return false; next(b, s, 'sureCrit', {}); later(b, s, () => now(s, k4, { begin: () => s.status.fill(0) })); }),
      T.begin((b, s, o) => { const seen = s.eff[k5] = { turns: 1, hurt: (b, me, foe, x) => { if (x.crit) seen.crit = true; }, round: () => { if (!seen.crit) later(b, o, () => { if (!b.inflict(o, ST.冻伤, 2)) b.inflict(o, ST.凝滞, 2); }); } }; })],
    '自身使用攻击技能时，若对手处于异常状态，则本次攻击不会造成攻击伤害': [T.attacking((b, s, o, x) => {
      const weak = P.typeRate(x.m.type, b.typeOf(o)) < 1 ? 2 : 1;
      if (illness(o)) { curse(o, k6, { floor: Infinity }); now(s, k1, { used: (b, me, foe) => b.lose(foe, x.m.power * 2 * weak) }); } else now(s, k1, { boost: 1 + .5 * weak });
    })],
  },
  4665: {
    '若对手上回合使用的技能无效，则为自身附加狂暴': [
      T.foeUsed((b, s, o, x) => { if (!x.hit) mem(s).fizzled = b.round; }),
      T.begin((b, s) => { if (mem(s).fizzled !== b.round) return false; b.inflict(s, ST.狂暴); })],
  },
  4667: {
    '自身每次登场时，己方存活精灵每比对手多1只': [T.enter((b, s, o) => { const n = s.pets.filter(p => p.hp > 0).length - o.pets.filter(p => p.hp > 0).length; if (n > 0) shield(s, 100 * n); })],
    '若自身拥有护盾则造成的攻击伤害提升50%': [T.attacking((b, s) => { const hp = s.eff.shield?.hp || 0; if (hp) now(s, k2, { boost: 1.5 + .1 * Math.floor(hp / 100) }); })],
  },
  4674: {
    '自身登场1回合内令对手攻击技能附加效果无效': [T.enter((b, s, o) => curse(o, k3, { plainAttack: true }))],
    '若自身为满体力则当回合自身技能先制+1': [T.begin((b, s) => {
      if (s.pet.hp >= max(s)) return now(s, k4, { prio: 1 });
      now(s, k4, { take: () => .5, hurt: (b, me, foe, x) => { me.eff[k5] = { flat: x.value, uses: 1, on: 'attack' }; } });
    })],
  },
  4682: {
    '若自身体力为奇数，造成的攻击伤害提升50%': [T.begin((b, s, o) => { if (s.pet.hp % 2) now(s, k6, { boost: 1.5 }); else curse(o, k6, { plainAttack: true }); })],
  },
  4683: {
    '自身免疫对手的水系攻击': [armour(WATER, (b, s) => { s.eff[k2] = { boost: 2, uses: 1, on: 'attack' }; }, (b, s, o) => dispel(b, o))],
    '若自身处于能力提升状态则当回合受到的攻击伤害减少50%': [T.begin((b, s) => { if (raised(s)) now(s, k3, { take: () => .5 }); else now(s, k3, { used: (b, me, foe) => b.inflict(foe, ST.冻伤) }); })],
  },
  4684: {
    '自身免疫对手的火系攻击': [armour(FIRE, (b, s) => { s.eff[k2] = { flat: 300, uses: 1, on: 'attack' }; }, (b, s, o) => clear(o))],
  },
  4686: {
    '自身免疫对手的草系攻击': [armour(GRASS, (b, s) => { s.eff[k2] = { uses: 1, on: 'attack', used: (b, me, foe, x) => { if (attack(x.m)) b.heal(me, max(me)); } }; }, (b, s) => { for (const i of controlled(s)) s.status[i] = 0; })],
    '若对手处于异常状态则每有1种异常状态当回合自身造成的攻击伤害提升50%': [T.begin((b, s, o) => { const n = illness(o); if (n) now(s, k3, { boost: 1 + .5 * n }); else now(s, k3, { used: (b, me, foe) => b.inflict(foe, ST.中毒) }); })],
  },
  4690: {
    '自身击败对手后，所有能力值提升10%': [T.kill((b, s) => { for (let i = 1; i < 6; i++) s.stats[i] = Math.floor(s.stats[i] * 1.1); })],
    '自身每有1种能力值高于对手': [T.begin((b, s, o) => {
      const over = [1, 2, 3, 4, 5].filter(i => s.stats[i] > o.stats[i]).length, under = [1, 2, 3, 4, 5].filter(i => s.stats[i] < o.stats[i]).length;
      now(s, k4, { boost: 1 + .2 * over, push: 20 * over, round: () => { if (under) b.heal(s, 100 * under); } });
    })],
  },
  4693: {
    '首次登场时，自身免疫下次对手攻击': [T.first((b, s) => { s.eff[k5] = { ward: 100, notType: FIRE, onWard: () => delete s.eff[k5] }; })],
    '对手每处于1种异常状态当回合自身受到的攻击伤害减少33%': [T.begin((b, s, o) => {
      const n = illness(o); if (n) now(s, k6, { take: () => Math.max(0, 1 - .33 * n) });
      for (let i = illness(s); i > 0; i--) if (!plague(b, o, [ST.中毒, ST.寄生, ST.感染], 1)) { const m = mem(s), add = Math.min(100, 1000 - (m.grown || 0)); if (add > 0) { m.grown = (m.grown || 0) + add; addMax(s, add); } }
    })],
  },
  4695: {
    '战斗开始时，自身提升400点最大体力': [
      T.enter((b, s) => addMax(s, 400 - 100 * (mem(s).burst || 0))),
      T.hurt((b, s, o, x) => { const m = mem(s); if (!(x.value > 300) || (m.burst || 0) >= 4) return false; m.burst = (m.burst || 0) + 1; b.direct(o, 300); b.direct(s, 300); s.stats[0] -= 100; s.pet.hp = Math.min(s.pet.hp, max(s)); })],
    '若自身最大体力高于对手则当回合自身受到的固定伤害': [T.begin((b, s, o) => {
      if (max(s) > max(o)) now(s, k1, { soak: 60 });
      else if (max(s) < max(o)) now(s, k1, { used: (b, me, foe, x) => { if (!attack(x.m)) return; const n = me.pet.hp; b.lose(me, n); b.direct(foe, n); } });
    })],
  },
  4696: { '若双方任意一方不处于烧伤状态，则自身恢复已损失体力的30%': [T.round((b, s, o) => { if (!(s.status[ST.烧伤] && o.status[ST.烧伤])) b.heal(s, lost(s) * .3); })] },
  4700: {
    '每次受到固定伤害、百分比伤害时自身恢复随机1个技能1点PP': [T.enter((b, s) => {
      const e = s.eff[k2] = { cut: 0, soaked: (b, me) => {
        for (const m of pick(b, moves(me).filter(v => v.pp < P.maxPp(me.pet, v.id)), 1)) m.pp++;
        if (e.cut >= 45) e.sureAim = true; else e.soak = e.cut += 15;
      } };
    })],
    '若当回合内自身受到的固定伤害、百分比伤害达到了3次': [T.begin((b, s) => {
      const e = s.eff[k3] = { turns: 1, n: 0, soaked: () => { e.n++; }, round: () => { if (e.n < 3) return; b.heal(s, 300); heirs(s, f => f.b.heal(f.self, 300)); } };
    })],
  },
  4702: {
    '对手/自身先出手时，令自身/对手凝滞': [
      T.before((b, s, o) => { if (s.first) b.inflict(o, ST.凝滞); }),
      T.incoming((b, s) => { if (s.first) return false; b.inflict(s, ST.凝滞); })],
    '自身造成的攻击伤害高于350时令对手冰封': [T.struck((b, s, o, x) => { if (!(x.value > 350)) return false; if (!b.inflict(o, ST.冰封)) absorb(b, s, o, max(s) * .3); })],
  },
  4704: {
    '自身每损失10%的体力造成的攻击伤害提升10%': [T.begin((b, s) => {
      const l = Math.floor(lost(s) * 10 / max(s)), r = Math.floor(s.pet.hp * 10 / max(s)); now(s, k4, { boost: 1 + .1 * l, take: () => 1 - .1 * l, used: (b, me, foe) => { if (r) b.direct(foe, 30 * r); } });
    })],
  },
  4707: {
    '每次登场之后首次攻击技能造成的伤害提升100%': (() => {
      const arm = s => { s.eff[k5] = { boost: 2, uses: 1, on: 'attack' }; s.eff[k6] = { used: (b, me, foe, x) => { if (attack(x.m)) return; delete me.eff[k6]; if (b.roll(70)) b.inflict(foe, ST.瘫痪); } }; };
      return [T.enter((b, s) => arm(s)), T.kill((b, s) => arm(s))];
    })(),
    '自身击败对手时重新触发自身的登场效果': [],
  },
  4709: {
    '若自身体力低于1/2则当回合技能使用时100%令对手麻痹': [T.begin((b, s) => {
      if (!(s.pet.hp * 2 < max(s))) return false;
      now(s, k1, { used: (b, me, o) => { if (b.inflict(o, ST.麻痹) || o.rules.noEqualize || me.pet.hp <= 0 || o.pet.hp <= 0) return; const a = me.pet.hp / max(me), c = o.pet.hp / max(o); me.pet.hp = Math.max(1, Math.floor(max(me) * c)); o.pet.hp = Math.max(1, Math.floor(max(o) * a)); } });
    })],
  },
  4711: {
    '对手使用技能时自身获得等同于对手所有技能威力值之和的护盾与护罩': [T.foeBefore((b, s, o) => { const n = moves(o).reduce((k, m) => k + P.moves[m.id].power, 0); if (n) { shield(s, n); cover(s, n); } })],
    '对手使用技能后，消耗自身所有护盾、护罩并附加消耗值1/2的百分比伤害': [T.foeUsed((b, s, o, x) => {
      if (!x.hit) return false; const a = s.eff.shield?.hp || 0, c = s.eff.cover?.hp || 0; delete s.eff.shield; delete s.eff.cover; if (a + c) b.direct(o, (a + c) / 2, true);
      const e = s.eff[k2] ??= { hit: 0, chip: 0 }; if (!a) { const n = e.hit = Math.min(30, e.hit + 10); e.take = () => 1 - n / 100; } if (!c) e.soak = e.chip = Math.min(30, e.chip + 10);
    })],
  },
  4713: {
    '每次登场时记录自身体力，自身受到致死攻击伤害时': [T.enter((b, s) => { const kept = s.pet.hp; s.eff.endure = { left: kept, saved: (b, me) => { me.pet.hp = kept; delete me.eff.endure; } }; })],
    '自身被击败后，己方下只精灵登场1回合内免疫对手攻击': [T.dead((b, s) => heirs(s, f => now(f.self, k3, { ward: 100, onWard: (b, me, foe) => b.inflict(foe, ST.瘫痪) })))],
  },
  4725: {
    '自身受到的攻击伤害高于400时80%令对手睡眠': [
      T.hurt((b, s, o, x) => {
        if (x.value > 400) { if (!(b.roll(80) && b.inflict(o, ST.睡眠))) b.heal(s, 400); return; }
        if (x.value < 400) later(b, o, () => { curse(o, k4, { mute: 100 }); s.eff[k5] = { turns: 1, foeUsed: (b, me, foe, y) => { if (!y.hit && !attack(y.m)) b.heal(me, lost(me) * .8); } }; });
      })],
    '若自身未满体力则当回合技能先制+1': [T.begin((b, s, o) => {
      const e = {}; if (s.pet.hp < max(s)) e.prio = 1; if (s.pet.hp < o.pet.hp) e.boost = 1 + Math.min(160, 40 * Math.floor((o.pet.hp - s.pet.hp) / 80)) / 100; now(s, k6, e);
    })],
  },
  4726: {
    '自身受到攻击伤害后减少对手双攻值较高的1项的10%': [T.hurt((b, s, o) => { const i = o.stats[1] >= o.stats[3] ? 1 : 3, n = Math.min(Math.floor(o.stats[i] / 10), Math.abs(o.stats[1] - o.stats[3])); o.stats[i] -= n; })],
  },
  4728: {
    '对手使用攻击技能时，为对手随机附加中毒、寄生、感染、睡眠中的1种异常状态': [T.incoming((b, s, o) => {
      const list = [ST.中毒, ST.寄生, ST.感染, ST.睡眠], i = list[b.between(0, 3)]; if (b.inflict(o, i)) (mem(s).given ??= new Set()).add(i);
    })],
    '若本场战斗自身已经通过上述方式附加过四种异常状态': [T.begin((b, s) => { if (mem(s).given?.size >= 4) now(s, k1, { boost: 2, take: () => .6 }); })],
  },
  4734: {
    '对手先出手时当回合自身受到的攻击伤害减少25%': [
      T.incoming((b, s) => { if (!s.first) now(s, k2, { take: () => .75 }); }),
      T.hurt((b, s, o, x) => { if (!s.first) return false; b.direct(o, x.value / 4); })],
    '若自身体力低于500点则每低1点自身恢复1点体力': [T.round((b, s, o) => {
      if (s.pet.hp < 500) { const n = 500 - s.pet.hp, before = s.pet.hp; b.heal(s, n); b.direct(o, s.pet.hp - before); }
      else if (s.pet.hp > 500) { const e = s.eff[k3] ??= { healUp: 0 }; e.healUp = Math.min(100, e.healUp + 20); }
    })],
  },
  4736: {
    '自身使用攻击技能后60%令对手麻痹': [
      T.attacked((b, s, o) => { const e = s.eff[k4] ??= {}; if (e.waiting) return false; if (b.roll(60) && b.inflict(o, ST.麻痹)) return; e.waiting = true; }),
      T.begin((b, s, o) => { const e = s.eff[k4]; if (!e?.waiting || !(b.roll(60) && b.inflict(o, ST.麻痹))) return false; e.waiting = false; s.eff[k5] = { uses: 1, on: 'attack', sure: true }; })],
  },
  4743: {
    '回合开始时，自身防御+2、特防+2': [T.begin((b, s) => { if (raised(s)) for (const i of ALL) b.shift(s, i, 1); else { b.shift(s, 1, 2); b.shift(s, 3, 2); } })],
    '自身每处于1种异常状态下回合受到的攻击伤害': [T.round((b, s) => {
      const n = illness(s); if (!n) return false; const stone = s.status[ST.石化] > 0, k = Math.max(0, 1 - .1 * n);
      next(b, s, k6, { take: () => k, soak: Math.min(100, 10 * n) }); if (stone) next(b, s, k1, { ward: 100, onWard: (b, me, foe, v) => b.direct(foe, v) });
    })],
    '自身击败对手时，3回合内自身能力提升状态无法被消除、吸取': [T.kill((b, s) => { s.eff.firm = { turns: 4 }; })],
  },
  4746: {
    '自身受到的攻击伤害减少50%，自身体力每减少10%': [T.enter((b, s) => { s.eff[k2] = { take: () => 1 - Math.max(0, 50 - 5 * Math.floor(lost(s) * 10 / max(s))) / 100 }; })],
  },
  4752: {
    '自身使用攻击技能时令对手冻伤，若对手处于冻伤则改为': [T.attacking((b, s, o) => { if (o.status[ST.冻伤]) o.status[ST.冻伤] += 2; else b.inflict(o, ST.冻伤); })],
  },
  5000: {
    '恢复自身最大体力的1/4和随机2个PP不为满的技能1点PP': [T.round((b, s) => { b.heal(s, max(s) / 4); for (const m of pick(b, moves(s).filter(v => v.pp < P.maxPp(s.pet, v.id)), 2)) m.pp++; })],
  },
};
