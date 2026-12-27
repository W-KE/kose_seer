'use strict';
/** 手写段落：最后一批能得到的精灵（4484 到 4667）。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, mem, key, now, later, next, curse, absorb, addMax, heirs, clear, dispel, fillPp, drainPp, shield, raised, lowered, illness, pick, CONTROL } = K;
const k = Array.from({ length: 40 }, key), DRAGON = 15;
const full = p => p.hp >= P.statsOf(p)[0];
/** 4532 的两个印记。 */
const scar = () => ({ bad: true, noAttack: 100, maxPower: 1,
  dud: (b, me) => { const m = P.moves[me.slot?.id]; if (m && attack(m) && !m.power) delete me.eff[k[0]]; },
  dead: (b, me) => { me.later.push(f => f.b.inflict(f.foe, f.b.roll(50) ? ST.疲惫 : ST.害怕)); } });
const carve = () => ({ used: (b, me, foe, x) => { if (!attack(x.m)) return; delete me.eff[k[1]]; if (foe.eff[k[0]]) me.eff[k[2]] = { ward: 100, uses: 1, on: 'hit' }; else foe.eff[k[0]] = scar(); } });
/** 4599：威力阈值随层数提高。 */
const layers = s => mem(s).layers ??= { life: 2, soul: 2 };
const sum = s => s.stages.reduce((n, v) => n + v, 0);
module.exports = {
  4484: {
    '回合开始时使用1支灵烁之箭': { human: true, parts: [T.begin((b, s, o) => {
      const m = mem(s), t = (m.arrows || 0) < 10 && o.pets.find(p => p !== o.pet && p.hp > 0 && full(p)); if (!t) return false; t.hp = Math.max(1, t.hp - 100); m.arrows = (m.arrows || 0) + 1;
    })] },
    '自身攻击技能命中前，若对手不为满体力': { human: true, parts: [T.attacking((b, s, o) => { if (o.pet.hp >= max(o)) return false; now(s, k[7], { boost: mem(s).arrows >= 10 ? 2 : 1.5 }); })] },
    '自身属性技能命中前，若对手不为满体力': { human: true, parts: [T.before((b, s, o, x) => { if (attack(x.m) || o.pet.hp >= max(o)) return false; b.direct(o, mem(s).arrows >= 10 ? 300 : 150); })] },
  },
  // 背包里的精灵本来就不会掉体力、PP；龙鳞要靠还没做的技能效果才会失去，那一段留着
  4500: {
    '自身位于出战背包时': [],
    '自身的龙系技能获得本系加成': [T.enter((b, s) => { s.eff[k[8]] = { stabType: DRAGON }; })],
  },
  4505: {
    '回合开始时令对手命中-2': { human: true, parts: [T.begin((b, s, o) => {
      b.shift(o, 5, -2); const n = sum(o); if (n >= 2) b.inflict(o, ST.寄生);
      if (n >= 6) { const up = o.stages.every(v => v > 0), down = o.stages.every(v => v < 0); if (up || down) { for (const i of ALL) b.shift(o, i, up ? 1 : -1); s.stages = [...o.stages]; } }
      if (n >= 12) { let levels = 0; const wipe = () => { levels += o.stages.reduce((a, v) => a + Math.abs(v), 0); o.stages.fill(0); }; now(s, k[9], { used: wipe, foeUsed: wipe, round: () => { if (levels) absorb(b, s, o, 100 * levels); } }); }
    })] },
    'n≥2：100%令对手寄生': [], 'n≥6：若对手处于全属性提升状态': [], 'n≥12：双方任意一方使用技能后': [], '（boss无效）': [],
  },
  4510: {
    '自身登场1回合内，若对手使用攻击技能': { human: true, parts: [
      T.foeBefore((b, s, o, x) => { if (b.round !== s.arrived + 1 && b.round !== s.arrived) return false; const m = mem(s); if (attack(x.m)) m.shield = true; else m.cover = true; m.opened = true; }),
      T.begin((b, s) => { const m = mem(s); if (m.opened || b.round - s.arrived !== 1) return false; m.shield = m.cover = m.opened = true; })] },
    '自身被击败后，解放自身的拥君之盾': { human: true, parts: [T.dead((b, s, o) => {
      const { shield: a, cover: c } = mem(s); if (!a && !c) return false;
      heirs(s, f => { if (a) f.self.eff[k[10]] = { turns: 2, boost: 2 }; if (c) f.self.eff[k[11]] = { turns: 2, push: 50 }; });
      if (a && c) curse(o, k[12], { healUp: -100 }, 3);
    })] },
  },
  4511: {
    '每次登场时令双方全属性+1': { human: true, parts: [
      T.enter((b, s, o) => { for (const t of [s, o]) for (const i of ALL) b.shift(t, i, 1); }),
      T.attacking((b, s, o) => {
        if (b.round - s.arrived > 1 || !o.stages.some((v, i) => v !== s.stages[i])) return false; const up = o.stages.map(v => Math.max(0, v)), total = up.reduce((n, v) => n + v, 0); if (!total) return false;
        s.stages = s.stages.map((v, i) => up[i] || v); b.inflict(o, ST.凝滞); b.inflict(s, ST.凝滞, undefined, true); s.eff[k[13]] = { turns: 1, used: (b, me) => { me.eff.cover = { hp: (me.eff.cover?.hp || 0) + total * 60 }; delete me.eff[k[13]]; } };
      })] },
    '战斗阶段结束时对手每存在30点护盾': { human: true, parts: [T.round((b, s, o) => {
      const n = o.eff.shield?.hp || 0; if (n < 30) return false; next(b, s, k[14], { boost: 1 + .06 * Math.floor(n / 30) }); if (n < 300) return;
      delete o.eff.shield; if (n > 300) shield(o, n - 300); for (const i of CONTROL) s.status[i] = 0; s.eff.noStatus ??= { only: CONTROL, turns: 2 }; next(b, s, k[15], { foeUnder: true, invert: true });
    })] },
  },
  4516: {
    '自身使用属性技能后附加自身双防总和25%的百分比伤害': [T.cast((b, s, o) => {
      const m = mem(s); m.run = m.at === b.round - 1 ? m.run + 1 : 1; m.at = b.round; b.direct(o, (s.stats[2] + s.stats[4]) * Math.min(1, .25 * m.run), true);
    })],
  },
  4532: {
    '每次登场2回合内自身使用技能无视对手能力提升状态': { human: true, parts: [
      T.enter((b, s) => { s.eff.breach = { turns: 2 }; s.eff[k[16]] = { turns: 2, foePrioCap: 3 }; }),
      T.first((b, s, o) => { o.eff[k[0]] = scar(); })] },
    '自身使用技能后会根据双方当回合先制等级总和n': { human: true, parts: [T.used((b, s, o, x) => {
      const n = (s.ahead || 0) + (o.ahead || 0);
      if (n <= 0) { if (!s.taken) for (const i of ALL) b.shift(o, i, -1); else s.eff.noStatus ??= { uses: 1 }; }
      else if (n >= 3) { if (attack(x.m)) b.direct(o, n * 100); else b.heal(s, n * 100); } else return false;
    })] },
    'n≤0：若当回合自身未受到攻击伤害': [], 'n≥3：若使用的为攻击技能': [],
    '回合结束后若自身死亡': { human: true, parts: [T.dead((b, s, o) => { o.stages = o.stages.map(v => v > 0 ? -v : v); heirs(s, f => { f.self.eff[k[1]] = carve(); }); })] },
    '（刻、痕下场后保留': [], '刻：持有精灵使用攻击技能后消失': [], '痕：持有精灵无法使用威力为0': [], '若持有精灵被击败': [],
  },
  4542: {
    '回合开始时，若自身体力高于最大体力的1/2则当回合将自身特攻': { human: true, parts: [T.begin((b, s, o) => {
      if (s.pet.hp * 2 > max(s)) return now(s, k[17], { lifts: { 2: 1, 4: 1, 5: 1 } }); if (!(s.pet.hp * 2 < max(s))) return false;
      for (const p of s.soul?.parts || []) if (p.time === 'enter') p.run(b, s, o, {});
      now(s, k[18], { foeUsed: (b, me, foe, x) => { if (attack(x.m) && !x.hit) b.inflict(foe, ST.瘫痪); } });
    })] },
  },
  // “吸取对手 4 项能力 1 级”没写是哪 4 项，这半句不生效
  4547: {
    '自身攻击技能命中时吸取对手4项能力1级': { partial: true, parts: [T.cast((b, s, o) => { const five = moves(o)[4]; if (!five?.pp) return false; five.pp = Math.max(0, five.pp - 2); })] },
  },
  4553: {
    '每次登场时令双方混乱2回合': { human: true, parts: [
      T.enter((b, s, o) => {
        b.inflict(s, ST.混乱, 2, true); b.inflict(o, ST.混乱, 2, true); const m = mem(s);
        s.eff.noStatus = { odds: () => m.record === undefined && !m.noted ? 100 : 0, safe: (b, me, foe, i) => { m.record = i; me.status[ST.混乱] = 3; } };
      }),
      T.begin((b, s) => { if (mem(s).record !== undefined) return false; now(s, k[19], { take: () => .7 }); }),
      T.attacked((b, s, o) => { const i = mem(s).record; if (i === undefined) return false; if (!b.inflict(o, i)) curse(o, k[20], { mute: 100 }, 2); })] },
    '战斗阶段结束时，双方每处于1回合的异常状态': { human: true, parts: [T.round((b, s, o) => {
      const total = [s, o].reduce((n, t) => n + t.status.reduce((a, v) => a + v, 0), 0); if (!total) return false; b.heal(s, 60 * total); if (total <= 5) return;
      const n = [s, o].reduce((a, t) => a + t.status.filter(v => v > 0).length, 0); s.status.fill(0); o.status.fill(0); for (let j = 0; j < n; j++) for (const i of ALL) b.shift(o, i, -1);
      o.nextIll = Math.min(3, n); const pet = s.pet, m = mem(s); o.later.push(f => { if (s.pet === pet && m.record !== undefined && f.foe.status.some(v => v > 0)) { f.b.inflict(f.foe, m.record, undefined, true); m.record = undefined; } });
    })] },
  },
  4556: {
    '自身使用技能后附加250点固定伤害': [T.used((b, s, o) => {
      const struck = s.last?.taken > 0; b.direct(o, struck ? 250 : 500); if (!struck) return; const a = moves(o)[4], c = moves(s)[4]; if (!a?.pp || !c) return; c.pp = Math.min(P.maxPp(s.pet, c.id), c.pp + a.pp); a.pp = 0;
    })],
  },
  4562: {
    '自身连续使用同一技能时造成的攻击伤害提升30%': { human: true, parts: [T.before((b, s, o) => {
      const m = mem(s), id = s.slot.id; if (m.used === id && m.at === b.round - 1) m.stack = Math.min(5, (m.stack || 0) + 1);
      else { const n = m.used !== undefined && m.used !== id ? m.stack || 0 : 0; if (n) { absorb(b, s, o, 250 * n); drainPp(o, n); } m.stack = 0; }
      m.used = id; m.at = b.round; if (!m.stack) return false; now(s, k[21], { boost: 1 + .3 * m.stack });
    })] },
    '自身选择的技能类型与对手相同时先制+1': { human: true, parts: [T.picked((b, s, o) => {
      const a = chosen(s), c = P.moves[o.wants]; if (!a || !c) return false; if (a.category === c.category) now(s, k[22], { prio: 1 }); else now(s, k[22], { freePp: true });
    })] },
  },
  4569: {
    '自身先制高于对手时当回合抵挡对手攻击': { human: true, parts: [
      T.foeBefore((b, s, o, x) => { if (!attack(x.m) || !(s.ahead > o.ahead)) return false; now(s, k[23], { ward: 100 }); }),
      T.used((b, s, o) => { if (s.ahead > o.ahead) return false; if (!b.inflict(o, ST.麻痹)) next(b, s, 'sureCrit', {}); })] },
  },
  4577: {
    '自身攻击命中后令对手所处的异常状态延长1回合': { human: true, parts: [
      T.attacked((b, s, o) => { o.status = o.status.map((n, i) => n > 0 && i !== 4 && i !== 12 ? n + 1 : n); }),
      T.hit((b, s, o) => { if (b.roll(50)) { clear(o); b.inflict(o, ST.烧伤); } else { dispel(b, o); b.inflict(o, ST.冻伤); } })] },
    '玛奇：消除对手回合类效果': [], '梅伊：消除对手能力提升状态': [],
  },
  4592: {
    '回合开始时，若对手速度、命中能力等级处于下降状态': { human: true, parts: [T.begin((b, s, o) => {
      const slow = o.stages[4] < 0 || o.stages[5] < 0, weak = o.stages[0] < 0 || o.stages[2] < 0; if (!slow && !weak) return false; if (slow) curse(o, k[24], { mute: 100 }); if (weak) now(s, k[25], { prio: 1 });
    })] },
  },
  4599: {
    '战斗开始时自身获得2层命起': [],
    '自身出战时2回合内免疫己方上只精灵下场时所处的异常状态': { human: true, parts: [T.enter((b, s) => {
      const list = (s.prevStatus || []).flatMap((n, i) => n > 0 ? [i] : []); if (!list.length) return false; s.eff.noStatus = { turns: 2, ...list.length < 4 && { only: list } };
    })] },
    '对手使用威力不高于0的攻击技能时减少1层命起': { human: true, parts: [
      T.incoming((b, s, o, x) => { const m = layers(s); if (x.m.power > 40 * m.life) return false; m.life = Math.max(0, m.life - 1); if (!b.inflict(o, ST.睡眠)) now(s, k[26], { ward: 100 }); }),
      T.attacked((b, s, o, x) => { const m = layers(s); if (x.m.power > 40 * m.soul) return false; m.soul = Math.max(0, m.soul - 1); if (!b.inflict(o, ST.睡眠)) b.direct(o, max(o) / 3, true); })] },
    '自身未击败对手时，若自身命起层数不低于魂落': { human: true, parts: [T.round((b, s, o) => {
      if (o.pet.hp <= 0) return false; const m = layers(s); if (m.life >= m.soul) b.heal(s, max(s) / 4); if (m.soul >= m.life) fillPp(s, 1); if (m.soul === m.life) s.eff.noStatus ??= { uses: 1 };
    })] },
    // 原文“转移给下只出战精灵”，按转给对手的下一只算
    '击败对手时，对手下场后所处的异常状态': { human: true, parts: [T.kill((b, s, o) => {
      const ill = o.status.flatMap((n, i) => n > 0 && i !== 4 && i !== 12 ? [i] : []), down = o.stages.map(v => Math.min(0, v)); if (!ill.length && !down.some(v => v)) return false;
      o.later.push(f => { for (const i of ill) f.b.inflict(f.foe, i, undefined, true); down.forEach((n, i) => { if (n) f.b.shift(f.foe, i, n); }); });
    })] },
  },
  4629: {
    '霜棘：先制+1': [],
    '使自身所有技能的PP分别随机变化为1-5': { human: true, parts: [
      T.begin((b, s) => {
        const m = mem(s), id = s.wants; if (!id || !(id === m.frost || !m.broken && moves(s)[0]?.id === id)) return false;
        now(s, k[27], { prio: 1, sureAim: true, noWard: true, noCap: true, used: (b, me, foe) => { if (!b.inflict(foe, ST.冻伤)) b.inflict(foe, ST.束缚); } });
      }),
      T.round((b, s) => {
        const list = moves(s); for (const x of list) x.pp = Math.min(P.maxPp(s.pet, x.id), b.between(1, 5)); const top = Math.max(...list.map(x => x.pp)), best = list.filter(x => x.pp === top); mem(s).frost = best.length === 1 ? best[0].id : undefined; if (best.length !== 1) next(b, s, k[28], { take: () => .75 });
      })] },
    '自身1号位的技能固有霜棘效果': { human: true, parts: [{ time: 'lethal', left: 1, run: (b, s) => { mem(s).broken = true; s.status.fill(0); } }] },
  },
  4657: {
    '对手使用必中攻击技能时': { human: true, parts: [T.incoming((b, s, o, x) => { if (!x.m.mustHit || !s.eff.cover?.hp || !b.roll(50)) return false; b.inflict(o, ST.冰封); now(s, k[29], { take: () => .5 }); })] },
    '自身使用必中攻击技能时': { human: true, parts: [T.attacking((b, s, o, x) => { if (!x.m.mustHit || !s.eff.shield?.hp || !b.roll(50)) return false; b.inflict(o, ST.焚烬); now(s, k[30], { boost: 1.5 }); })] },
  },
  // PP 反转、万相乖离、无为效果和“能力值之和的一半”在现在的对战里做不了或读不准，只做解除异常
  4661: {
    '自身使用PP不为0的技能时': { partial: true, human: true, parts: [T.before((b, s) => { s.status.fill(0); s.eff.noStatus ??= { uses: 1 }; })] },
  },
  4667: { '自身击败对手时，自身提升': { human: true, parts: [T.kill((b, s) => { const n = Math.floor((s.eff.shield?.hp || 0) * .1); if (!n) return false; addMax(s, n); })] } },
  4704: {
    '自身每次使用第五技能时': { human: true, parts: [T.used((b, s, o, x) => { if (s.slot?.id !== moves(s)[4]?.id) return false; if (s.eff.swapped) delete s.eff.swapped; else s.eff.swapped = {}; })] },
  },
};
