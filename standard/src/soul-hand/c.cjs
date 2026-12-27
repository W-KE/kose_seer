'use strict';
/** 手写段落：编号 4450 到 4599。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, previous, bench, fallen, timed, sex, mem, key, now, later, next, curse, absorb, addMax, heirs, clear, dispel, steal, plague, fillPp, drainPp, shield, raised, lowered, illness, pick, SIX } = K;
const k1 = key(), k2 = key(), k3 = key(), k4 = key(), k5 = key(), k6 = key();
const pool = s => moves(s).reduce((n, m) => n + m.pp, 0), zeroOne = (b, s) => { for (const m of pick(b, moves(s).filter(v => v.pp > 0), 1)) m.pp = 0; };
const cover = (s, n) => { s.eff.cover = { ...s.eff.cover, hp: Math.max(n, s.eff.cover?.hp || 0) }; };
const bound = (n, top) => Math.min(top, n);
/** 4489 的两个印记：回能在自己身上，失能挂给对手。 */
function marks(b, s, o) {
  const mine = P.typeRate(b.typeOf(s), b.typeOf(o)) > 1, weak = P.typeRate(b.typeOf(o), b.typeOf(s)) < 1;
  if (mine) s.eff.charge = { turns: 3, used: (b, me) => fillPp(me, 1), gone: (b, me) => next(b, me, k1, { boost: 2 }) };
  if (weak) o.eff.drain = { turns: 3, bad: true, used: (b, foe) => drainPp(foe, 1), gone: () => next(b, s, k2, { push: 100 }) };
}
module.exports = {
  4454: {
    '自身使用攻击技能后40%使造成伤害提升100%': [
      T.attacking((b, s) => { const hit = b.roll(40); s.eff[k1] = { turns: 1, hit }; if (hit) now(s, k2, { boost: 2 }); }),
      T.attacked((b, s, o) => { if (s.eff[k1]?.hit !== false) return false; absorb(b, s, o, b.between(200, 400)); })],
  },
  4455: {
    '回合开始时若对手处于全属性下降状态则100%令对手焚烬': [T.begin((b, s, o) => { if (!(o.stages.every(v => v < 0) && b.inflict(o, ST.焚烬))) curse(o, k3, { mute: 100 }); })],
    '为自身附加300点护罩': [T.round((b, s, o) => { const had = (s.eff.cover?.hp || 0) > 0; cover(s, 300); if (had) { b.shift(o, 1, -2); b.shift(o, 3, -2); } })],
  },
  4461: {
    '每次登场时解除自身异常状态': [T.enter((b, s) => { if (!illness(s)) return false; s.status.fill(0); now(s, 'noStatus', {}, 2); now(s, k4, { dodge: 100, take: () => 0 }, 2); })],
  },
  4469: {
    '若对手未处于能力下降状态则令对手全属性-1': [T.begin((b, s, o) => {
      const before = o.stages.join(); if (!lowered(o)) for (const i of ALL) b.shift(o, i, -1);
      if (o.stages.join() === before) now(s, k5, { round: () => b.inflict(o, ST.感染) });
    })],
    '若对手处于能力下降状态则当次攻击必定打出致命一击': [T.attacking((b, s, o) => { if (lowered(o)) now(s, 'sureCrit', {}); else if (raised(o) && !o.eff.firm) o.stages = o.stages.map(v => -Math.abs(v)); })],
  },
  4472: {
    '自身受到攻击伤害后恢复自身最大体力的1/3': [T.hurt((b, s, o) => { b.heal(s, max(s) / 3); if (s.pet.hp < o.pet.hp) next(b, s, k6, { dodge: 100 }); })],
  },
  4476: {
    '先出手时自身攻击技能必定命中': [
      T.begin((b, s) => now(s, k1, { sureAim: true, attackOnly: true, aimFirst: true })),
      T.before((b, s, o, x) => { if (s.first || attack(x.m)) return false; b.heal(s, 300); })],
  },
  4477: {
    '回合开始时解除自身所处的麻痹状态': [T.begin((b, s, o) => {
      if (!s.status[ST.麻痹]) return false; s.status[ST.麻痹] = 0; now(s, 'sureCrit', {}); now(s, k2, { round: () => { if (s.did <= 0) b.inflict(o, ST.麻痹); } });
    })],
  },
  4479: {
    '回合开始时随机令对手2项能力值-1': [T.begin((b, s, o) => { for (const i of pick(b, ALL, 2)) b.shift(o, i, -1); if (o.stages.every(v => v < 0)) { clear(o); b.inflict(o, ST.冻伤); } })],
    '若对手处于冻伤状态80%令对手冰封': [T.attacking((b, s, o) => { if (!o.status[ST.冻伤]) return now(s, k3, { boost: 1.5 }); if (b.roll(80)) { o.status[ST.冻伤] = 0; b.inflict(o, ST.冰封); } })],
  },
  4481: {
    '雄性精灵对自身造成的攻击伤害': [T.enter((b, s, o) => { if (sex(o) === 1) s.eff[k4] = { take: () => .85, soak: 15 }; })],
    '造成的攻击伤害提升0%~50%': [
      T.begin((b, s) => { const a = chosen(s), p = previous(s), m = mem(s); m.changed = !!a && !!p && attack(a) !== attack(p); if (m.changed) now(s, k5, { boost: 1.5, prio: 1 }); else now(s, k5, { boostFrom: [0, 50] }); }),
      T.used((b, s, o) => b.direct(o, mem(s).changed ? 300 : b.between(0, 300)))],
  },
  4483: {
    '自身技能命中前100%令对手冻伤': [T.before((b, s, o, x) => { if (b.inflict(o, ST.冻伤) || !attack(x.m)) return; if (!b.inflict(o, ST.害怕)) now(s, k6, { boost: 1.8 }); })],
    '若自身处于冻伤状态则恢复己方所有存活精灵80点体力': [T.round((b, s) => {
      if (!s.status[ST.冻伤]) return false; const alive = s.pets.filter(p => p.hp > 0);
      if (alive.every(p => p.hp >= P.statsOf(p)[0])) b.inflict(s, ST.冰封); else for (const p of alive) if (p === s.pet) b.heal(s, 80); else p.hp = Math.min(P.statsOf(p)[0], p.hp + 80);
    })],
  },
  4489: {
    '每次登场时若自身属性克制对手则为自身附加持续3回合的回能': [T.enter(marks)],
    '回能Ⅰ：持有精灵使用技能后恢复所有技能1点PP值': [], '失能Ⅰ：持有精灵使用技能后降低所有技能1点PP值': [],
    '回合开始时若自身持有回能Ⅰ': [T.begin((b, s) => { if (s.eff.charge) now(s, 'noStatus', { only: [ST.麻痹, ST.害怕, ST.疲惫], round: () => b.heal(s, 300) }); })],
    '回合开始时若对手持有失能Ⅰ': [T.begin((b, s, o) => { if (o.eff.drain) now(s, 'noStatus', { only: [ST.冰封, ST.焚烬, ST.感染], round: () => b.direct(o, 300) }); })],
  },
  4493: {
    '自身每次下场后，自身下1只精灵登场时': (() => {
      const pass = (b, s) => heirs(s, f => { if (f.foe.status[ST.冻伤]) f.b.heal(f.self, f.self.stats[0] / 3); else curse(f.foe, k1, { mute: 100 }); });
      return [T.leave(pass), T.dead(pass)];
    })(),
  },
  4495: {
    '若对手处于全属性提升状态则消除对手回合类效果，若自身处于全属性下降状态': [T.attacking((b, s, o) => { if (o.stages.every(v => v > 0)) clear(o); if (s.stages.every(v => v < 0)) absorb(b, s, o, max(o) / 3); })],
    '上述任意1项效果满足触发条件则下回合开始时解除自身异常状态': [T.round((b, s, o) => {
      const up = o.stages.every(v => v > 0), down = s.stages.every(v => v < 0); if (!up && !down) return false;
      if (up) next(b, s, k2, { prio: 1, attackOnly: true }); if (down) b.inflict(o, ST.疲惫); later(b, s, () => now(s, k3, { begin: () => s.status.fill(0) }));
    })],
  },
  4501: {
    '自身使用技能后100%令对手沉默': [
      T.used((b, s, o) => { b.inflict(o, ST.沉默); b.direct(o, max(o) / 3, true); }),
      T.dud((b, s, o) => { if (!s.slot) return false; b.inflict(o, ST.沉默); drainPp(o, 2); })],
  },
  4503: {
    '双方任意一方使用技能后若自身存在技能PP等于0': (() => {
      const run = (b, s, o) => { if (!moves(s).some(m => m.pp <= 0)) return false; if (!b.inflict(o, ST.流血)) { fillPp(s); later(b, o, () => curse(o, k4, { plainSkill: true })); } };
      return [T.used(run), T.foeUsed(run)];
    })(),
  },
  4507: {
    '每次登场时恢复自身最大体力的1/3': [T.enter((b, s) => { if (s.pet.hp >= max(s)) now(s, 'noStatus', {}, 2); else b.heal(s, max(s) / 3); })],
    '若造成的攻击伤害低于250则下回合': [T.attacked((b, s, o, x) => {
      if (x.value < 250) next(b, s, k5, { boost: 2, used: (b, me, foe) => b.inflict(foe, ST.瘫痪) });
      else next(b, s, k5, { prio: 1, attackOnly: true, used: (b, me, foe, y) => { if (attack(y.m)) absorb(b, me, foe, 250); } });
    })],
  },
  4514: {
    '若对手不处于烧伤状态则当回合自身攻击技能命中前100%令对手混乱': [T.begin((b, s, o) => { if (!o.status[ST.烧伤]) now(s, k6, { before: (b, me, foe, x) => { if (attack(x.m) && !b.inflict(foe, ST.混乱)) now(me, k1, { noWard: true }); } }); })],
    '若对手处于烧伤状态则吸取对手最大体力的1/3': [T.round((b, s, o) => {
      if (!o.status[ST.烧伤]) return false; absorb(b, s, o, max(o) / 3); const used = moveOf(o.slot);
      if (o.pet.hp > 0 && used) for (const m of moves(o)) if (attack(P.moves[m.id]) === attack(used)) m.pp = 0;
    })],
  },
  4516: {
    '自身使用属性技能后附加自身双防总和25%的百分比伤害': [T.cast((b, s, o) => {
      const m = mem(s), n = m.chain = (m.cast === b.round - 1 ? m.chain : 0) + 1; m.cast = b.round; b.direct(o, (s.stats[2] + s.stats[4]) * bound(25 * n, 100) / 100, true);
    })],
  },
  4519: {
    '战斗阶段结束时双方每损失1点PP': [T.begin((b, s, o) => {
      const before = pool(s) + pool(o); now(s, k2, { round: () => { const n = before - pool(s) - pool(o); if (n > 0) next(b, s, k3, { boost: 1 + .02 * n, take: () => Math.max(0, 1 - .01 * n) }); } });
    })],
  },
  4521: {
    '自身使用攻击技能造成伤害前50%令对手害怕': [T.attacking((b, s, o) => { const m = mem(s), p = m.again ? 100 : 50; m.again = false; if (!(b.roll(p) && b.inflict(o, ST.害怕))) { now(s, k4, { boost: 2 }); m.again = true; } })],
    '对手使用攻击技能造成伤害前50%令对手冰封': [T.incoming((b, s, o) => { const m = mem(s), p = m.theirs ? 100 : 50; m.theirs = false; if (!(b.roll(p) && b.inflict(o, ST.冰封))) { absorb(b, s, o, max(o) / 3); m.theirs = true; } })],
    '每次击败处于异常状态的对手': [
      T.kill((b, s, o) => { if (!illness(o)) return false; const n = mem(s).kills = (mem(s).kills || 0) + 1; s.eff[k5] = { prio: n }; }),
      T.enter((b, s) => { if (mem(s).kills) s.eff[k5] = { prio: mem(s).kills }; })],
  },
  4523: {
    '自身存在能力等级高于对手：100%令对手睡眠': { human: true, parts: [T.round((b, s, o) => {
      const higher = s.stages.some((v, i) => v > o.stages[i]); if (higher) return void b.inflict(o, ST.睡眠);
      const behind = s.stages.filter((v, i) => v < o.stages[i]).length; if (behind > 3) return void b.inflict(o, ST.束缚);
      const gap = s.stages.reduce((n, v, i) => n + Math.abs(o.stages[i] - v), 0); if (gap) b.direct(o, 150 * gap);
    })] },
    '且低于对手的项数＞3项': [], '且低于对手的项数≤3项': [], '（boss无效）': [], '根据双方当前的能力等级状态触发如下效果': [],
  },
  4528: {
    '双方每处于1项异常状态吸取对手200点体力': [T.round((b, s, o) => {
      const n = illness(s) + illness(o); if (!n) return void next(b, s, k6, { prio: 1 });
      absorb(b, s, o, 200 * n); next(b, s, k6, { used: (b, me, foe) => { if (b.roll(80)) b.inflict(foe, ST.睡眠); } });
    })],
  },
  4531: {
    '自身攻击技能命中时反转对手能力提升': [T.attacking((b, s, o) => { if (raised(o) && !o.eff.firm) o.stages = o.stages.map(v => -Math.abs(v)); if (lowered(o)) now(s, k1, { boost: 1.5 }); })],
    '若对手不处于能力提升则1回合内使对手体力恢复效果减少50%': [T.round((b, s, o) => { if (raised(o)) return false; const n = lowered(o) ? 3 : 1; later(b, o, () => curse(o, k2, { healUp: -50 }, n)); })],
  },
  4534: { '对手攻击技能打出致命一击后令对手麻痹': [T.hurt((b, s, o, x) => { if (!x.crit) return false; b.inflict(o, ST.麻痹); })] },
  4537: (() => {
    const guard = category => T.hurt((b, s, o, x) => { if (x.m.category !== category) return false; const k = 'guard' + category; s.eff[k] = { ward: 100, onlyKind: category, onWard: () => delete s.eff[k] }; });
    return {
      '自身受到物理攻击伤害后，抵挡下次受到的物理攻击': [guard(1)], '自身受到特殊攻击伤害后，抵挡下次受到的特殊攻击': [guard(2)],
      '自身受到属性伤害后，无效对手下次属性技能': [T.foeUsed((b, s, o, x) => { if (!x.hit || attack(x.m)) return false; curse(o, k3, { mute: 100, uses: 1 }, 0); })],
    };
  })(),
  4542: {
    '每次登场后闪避对手的首次攻击': [
      T.enter((b, s) => {
        const m = mem(s), stack = () => { const n = m.seen || 0; if (n) s.eff[k4] = { prio: n, push: 15 * n }; }; stack();
        s.eff[k5] = { dodge: 100, uses: 1 }; s.eff[k6] = { missed: () => { if (!s.eff[k6]) return; delete s.eff[k6]; m.seen = Math.min(3, (m.seen || 0) + 1); stack(); } };
      })],
  },
  4546: {
    '自身额外提升200点最大体力': [T.enter((b, s) => addMax(s, 200)), T.begin((b, s, o) => { if (s.pet.hp > o.pet.hp) now(s, k1, { boost: 1.5 }); })],
    '自身受到攻击后，吸取对手能力提升': [T.hit((b, s, o) => {
      if (raised(o) && steal({ b, self: s, foe: o })) { delete o.eff.shield; delete o.eff.cover; for (const m of moves(o)) if (attack(P.moves[m.id])) m.pp = Math.max(0, m.pp - 2); return; }
      shield(s, 300); cover(s, 300);
    })],
  },
  4547: {
    '若当回合自身未受到攻击伤害则下回合技能先制+1': [T.round((b, s) => { if (!s.taken) next(b, s, k2, { prio: 1 }); else next(b, s, k2, { used: (b, me, foe) => b.direct(foe, 300) }); })],
  },
  4549: {
    '对手每次受到攻击伤害后100%令对手冻伤': [
      T.struck((b, s, o) => b.inflict(o, ST.冻伤)),
      T.begin((b, s, o) => curse(o, k3, { soaked: (b, foe) => b.shift(foe, b.between(0, 5), -1) }))],
    '若对手处于异常状态则自身下回合造成的攻击伤害提升60%': [T.round((b, s, o) => { if (illness(o)) next(b, s, k4, { boost: 1.6 }); if (lowered(o)) absorb(b, s, o, max(o) / 3); })],
  },
  4557: {
    '自身选择攻击技能的回合，每次受到固定伤害': [T.begin((b, s, o) => { if (attack(chosen(s))) now(s, k5, { soaked: () => { for (const m of pick(b, moves(o).filter(v => v.pp > 0), 1)) m.pp = Math.max(0, m.pp - 2); } }); })],
    '自身选择属性技能的回合，每次受到固定伤害': [T.begin((b, s, o) => { if (chosen(s) && !attack(chosen(s))) now(s, k6, { soaked: () => b.shift(o, b.between(0, 5), -1) }); })],
    '若自身满体力则2回合内免疫受到的异常状态，若不为满': [T.round((b, s) => { if (s.pet.hp >= max(s)) later(b, s, () => now(s, 'noStatus', {}, 2)); else next(b, s, k1, { prio: 1 }); })],
  },
  4559: {
    '双方任意一方处于异常状态时对手属性技能无效': [
      T.begin((b, s, o) => { if (illness(s) || illness(o)) curse(o, k2, { mute: 100, sealed: true }); }),
      T.foeUsed((b, s, o, x) => { if (x.hit || attack(x.m) || !o.eff[k2]) return false; for (const m of pick(b, moves(o).filter(v => v.pp > 0), 2)) m.pp = 0; })],
  },
  4564: {
    '对手每携带1个必中技能': [
      T.enter((b, s, o) => { const n = moves(o).filter(m => P.moves[m.id].mustHit).length; if (n) s.eff[k3] = { take: () => 1 - .1 * n, boost: 1 + .1 * n }; }),
      T.used((b, s, o) => { const n = moves(o).filter(m => !P.moves[m.id].mustHit).length; if (!n) return false; absorb(b, s, o, max(o) * .15 * n); })],
    '对手使用属性技能后下1回合自身先制+1': [T.foeUsed((b, s, o, x) => {
      if (!x.hit) return false; const n = x.m.mustHit ? 2 : 1; next(b, s, attack(x.m) ? k4 : k5, attack(x.m) ? { boost: 1.5 } : { prio: 1 }, n);
    })],
  },
  4567: {
    '若自身防御、特防能力提升达到12段': [T.begin((b, s) => { const m = mem(s); if (s.stages[1] + s.stages[3] >= 12) m.wall = true; if (m.wall) s.eff[k6] = { boost: 1.5, take: () => .75 }; })],
    '自身先出手时当回合对手无法恢复体力，后出手时吸取对手能力提升状态': [T.before((b, s, o) => { if (s.first) curse(o, 'noHeal', {}); else if (raised(o)) steal({ b, self: s, foe: o }); })],
    '自身被击败后消除双方所处的回合类效果': [T.dead((b, s, o) => {
      const n = illness(s) + illness(o); clear(s); clear(o); s.status.fill(0); o.status.fill(0); for (let i = 0; i < n; i++) zeroOne(b, o);
    })],
  },
  4568: {
    '回合开始时若自身体力低于对手则令对手全属性-1': [T.begin((b, s, o) => {
      if (s.pet.hp < o.pet.hp) for (const i of ALL) b.shift(o, i, -1);
      const n = o.stages.reduce((k, v) => k + Math.abs(v), 0); if (n) return now(s, k1, { boost: 1 + .1 * n }); s.status.fill(0); now(s, k1, { prio: 1 });
    })],
    '自身受到攻击后吸取对手最大体力的20%': [T.hit((b, s, o, x) => { absorb(b, s, o, max(o) * (x.value < 300 ? .4 : .2)); if (x.value > 300) s.eff[k2] = { ward: 100, uses: 1, on: 'hit' }; })],
  },
  4569: {
    '自身先制高于对手时当回合抵挡对手攻击': [
      T.incoming((b, s, o) => { if (s.ahead > o.ahead) now(s, k3, { ward: 100 }); }),
      T.used((b, s, o) => { if (s.ahead > o.ahead) return false; if (!b.inflict(o, ST.麻痹)) next(b, s, 'sureCrit', {}); })],
  },
  4573: {
    '若当回合自身未使用攻击技能则恢复200点体力': [
      T.round((b, s) => { if (attack(moveOf(s.slot))) return false; b.heal(s, 200); const m = mem(s); m.stored = Math.min(3, (m.stored || 0) + 1); }),
      T.attacking((b, s, o) => {
        const m = mem(s), n = m.stored || 0; if (!n) return false; m.stored = 0; now(s, k4, { boost: 1 + .4 * n }); if (n < 3) return;
        let done = 0; if (clear(o)) done++; if (dispel(b, o)) done++; for (const k of ['shield', 'cover']) if (o.eff[k]) { delete o.eff[k]; done++; } if (done) b.direct(o, 200 * done);
      })],
  },
  4578: {
    '每次登场时令对手寄生': [T.enter((b, s, o) => { if (b.inflict(o, ST.寄生)) for (const i of pick(b, ALL, 3)) b.shift(s, i, 2); else for (const m of pick(b, moves(o).filter(v => v.pp > 0), b.between(1, 2))) m.pp = 0; })],
    '双方使用技能后，若自身不处于能力提升状态或对手处于异常状态': (() => {
      const run = (b, s, o) => { if (raised(s) && !illness(o)) return false; const m = mem(s), n = m.swell = Math.min(3, (m.swell || 0) + 1); for (const i of ALL) b.shift(s, i, n); };
      return [T.used(run), T.foeUsed(run)];
    })(),
  },
  4582: {
    '自身登场后首次使用攻击技能时消除对手回合类效果': [
      T.attacking((b, s, o) => { const e = s.eff[k5] ??= { n: 0 }; if (e.n === 0) { if (clear(o)) { e.n = 1; now(s, k6, { boost: 2 }); } else e.n = 2; } else if (e.n === 1) { e.n = 2; now(s, k6, { boost: 2 }); } })],
    '自身登场后首次属性技能使用后100%令对手睡眠': [
      T.cast((b, s, o) => { const e = s.eff[k1] ??= { n: 0 }; if (e.n === 0) { if (b.inflict(o, ST.睡眠)) { e.n = 1; b.direct(o, max(o) / 3, true); } else e.n = 2; } else if (e.n === 1) { e.n = 2; b.direct(o, max(o) / 3, true); } }),
      T.round((b, s) => { if (s.eff[k5]?.n !== 1 && s.eff[k1]?.n !== 1) return false; if (s.pet.hp >= max(s)) next(b, s, k2, { boost: 1.5 }); else b.heal(s, 300); })],
  },
  4583: {
    '对手使用攻击技能时，若自身处于能力提升状态则50%闪避对手攻击': [
      T.begin((b, s) => { if (raised(s)) now(s, k3, { dodge: 50, take: () => .5 }); }),
      T.hit((b, s) => { if (raised(s)) return false; next(b, s, k4, { boost: 2 }); })],
    '自身造成的攻击伤害高于250时50%令对手害怕': [T.struck((b, s, o, x) => { if (!(x.value > 250)) return false; const p = 50 + (x.value - 250) / 2; if (p >= 100) b.inflict(o, ST.诅咒); else if (b.roll(p)) b.inflict(o, ST.害怕); })],
  },
  4589: {
    '自身登场时若对手满体力则令对手烧伤1回合': [
      T.enter((b, s, o) => { if (o.pet.hp >= max(o)) b.inflict(o, ST.烧伤, 1 + moves(o).filter(m => m.pp >= P.maxPp(o.pet, m.id)).length); }),
      T.begin((b, s, o) => { if (o.status[ST.烧伤]) curse(o, 'firm', {}); if (s.status[ST.烧伤]) now(s, k5, { ward: 100 }); })],
    '自身使用攻击技能后令对手烧伤，若对手已处于烧伤则改为失明': (() => {
      const extra = (b, s, o) => b.inflict(o, ST.焚烬);
      return [
        T.attacked((b, s, o, x) => { b.inflict(o, o.status[ST.烧伤] ? ST.失明 : ST.烧伤); if (x.value <= 0 || s.status[ST.烧伤]) extra(b, s, o); }),
        T.dud((b, s, o) => { if (!attack(moveOf(s.slot))) return false; extra(b, s, o); })];
    })(),
  },
  4594: {
    '回合开始时，若自身体力高于对手则令对手速度-2': [T.begin((b, s, o) => {
      if (s.pet.hp > o.pet.hp) { const before = o.stages.join(); b.shift(o, 4, -2); b.shift(o, 5, -2); if (o.stages.join() === before && b.roll(70)) b.inflict(o, ST.害怕); return; }
      if (!(s.pet.hp < o.pet.hp)) return false; const was = o.pet.hp;
      now(s, k6, { used: (b, me, foe) => b.direct(foe, max(foe) * 2 * Math.floor(lost(me) * 100 / max(me)) / 100, true), round: () => { if (o.pet.hp >= was && b.roll(70)) b.inflict(o, ST.冰封); } });
    })],
  },
  4597: {
    '自身受到的攻击伤害减少70点且每回合结束后恢复70点体力': [
      T.enter((b, s) => { s.eff[k1] = { tune: (b, me) => { me.eff[k1].minus = 70 * (1 + fallen(me).length); }, round: (b, me) => b.heal(me, 70 * (1 + fallen(me).length)) }; })],
  },
};
