'use strict';
/** 手写段落：编号 4119 到 4449。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, previous, bench, inBag, timed, sex, mem, key, now, later, next, curse, absorb, heirs, clear, dispel, steal, slay, fillPp, drainPp, shield, raised, lowered, illness, pick } = K;
const k1 = key(), k2 = key(), k3 = key(), k4 = key(), k5 = key();
const byName = name => +Object.keys(P.pets).find(id => P.pets[id].name === name);
const lockPp = (b, s, k) => { for (const m of pick(b, moves(s).filter(v => v.pp > 0), k)) m.pp = 0; };
const mask = (b, s, o) => { if (P.typeRate(b.typeOf(o), b.typeOf(s)) < 2) return false; s.eff.type = { type: b.typeOf(o) }; return true; };
const allDown = s => s.stages.every(v => v < 0), allUp = s => s.stages.every(v => v > 0);
module.exports = {
  4119: { '则自身立刻启动保护色': [T.enter((b, s, o) => { mask(b, s, o); })] },
  4132: {
    '辛克斯善于蛊惑心智': [T.begin((b, s, o) => {
      const g = sex(o); if (g && b.roll(50) && b.inflict(o, g === 1 ? ST.失神 : ST.失明)) return;
      now(s, k1, { used: (b, me, foe) => absorb(b, me, foe, b.between(200, 350)) });
    })],
  },
  4135: {
    '自身死亡后50%重生1次': [T.dead((b, s) => {
      if (!mem(s).reborn && b.roll(50)) { mem(s).reborn = true; s.pet.hp = max(s); s.gain += max(s); next(b, s, k1, { take: () => .5 }, 3); return; }
      for (const p of bench(s)) p.hp = Math.min(P.statsOf(p)[0], p.hp + 300);
    })],
  },
  4151: {
    '则当回合自身50%闪避对手攻击': [T.begin((b, s) => { if (raised(s)) now(s, k1, { dodge: 50 + (s.pet.hp >= max(s) ? inBag(s, 4160) ? 30 : 20 : 0) }); })],
    '若对手体力高于最大体力的1/2则下回合自身造成的攻击伤害提升50%': [T.round((b, s, o) => { if (o.pet.hp * 2 > max(o)) next(b, s, k2, { boost: 1.5 + (illness(o) ? inBag(s, 4160) ? .3 : .2 : 0) }); })],
  },
  4160: {
    '当回合对手使用的技能类型和自身相同则令对手该技能PP归零': [T.round((b, s, o) => {
      const a = moveOf(s.slot), c = moveOf(o.slot); if (!a || !c) return false;
      if (attack(a) === attack(c)) o.slot.pp = 0; else b.direct(o, inBag(s, 4151) ? 350 : 250);
    })],
    '自身受到攻击伤害则50%令对手混乱': [T.hurt((b, s, o) => { if (!(b.roll(inBag(s, 4151) ? 70 : 50) && b.inflict(o, ST.混乱))) shield(s, 250); })],
  },
  4167: { '则查梅洛立刻启动保护色': [T.enter((b, s, o) => { if (mask(b, s, o)) s.eff[k3] = { begin: (b, me, foe) => { for (const i of pick(b, ALL, 3)) b.shift(foe, i, -1); } }; })] },
  4197: {
    '当回合自身每损失1点PP技能值': [T.begin((b, s) => { const total = () => moves(s).reduce((n, m) => n + m.pp, 0), before = total(); now(s, k1, { round: () => { const n = before - total(); if (n > 0) b.heal(s, 200 * n); } }); })],
    '自身体力每高于200点则令对手随机减少1点技能PP': [T.begin((b, s, o) => {
      for (let i = Math.floor(s.pet.hp / 200); i > 0; i--) for (const m of pick(b, moves(o).filter(v => v.pp > 0), 1)) m.pp--;
      if (s.pet.hp * 2 < max(s)) now(s, k2, { take: () => .5, ppTimes: 2 });
    })],
  },
  4212: {
    '自身受到的攻击伤害高于200则随机减少对手1-3点当回合使用的技能PP': [T.hurt((b, s, o, x) => { if (x.value > 200 && o.slot) o.slot.pp = Math.max(0, o.slot.pp - b.between(1, 3)); })],
    '自身死亡后恢复己方所有不在场精灵300点体力': [T.dead((b, s) => {
      const others = bench(s); if (others.every(p => p.hp >= P.statsOf(p)[0])) heirs(s, f => now(f.self, k3, { boost: 2 }, 2));
      else for (const p of others) p.hp = Math.min(P.statsOf(p)[0], p.hp + 300);
    })],
  },
  4227: {
    '52%打出致命一击、40%额外附加300点固定伤害、8%秒杀对手': [
      T.attacking((b, s) => { const r = b.random() * 100, e = { turns: 1, roll: r < 52 ? 'crit' : r < 92 ? 'flat' : 'slay' }; s.eff[k4] = e; if (e.roll === 'crit') now(s, 'sureCrit', {}); if (e.roll === 'flat') e.flat = 300; }),
      T.attacked((b, s, o) => {
        const r = s.eff[k4]?.roll; if (r === 'crit') { b.shift(s, 0, 1); b.shift(s, 5, 1); } else if (r === 'flat') next(b, s, k5, { boost: 1.5 });
        else if (r === 'slay') { slay(b, o); o.later.push(f => f.b.inflict(f.foe, ST.疲惫)); }
      })],
  },
  4243: {
    '自身每次登场时获得1个400点的护盾': [
      T.enter((b, s) => { const state = s.eff[k1] = { value: 400 }; shield(s, state.value); }),
      T.begin((b, s) => { const n = b.round - s.arrived, e = s.eff[k1]; if (e && n > 0 && n % 2 === 0) shield(s, e.value); }),
      T.broken((b, s) => { const e = s.eff[k1]; if (e) e.value = Math.min(800, e.value + 100); })],
  },
  4246: {
    '自身成为先出手时当回合结束附加对手最大体力1/3的百分比伤害': [
      T.used((b, s) => { if (s.first) now(s, k2, { take: () => .5 }); }),
      T.round((b, s, o) => { if (s.first && s.slot) b.direct(o, max(o) / 3, true); })],
  },
  4250: {
    '自身使用攻击技能PP不低于4则额外先制+1': [
      T.begin((b, s) => { const m = moves(s).find(v => v.id === s.wants); if (m && m.pp >= 4 && attack(chosen(s))) now(s, k1, { prio: 1 }); }),
      T.struck((b, s, o, x) => { if (x.value > 300) b.inflict(o, ST.疲惫); })],
  },
  4251: {
    '当回合受到的攻击伤害高于200则令对手该攻击技能PP-2': [T.hurt((b, s, o, x) => { if (!(x.value > 200 && o.slot)) return false; o.slot.pp = Math.max(0, o.slot.pp - 2); if (o.slot.pp <= 2) b.inflict(o, ST.睡眠); })],
  },
  4257: {
    '自身登场后对手攻击技能命中率减少20%': [
      T.enter((b, s) => { s.eff[k1] = { dodge: 20 }; }),
      T.hurt((b, s) => { const e = s.eff[k2] ??= { dodge: 0 }; e.dodge = Math.min(60, e.dodge + 10); })],
  },
  4261: {
    '若自身处于能力提升状态则使用技能后50%令对手冰封': [T.begin((b, s) => { const i = raised(s) ? ST.冰封 : ST.焚烬, p = inBag(s, byName('墨秋')) ? 75 : 50; now(s, k3, { used: (b, me, o) => { if (b.roll(p)) b.inflict(o, i); } }); })],
  },
  4264: {
    '当回合自身受到攻击伤害则令对手下回合使用的攻击技能所附加的效果无效': [T.round((b, s, o) => {
      if (s.taken) return void later(b, o, () => curse(o, k1, { plainAttack: true }));
      if (!(b.roll(50) && b.inflict(o, ST.诅咒))) next(b, s, k2, { take: () => .7 });
    })],
  },
  4270: {
    '对手连续使用相同类型的技能后降低对手所有技能1点PP': [T.round((b, s, o) => {
      const same = side => { const a = moveOf(side.slot), p = previous(side); return !!a && !!p && attack(a) === attack(p); };
      if (same(o)) drainPp(o, 1); if (same(s)) { absorb(b, s, o, max(o) / 3); fillPp(s, 1); }
    })],
    '自身每次使用技能后30%令对手害怕': [T.used((b, s, o) => { if (b.roll(30 + 10 * moves(s).filter(m => m.pp >= 5).length)) b.inflict(o, ST.害怕); })],
  },
  4285: { '若自身满体力则自身攻击命中50%打出致命一击': [T.attacking((b, s, o) => { if (s.pet.hp < max(s)) return false; if (b.roll(50)) now(s, 'sureCrit', {}); else b.inflict(o, ST.冰封); })] },
  4290: {
    '当回合若自身先出手则技能命中后附加对手最大体力1/3的百分比伤害': [
      T.before((b, s) => { const m = mem(s), n = s.first ? (m.led === b.round - 1 ? m.leads : 0) + 1 : 0; if (s.first) { m.led = b.round; m.leads = n; } if (n >= 2 && attack(chosen(s))) now(s, 'sureCrit', {}); }),
      T.used((b, s, o) => { if (!s.first) return false; b.direct(o, max(o) / 3, true); if (mem(s).leads >= 3) b.inflict(o, ST.疲惫); })],
  },
  4299: {
    '自身伤害抗性减免额外提升15%': [T.begin((b, s) => {
      const m = s.eff.ward15 ??= { base: s.resist }, add = s.pet.hp * 2 < max(s) ? 30 : 15, r = m.base;
      s.resist = { ...r, crit: r.crit + add, flat: r.flat + add, percent: r.percent + add };
    })],
    '高于自身最大体力的1/2则额外消除对手回合类效果': [T.round((b, s, o) => {
      const t = s.taken, top = max(s); if (!(t > top / 3)) return false; b.heal(s, top / 2); if (t > top / 2) clear(o);
      if (t > top && !(b.roll(50) && b.inflict(o, ST.瘫痪))) b.inflict(o, ST.石化);
    })],
  },
  4301: {
    '若对手当回合未受到攻击伤害则50%令对手睡眠': [T.round((b, s, o) => {
      if (o.taken) return false; const m = mem(s), p = m.doze === b.round - 1 ? 100 : 50; if (!(b.roll(p) && b.inflict(o, ST.睡眠))) m.doze = b.round;
    })],
  },
  4302: {
    '自身造成的攻击伤害低于300则50%令对手麻痹': [T.struck((b, s, o, x) => {
      if (!(x.value < 300)) return false; if (b.roll(50) && b.inflict(o, ST.麻痹)) return; next(b, s, 'breach', {}); next(b, s, 'sureCrit', {});
    })],
  },
  4310: {
    '自身使用攻击技能时若未满体力': [T.attacked((b, s, o, x) => {
      if (s.pet.hp >= max(s)) return false; const low = s.pet.hp * 2 < max(s); b.heal(s, x.value / 2); if (low) b.direct(o, x.value / 2);
    })],
  },
  4311: {
    '若自身满体力则令对手任意3项技能PP-1': [T.begin((b, s, o) => {
      if (s.pet.hp >= max(s)) { for (const m of pick(b, moves(o).filter(v => v.pp > 0), 3)) m.pp--; return now(s, k1, { boost: 1.5 }); }
      const n = s.pet.hp * 2 < max(s) ? 300 : 200; shield(s, n); s.eff.cover = { ...s.eff.cover, hp: Math.max(n, s.eff.cover?.hp || 0) };
    })],
  },
  4312: {
    '自身每回合50%闪避对手攻击技能': [T.begin((b, s, o) => now(s, k2, { dodge: s.pet.hp < o.pet.hp ? 75 : 50 }))],
    '若自身当前体力与当回合开始时体力差高于200': [T.round((b, s, o) => { if (!(Math.abs(s.pet.hp - s.dawn) > 200)) return false; if (!(b.roll(50) && b.inflict(o, ST.害怕))) b.direct(o, max(o) / 3); })],
  },
  4323: { '若自身体力低于最大体力的1/2则恢复自身300点体力': [T.round((b, s, o) => { if (!(s.pet.hp * 2 < max(s))) return false; const n = s.pet.hp * 3 < max(s) ? 600 : 300; b.heal(s, n); b.direct(o, n); })] },
  4324: {
    '当回合自身受到攻击且战斗阶段结束时自身体力低于最大体力的1/2': [T.round((b, s, o) => {
      if (s.taken && s.pet.hp * 2 < max(s)) next(b, s, k3, { prio: 1 });
      else if (!s.taken && s.pet.hp * 2 > max(s)) later(b, o, () => curse(o, k4, { mute: 100 }));
    })],
  },
  4325: { '自身攻击技能造成伤害的50%恢复自身体力': [T.struck((b, s, o, x) => { const behind = s.pet.hp < o.pet.hp; b.heal(s, x.value * (behind ? .75 : .5)); if (behind) b.direct(o, x.value * .75); })] },
  4332: { '则当回合自身70%闪避对手攻击技能': [T.begin((b, s) => { if (illness(s)) now(s, k1, { dodge: 70, take: () => .5 }); })] },
  4337: { '若自身体力高于对手则自身造成的攻击伤害提升50%': [T.begin((b, s, o) => { if (s.pet.hp > o.pet.hp) now(s, k2, { boost: 1.5 }); else if (s.pet.hp < o.pet.hp) now(s, k2, { used: (b, me, foe) => b.inflict(foe, ST.失明) }); })] },
  4345: {
    '当回合对手使用攻击技能则战斗阶段结束时': [T.round((b, s, o) => { if (!attack(moveOf(o.slot))) return false; const n = Math.floor(max(s) / 3); shield(s, n); b.heal(s, n); next(b, s, k3, { prio: 2, statusOnly: true }); })],
    '当回合对手未使用攻击技能则战斗阶段结束时': [T.round((b, s, o) => { if (attack(moveOf(o.slot))) return false; shield(s, Math.floor(max(o) / 3)); b.shift(s, 1, 1); b.shift(s, 3, 1); later(b, o, () => curse(o, k4, { mute: 100 })); })],
    '自身每次主动切换下场时': [T.leave((b, s) => { if (!((s.eff.shield?.hp || 0) > 600)) return false; const up = s.stages.map(v => Math.max(0, v)); heirs(s, f => up.forEach((n, i) => { if (n) f.b.shift(f.self, i, n); })); })],
  },
  4350: {
    '回合开始时自身每项能力值都50%+1': [T.begin((b, s) => {
      let n = 0; for (const i of ALL) if (b.roll(50)) { const before = s.stages[i]; b.shift(s, i, 1); if (s.stages[i] > before) n++; }
      if (n > 3) shield(s, 60 * n); else now(s, k5, { used: (b, me, o) => absorb(b, me, o, 300) });
    })],
  },
  4359: {
    '自身每次使用攻击技能则获得等同于对手上1次使用的攻击技能威力的提升': [
      T.begin((b, s, o) => { const a = previous(o), m = mem(s); if (attack(a)) m.copied = a.power; if (attack(chosen(s)) && m.copied) now(s, k1, { addPower: m.copied }); }),
      T.cast((b, s, o) => later(b, o, () => curse(o, k2, { mute: 100 })))],
    '若对手每有1项技能PP不高于2则令自身技能额外先制+1': [
      T.begin((b, s, o) => { const n = moves(o).filter(m => m.pp <= 2).length; if (n) now(s, k3, { prio: n }); }),
      T.round((b, s, o) => { if (s.pet.hp < o.pet.hp) drainPp(o, 1); })],
  },
  4365: {
    '若自身当前体力与对手最大体力之差高于200': [T.begin((b, s, o) => {
      const gap = Math.abs(s.pet.hp - max(o)); if (gap > 200) now(s, k4, { prio: 1 }); if (gap < 400) now(s, k5, { take: () => .5 });
    })],
  },
  4366: {
    '自身使用攻击技能时若自身存在护盾': [T.attacked((b, s, o) => { const n = s.eff.shield?.hp || 0; if (n) b.direct(o, n, true); else { b.heal(s, max(s) / 3); b.direct(o, max(s) / 3, true); } })],
  },
  4368: { '对手使用攻击技能时若处于能力下降状态则50%进入害怕': [T.incoming((b, s, o) => { if (!lowered(o)) return false; if (!(b.roll(50) && b.inflict(o, ST.害怕))) now(s, k1, { take: () => .5 }); })] },
  4371: { '对手攻击技能命中前令自身吸取对手能力提升状态': [T.incoming((b, s, o) => { if (raised(o)) steal({ b, self: s, foe: o }); else b.inflict(o, ST.害怕); })] },
  4384: {
    '自身死亡时若当回合自身未出手则100%重生1次': [T.dead((b, s, o) => {
      if (s.moved !== b.round && !mem(s).reborn) { mem(s).reborn = true; s.pet.hp = max(s); s.gain += max(s); if (o.slot) o.slot.pp = 0; later(b, o, () => curse(o, k2, { boost: .5 }, 2)); return; }
      lockPp(b, o, 2); heirs(s, f => { for (const i of ALL) f.b.shift(f.self, i, 1); });
    })],
  },
  4385: {
    '若自身处于异常状态则当回合自身受到的攻击伤害减少300点': [T.begin((b, s) => { if (illness(s)) now(s, k3, { minus: 300, round: () => { if (s.taken) return; s.status.fill(0); next(b, s, k4, { prio: 1 }); } }); })],
  },
  4387: {
    '若自身任意1项技能PP等于0则恢复自身所有技能PP1点': [T.round((b, s, o) => {
      const n = moves(s).filter(m => m.pp <= 0).length; if (!n) return false; fillPp(s, 1); b.heal(s, max(s) / 3); b.direct(o, max(s) / 3, true); if (n >= 3) { clear(o); b.inflict(o, ST.沉默); }
    })],
  },
  4390: {
    '则当回合免疫对手的先手攻击伤害': [T.begin((b, s) => { if (s.pet.hp * 2 < max(s)) now(s, k5, { take: m => m.priority > 0 ? 0 : 1, round: () => { if (s.taken) next(b, s, k1, { push: 30 }); } }); })],
    '附加自身上回合受到攻击伤害数值50%的百分比伤害': [T.attacked((b, s, o) => { const t = s.last?.taken || 0; if (t) b.direct(o, t / 2, true); else absorb(b, s, o, 300); })],
  },
  4392: {
    '自身每次登场后首次使用攻击技能则100%令对手诅咒': [
      T.attacked((b, s, o) => {
        const e = s.eff[k2] ??= { n: 0 };
        if (!e.n++) { if (!b.inflict(o, ST.诅咒)) curse(o, k3, { mute: 100, uses: 1 }, 0); } else if (!b.inflict(o, ST.束缚)) b.direct(o, max(o) / 3, true);
      }),
      T.round((b, s, o) => { if (!attack(moveOf(o.slot))) return false; delete s.eff[k2]; next(b, s, k4, { prio: 1 }); })],
  },
  4401: {
    '攻击技能命中前每损失10%体力则伤害提升效果提升10%': [T.attacking((b, s) => now(s, k5, { boost: 1.5 + .1 * Math.floor(lost(s) * 10 / max(s)) }))],
    '若自身不处于能力提升状态，则当回合攻击技能必定打出致命一击': [T.begin((b, s) => { if (!raised(s) && attack(chosen(s))) { now(s, 'sureCrit', {}); now(s, k1, { sureAim: true, attackOnly: true }); } })],
    '若自身处于能力下降状态，则消除对手能力提升状态并附加自身能力下降状态': [T.round((b, s, o) => {
      if (!lowered(s)) return false; dispel(b, o); const before = o.stages.join(); s.stages.forEach((v, i) => { if (v < 0) b.shift(o, i, v); });
      if (o.stages.join() !== before) return; s.stages = s.stages.map(v => v < 0 ? Math.min(6, -2 * v) : v); s.eff.cover = { ...s.eff.cover, hp: Math.max(300, s.eff.cover?.hp || 0) };
    })],
  },
  4403: { '附加自身已损失体力50%的百分比伤害': [T.round((b, s, o) => { b.direct(o, lost(s) / 2, true); if (s.pet.hp > o.pet.hp) b.heal(s, max(s) / 3); })] },
  4405: { '若对手处于回合类效果则当回合双方造成的攻击伤害提升150%': [T.begin((b, s, o) => { const n = timed(o) ? 2.5 : .25; now(s, k2, { boost: n }); curse(o, k3, { boost: n }); })] },
  4407: {
    '降低对手所有技能1点PP并恢复自身所有技能1点PP': [T.round((b, s, o) => { drainPp(o, 1); fillPp(s, 1); if (moves(o).every(m => m.pp <= 0)) next(b, s, k4, { used: (b, me, foe) => slay(b, foe) }); })],
  },
  4408: {
    '战斗阶段结束时与对手互换当前双方的体力': [T.round((b, s, o) => {
      if (o.rules.noEqualize || s.pet.hp <= 0 || o.pet.hp <= 0) return false; const mine = s.pet.hp; s.pet.hp = Math.min(max(s), o.pet.hp); o.pet.hp = Math.min(max(o), mine);
      if (s.pet.hp > o.pet.hp) { b.inflict(o, ST.沉默); s.status.fill(0); } else if (s.pet.hp < o.pet.hp) { next(b, s, k1, { prio: 1, attackOnly: true }); next(b, s, k2, { take: () => .5 }); }
    })],
  },
  4414: {
    '自身使用技能若未命中则造成伤害前100%令对手束缚3回合': [T.dud((b, s, o) => b.inflict(o, ST.束缚, 3))],
    '且当回合自身攻击技能命中，则造成伤害前附加对手最大体力1/4的百分比伤害': [
      T.begin((b, s) => { if (!raised(s)) now(s, k3, { before: (b, me, o, x) => { if (attack(x.m)) b.direct(o, max(o) / (me.first ? 2 : 4), true); } }); })],
    '则当回合自身攻击技能造成的伤害提升50%': [T.begin((b, s) => { if (raised(s)) now(s, k4, { before: (b, me) => now(me, k5, { boost: me.first ? 2 : 1.5 }) }); })],
    '若自身能力等级与回合开始时不同': [T.begin((b, s) => { const before = s.stages.join(); now(s, k1, { round: () => { if (s.stages.join() === before) return; b.heal(s, max(s) / 3); fillPp(s, 1); next(b, s, 'sureCrit', {}); next(b, s, k2, { prio: 1, sureAim: true, attackOnly: true }); } }); })],
  },
  4417: {
    '每次登场时100%令双方流血2回合': [T.enter((b, s, o) => { const a = b.inflict(o, ST.流血, 2), c = b.inflict(s, ST.流血, 2); if (!(a && c)) curse(o, k3, { noPrio: true }, 2); })],
    '若自身处于流血状态，则当回合自身攻击技能命中前每损失1%体力': [
      T.begin((b, s) => { if (s.status[ST.流血]) { mem(s).bled = b.round; now(s, k4, { before: (b, me, o, x) => { if (attack(x.m)) now(me, k5, { boost: 1 + 2 * Math.floor(lost(me) * 100 / max(me)) / 100 }); } }); } })],
    '自身被击败时，若上回合开始自身处于流血状态': [T.dead((b, s, o) => { if (!(mem(s).bled >= b.round - 1)) return false; curse(o, k1, { take: () => 2, uses: 1, on: 'hit' }, 0); })],
  },
  4422: {
    '每次登场1回合内开始时若对手不处于能力提升状态且当回合使用攻击技能': [T.attacked((b, s, o) => {
      if (b.round !== s.arrived + 1 || raised(o)) return false; const done = clear(o) > 0;
      now(s, k2, { round: () => shield(s, Math.floor(max(s) / 3)) }); if (done) b.inflict(o, ST.疲惫);
    })],
    '战斗阶段结束时自身每有1项技能PP不为满': [T.round((b, s, o) => {
      const list = moves(s), short = list.filter(m => m.pp < P.maxPp(s.pet, m.id)).length; if (!short) return false; now(s, k3, { soak: 20 * short }, 2); if (short < list.length) return;
      fillPp(s, 1); dispel(b, o); b.heal(s, max(s) / 3); for (const i of K.WEAK) s.status[i] = 0; now(s, 'noStatus', { only: K.WEAK }, 2);
    })],
  },
  4426: {
    '若自身不处于异常状态，则100%令对手烧伤': [T.round((b, s, o) => { if (illness(s)) return false; b.inflict(o, ST.烧伤); b.inflict(s, ST.冻伤); })],
    '若自身处于异常状态且数量不高于2': [T.round((b, s) => { const n = illness(s); if (n && n <= 2) b.heal(s, lost(s) / 2); })],
  },
  4427: { '则当回合自身使用技能后40%令对手害怕': [T.begin((b, s, o) => { if (!illness(o)) now(s, k4, { used: (b, me, foe, x) => { if (b.roll(attack(x.m) ? 80 : 40)) b.inflict(foe, ST.害怕); } }); })] },
  4430: {
    '自身使用攻击技能额外提升等同于双方最大体力差值的威力最高200点': [T.begin((b, s, o) => { if (s.pet.hp < o.pet.hp) now(s, k5, { addPower: Math.min(200, Math.abs(max(s) - max(o))) }); })],
    '自身使用攻击技能则造成伤害的50%恢复自身体力': [T.attacked((b, s, o, x) => { b.heal(s, x.value / 2); if (o.pet.hp > 0) b.shift(s, 2, 2); else o.later.push(f => { f.foe.eff[k1] = { mute: 100, uses: 1, bad: true }; }); })],
  },
  4432: {
    '每次登场首次被属性技能命中后': [T.foeUsed((b, s, o, x) => {
      if (!x.hit || attack(x.m) || s.eff[k2]) return false; s.eff[k2] = {};
      if (b.direct(o, 180) > 0) return; curse(o, k3, { noAttack: 100, maxPower: 90 }, 0); s.eff[k4] = { foeUsed: (b, me, foe, y) => { if (attack(y.m) && y.m.power < 90) { delete foe.eff[k3]; delete me.eff[k4]; } } };
    })],
  },
  4435: {
    '自身使用攻击技能若连续次数不低于2次': [
      T.before((b, s, o, x) => {
        const m = mem(s); if (!attack(x.m)) { m.chain = 0; return false; } const n = m.chain = (m.swung === b.round - 1 ? m.chain : 0) + 1; m.swung = b.round;
        if (n >= 2) now(s, k5, { boost: 1.5, noWard: n >= 3 }); if (n >= 4) b.direct(o, (o.stats[2] + o.stats[4]) * .4, true);
      }),
      T.attacked((b, s, o) => { if (mem(s).chain >= Math.max(...moves(s).map(m => P.moves[m.id].pp))) slay(b, o); })],
  },
  4436: {
    '自身速度值等于攻击值和特攻值中较高的1项': [
      T.enter((b, s) => { s.stats[5] = Math.max(s.stats[1], s.stats[3]); }),
      T.used((b, s, o) => { if (s.stats[1] > s.stats[3]) b.inflict(o, ST.束缚); else if (s.stats[3] > s.stats[1]) b.inflict(o, ST.烧伤); })],
  },
  4438: {
    '自身会召唤天雷自身助战': [
      T.hurt((b, s, o, x) => { if (x.value < ((mem(s).thunder || 1) >= 3 ? 400 : 300)) b.inflict(o, ST.麻痹); }),
      T.round((b, s) => { if (s.taken > 300 || s.did > 300) mem(s).thunder = Math.min(3, (mem(s).thunder || 1) + 1); })],
    '1级天雷自身': [], '2级天雷自身': [], '3级天雷自身': [],
  },
  4442: {
    '令自身防御值和特防值中较低的1项每回合开始时提升2级': [T.begin((b, s) => { if (s.stats[2] === s.stats[4]) now(s, k1, { boost: 1.4 }); else b.shift(s, s.stats[2] < s.stats[4] ? 1 : 3, 2); })],
  },
  4448: { '若对手已处于冻伤状态则额外令对手全属性-1': [T.round((b, s, o) => { if (o.status[ST.冻伤]) for (const i of ALL) b.shift(o, i, -1); else b.inflict(o, ST.冻伤); })] },
  4449: {
    '每次登场首战斗阶段结束时100%令对手沉默': [T.round((b, s, o) => {
      if (b.round !== s.arrived + 1) return false; if (b.inflict(o, ST.沉默)) return;
      curse(o, k2, { noAttack: 100, maxPower: 101 }, 0); s.eff[k3] = { since: b.round, foeUsed: (b, me, foe, x) => { if (attack(x.m) && x.m.power <= 100) { delete foe.eff[k2]; delete me.eff[k3]; } } };
    })],
  },
};
