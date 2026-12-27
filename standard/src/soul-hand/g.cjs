'use strict';
/** 手写段落：最后一批能得到的精灵（2988 到 4477）。写法见 a.cjs。 */
const K = require('./kit.cjs');
const { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, fallen, timed, mem, key, now, later, next, curse, absorb, addMax, heirs, clear, fillPp, shield, raised, lowered, illness, pick, CONTROL } = K;
const { effectOf } = require('../effects.cjs');
const k = Array.from({ length: 24 }, key);
const ILL = [...Array(33).keys()].filter(i => i !== 4 && i !== 12);
/** 身上的异常状态编号（寄生算，受寄生方不算）。 */
const sicks = s => [...ILL, 4].filter(i => s.status[i] > 0);
/** 4454 的爵刻：所有技能先制+1，使用后吸取并给场下精灵回血，用掉 1 枚。 */
function carve(b, s, o) {
  const m = mem(s); if (!m.marks) return false;
  now(s, k[0], { prio: 1, used: (b, me, foe) => { absorb(b, me, foe, max(foe) / 3); for (const p of me.pets) if (p !== me.pet && p.hp > 0) p.hp = Math.min(P.statsOf(p)[0], p.hp + 100); m.marks--; } });
}
module.exports = {
  2988: {
    '所有对于速度能力的强化同时应用于体力': [T.enter((b, s) => {
      const bare = { ...s.pet, mk: undefined, ev: s.pet.ev.map((v, i) => i === 5 ? 0 : v) }, more = P.statsOf(s.pet)[5] - P.statsOf(bare)[5]; if (more > 0) addMax(s, more);
    })],
  },
  // “对自身造成 350 点”指对手：老帖里写的是对方使用属性技能就受到固伤
  3082: {
    '上场后2回合内若对手使用属性技能': [T.enter((b, s) => { s.eff[k[1]] = { turns: 2, foeUsed: (b, me, o, x) => { if (attack(x.m)) return; b.direct(o, 350); o.eff[k[2]] = { bad: true, take: () => 2, uses: 1, on: 'hit' }; } }; })],
  },
  3105: {
    '每次自身攻击技能命中时，伤害的20%会附加到自身攻击伤害中': [
      T.attacking((b, s) => { const e = s.eff[k[3]] ??= { n: 1 }; now(s, k[4], { boost: 1 + .2 * e.n }); }),
      T.struck((b, s) => { const e = s.eff[k[3]]; if (!e) return false; e.n = Math.min(5, e.n + 1); })],
  },
  3973: {
    '回合开始时，若对手处于冰封状态则自身使用攻击技能100%打出致命一击': { human: true, parts: [T.begin((b, s, o) => {
      if (o.status[ST.冰封]) now(s, 'sureCrit', {}); else now(s, k[5], { used: (b, me, foe, x) => { if (attack(x.m)) b.heal(me, x.value); } });
    })] },
  },
  3983: {
    '回合开始时，若自身处于异常状态则当回合受到的攻击伤害降低': { human: true, parts: [
      T.begin((b, s) => {
        if (!illness(s)) { s.eff.cover = { hp: Math.max(s.eff.cover?.hp || 0, Math.floor(max(s) / 3)) }; s.eff[k[6]] = { turns: 1, round: (b, me) => { if (!me.eff.cover) b.heal(me, max(me) / 3); } }; return; }
        const wall = s.stats[2] + s.stats[4], cut = Math.min(100, 40 * wall / max(s)); now(s, k[6], { take: () => 1 - cut / 100, soak: Math.min(100, 40 * max(s) / wall), soakOn: 'flat' });
      })] },
  },
  3991: {
    '自身出场后急剧消耗自身能量': [
      T.attacking((b, s) => { const bonus = Math.max(0, 6 - (s.eff[k[7]]?.n || 0)) / 5; now(s, k[8], { boost: 1 + bonus }); }),
      T.struck((b, s) => { (s.eff[k[7]] ??= { n: 0 }).n++; })],
  },
  4257: {
    '自身登场后对手攻击技能命中率减少20%': { human: true, parts: [
      T.enter((b, s, o) => { curse(o, k[9], { blind: 20 }, 0); }),
      T.hurt((b, s, o) => { const e = o.eff[k[9]]; if (!e) return false; e.blind = Math.min(60, e.blind + 10); }),
      T.leave((b, s, o) => { delete o.eff[k[9]]; }), T.dead((b, s, o) => { delete o.eff[k[9]]; })] },
  },
  4327: {
    '战斗阶段结束时若自身处于异常状态则激发战神之魂': [T.round((b, s, o) => {
      if (!illness(s)) return false; if (s.pet.hp * 10 < max(s) * 6) clear(o);
      for (const [e] of [[effectOf(1770, [])]]) e.after({ b, self: s, foe: o, id: 0, damage: 0 }, []);
    })],
    '①.若自身当前体力低于最大体力的60%': [], '②.为自身开启': [],
    '自身使用攻击技能后，若造成的伤害低于300': [T.attacked((b, s, o, x) => { if (!(x.value < 300)) return false; b.lose(o, s.stats[1] * .3); })],
    '登场第二回合开始起': { human: true, parts: [T.begin((b, s) => {
      const m = mem(s); if (b.round > s.arrived) m.rage = Math.min(5, (m.rage || 0) + 1); if (!m.rage) return false; now(s, k[10], { boost: 1 + m.rage / 5 });
    })] },
    '（增伤效果下场后保留，boss无效）': [],
  },
  4356: {
    '回合开始时若对手不处于异常状态则当回合受到的固定伤害': { human: true, parts: [T.begin((b, s, o) => {
      if (illness(o)) return false; const low = s.pet.hp < o.pet.hp; now(s, k[11], { push: low ? 30 : 20 }); if (low) { b.shift(s, 1, 1); b.shift(s, 3, 1); }
    })] },
  },
  4358: {
    '自身为对手天敌时，自身受到的伤害除以m': { human: true, parts: [T.begin((b, s, o) => {
      const mine = Math.min(2, P.typeRate(b.typeOf(s), b.typeOf(o))), theirs = Math.min(2, P.typeRate(b.typeOf(o), b.typeOf(s))); if (!(mine > 1) && !(theirs > 1)) return false;
      now(s, k[12], { ...mine > 1 && { take: () => 1 / mine, soak: 100 - 100 / mine }, ...theirs > 1 && { boost: theirs, push: 100 * (theirs - 1) } });
    })] },
    '回合开始时，若自身体力与速度值之和低于对手': { human: true, parts: [T.begin((b, s, o) => {
      const pairs = [[s.pet.hp + s.stats[5], o.pet.hp + o.stats[5], [4, 5]], [s.stats[1] + s.stats[3], o.stats[1] + o.stats[3], [0, 2]], [s.stats[2] + s.stats[4], o.stats[2] + o.stats[4], [1, 3]]]; let failed = 0;
      for (const [a, c, stages] of pairs) { let done = false; if (a < c) for (const i of stages) { const was = o.stages[i]; b.shift(o, i, -1); if (o.stages[i] < was) done = true; } if (!done) failed++; }
      if (failed >= 2) now(s, k[13], { prio: 1 }); if (failed === 3) clear(o); if (failed >= 1) now(s, k[14], { round: (b, me) => b.heal(me, max(me) / 3) });
    })] },
  },
  4364: {
    '自身出战时获得群辉加护': [],
    '自身拥有群辉加护时': { human: true, parts: [T.begin((b, s, o) => {
      if (!timed(o)) return false;
      now(s, k[15], { dodge: 100, foeUsed: (b, me, foe, x) => { if (!x.hit) return; const n = moves(foe).filter(m => P.moves[m.id].category !== x.m.category).length; b.heal(me, 120 * n); } });
    })] },
  },
  4426: {
    '若自身处于异常状态且数量＞2': { human: true, parts: [T.round((b, s, o) => {
      const list = sicks(s); if (list.length <= 2) return false; for (const i of pick(b, list, list.length - 2)) { s.status[i] = 0; b.inflict(o, i, undefined, true); }
    })] },
  },
  4432: {
    '每次登场首次被攻击技能命中后': { human: true, parts: [T.hit((b, s) => {
      if (s.eff[k[18]]) return false;
      s.eff[k[18]] = { healUp: -90, round: (b, me) => { const n = Math.min(400, lost(me)); if (!n) return; me.eff.shield = { ...me.eff.shield, hp: n }; me.eff.cover = { ...me.eff.cover, hp: n }; } };
    })] },
    '战斗阶段结束时，若自身体力不高于回合开始时': { human: true, parts: [T.round((b, s) => {
      const more = s.pet.hp - s.dawn; if (more <= 0) next(b, s, k[19], { prio: 1, statusOnly: true }); else next(b, s, k[20], { boost: 1 + Math.min(180, more) / 100 });
    })] },
  },
  4442: {
    '自身使用攻击技能后连击2次': { human: true, parts: [
      T.attacking((b, s) => { now(s, k[21], { combo: mem(s).hits ?? 2 }); }),
      T.attacked((b, s, o, x) => { const m = mem(s); if (x.value <= 400) m.hits = Math.min(8, (m.hits ?? 2) + 2); else { m.hits = 2; b.direct(o, x.value, true); } })] },
  },
  4454: {
    '自身登场时为自身附加n回合流血': [T.enter((b, s) => {
      const hurt = s.pets.filter(p => p !== s.pet && p.hp > 0 && p.hp < P.statsOf(p)[0]).length, n = 1 + hurt, m = mem(s); m.marks = Math.min(6, (m.marks || 0) + n); b.inflict(s, ST.流血, n, true);
    })],
    '自身拥有自身时所有技能先制+1': [T.begin(carve)],
  },
  4477: {
    '战斗阶段结束时，若当回合自身未使用技能则100%令自身麻痹': { human: true, parts: [T.round((b, s, o) => {
      if (s.moved === b.round || !b.inflict(s, ST.麻痹, undefined, true)) return false; later(b, s, () => { if (!lowered(o)) curse(o, k[22], { lifts: { 1: -1, 4: -1 } }); });
    })] },
  },
};
