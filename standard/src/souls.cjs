'use strict';
/**
 * 魂印（专属特性）。官方两千多条，一只一个样，数据表里只有给玩家看的说明文字。这张表是逐只照说明手写的，优先用；其余的由 soul-text.cjs 直接读说明。
 * 升级后更强的版本和“组合加成”需要的活动都没有，一律按最初的、未激活的算。只给玩家一方：官方的对手按关卡表单独配置。
 * enter 上场时执行（first 为本场第一次上场）；begin 每回合开始时执行；其余是持续效果，触发点与 effects.cjs 用的相同。
 */
const P = require('./pets.cjs'); let compile = (...a) => { ({ compile } = require('./soul-text.cjs')); return compile(...a); };
const BURN = 2, FROSTBITE = 5, FEAR = 6, PARALYSIS = 0, BLEEDING = 16;
const max = s => s.stats[0], full = s => s.pet.hp >= max(s), raised = s => s.stages.some(v => v > 0), attack = m => m.category !== 4;
/** 攻击命中后有几率让对手陷入异常。 */
const taint = (p, i) => ({ struck: (b, s, o) => { if (b.roll(p)) b.inflict(o, i); } });
/** 攻击和特攻都按较高的一项算。 */
const even = s => { s.stats[1] = s.stats[3] = Math.max(s.stats[1], s.stats[3]); };
const dispel = o => { o.stages = o.stages.map(v => Math.min(0, v)); }, clear = o => { for (const [k, e] of Object.entries(o.eff)) if (e.turns !== undefined && !e.bad) delete o.eff[k]; };
/** 把受到的攻击伤害反弹一部分；双方一起倒下时给对手留 1 点。 */
const mirror = part => (b, s, o, { value }) => b.lose(o, s.pet.hp > 0 ? value * part : Math.min(value * part, o.pet.hp - 1));
const endure = (turns, saved) => ({ turns, left: 1, saved });
const SOULS = {
  2496: { begin: (b, s) => { s.eff.noStatus ??= { odds: () => full(s) ? 100 : 50 }; s.eff.noDrop ??= { odds: () => full(s) ? 50 : 0 }; } },
  1633: { brief: true }, 2546: { begin: (b, s) => { s.eff.noDrop ??= { odds: () => full(s) ? 100 : 0 }; } },
  2545: { begin: (b, s, o) => { if (!s.sealed) { s.sealed = true; o.eff.mute = { turns: 2, bad: true, mute: 100 }; } } },
  2563: { dodge: 8 }, 2562: taint(25, BLEEDING), 2591: taint(6, BURN), 2001: taint(10, FEAR), 2163: taint(5, BURN), 2220: taint(30, FROSTBITE), 2221: { enter: even },
  2581: { enter: s => { even(s); s.eff.breach = { turns: 3 }; } },
  2662: { used: (b, s, o, { m }) => { if (!attack(m) && s.gain > 0) for (const i of [1, 3]) b.shift(s, i, 1); } },
  2666: { seal: o => o.status[BURN] > 0 }, 2676: { round: (b, s, o) => { if (s.stages[4] > 0) b.direct(o, max(o) / 6, true); } },
  2713: { enter: (s, first) => { if (first) s.eff.endure = endure(1); }, round: (b, s, o) => { if (s.pet.hp < o.pet.hp) s.eff.soulHaste = { turns: 2, prio: 2 }; } },
  2724: { enter: (s, first) => { if (first) { s.eff.endure = endure(2); s.eff.noStatus = { turns: 2 }; } } },
  2736: { begin: (b, s) => { s.eff.e692 ??= {}; }, slain: (b, s, o) => { if (b.roll(50)) b.inflict(o, PARALYSIS); } },
  // 官方只写“一定概率”，按 10% 算
  1122: { struck: (b, s) => { if (b.roll(10)) b.shift(s, 4, 1); } },
  1317: { round: (b, s, o) => { if (b.roll(10)) b.inflict(o, FROSTBITE); } }, 2322: { sureSpecial: true }, 2132: { struck: (b, s, o) => { if (!b.boss && b.roll(1)) b.lose(o, o.pet.hp); } },
  2190: { boost: 1.01, take: () => .99 }, 2189: { round: (b, s) => { if (raised(s)) b.heal(s, max(s) / 10); } }, 300: { human: true, begin: (b, s) => { s.eff.noStatus ??= {}; } },
  2933: { enter: (s, first) => { if (first) s.eff.endure = endure(2, (b, me, o) => { dispel(o); clear(o); delete me.eff.endure; }); }, round: (b, s) => b.heal(s, (max(s) - s.pet.hp) / 2) }, 3043: { take: () => .5, haze: true },
  // 冰之契约·阿克希亚“希”：受到的伤害（含固定伤害）第一回合减 20%，每多一回合再加 10%，最多 50%；无视对手的特防强化；一半几率伤害翻倍，没翻倍则下回合必定翻倍
  3699: { begin: (b, s) => {
    const soul = s.eff.soul, cut = Math.min(50, 20 + 10 * (b.round - s.arrived)), twice = !!soul.owed || b.roll(50); soul.owed = !twice; soul.boost = twice ? 2 : 1; soul.soak = cut; soul.take = () => 1 - cut / 100; s.eff.breach = { turns: 2 };
  } },
  // 三主宠完全体：特性写着“boss无效”的部分按那句说明单独判断
  2947: { hurt: (b, s) => { for (const i of [1, 3]) b.shift(s, i, 1); }, round: (b, s) => b.heal(s, max(s) / 5) },
  2958: { enter: even, struck: (b, s, o, { m }) => { if (m.category === 2) b.heal(s, 250); else if (!b.boss) b.direct(o, 120); } },
  2966: { begin: (b, s, o) => { s.eff.soul.take = () => s.pet.hp > o.pet.hp ? .7 : 1; }, round: (b, s, o) => { if (!b.boss && s.pet.hp < o.pet.hp) b.heal(s, b.direct(o, max(o) / 4, true)); } },
  3010: { human: true, hurt: mirror(.5), slain: mirror(.5) },
  3282: { human: true, begin: (b, s) => { s.dawn = s.pet.hp; }, round: (b, s, o) => { if (s.pet.hp < s.dawn) b.direct(o, max(s) / 4); else if (s.pet.hp > s.dawn) s.eff.soulFlat = { flat: Math.floor(s.pet.hp / 4), used: (_, me, foe, { m }) => { if (attack(m)) delete me.eff.soulFlat; } }; } },
  3285: { human: true, struck: (b, s, o) => { if (!raised(o) || b.roll(50) && b.inflict(o, PARALYSIS)) return; clear(o); s.eff.breach = { turns: 3 }; } },
  3292: { human: true, hurt: mirror(.5), slain: mirror(.5), round: (b, s, o) => { if (s.taken < 300) { const n = Math.floor(max(s) / 3); b.heal(s, n); b.direct(o, n); } } },
  3310: { human: true, begin: (b, s) => { if (!raised(s)) s.eff.soulHaste = { turns: 1, prio: 1 }; }, used: (b, s) => { if (b.roll(50)) for (let i = 0; i < 6; i++) b.shift(s, i, 1); }, round: (b, s) => { if (raised(s) && b.roll(50)) s.status.fill(0); } },
  3389: { human: true, slain: (b, s, o) => { s.heir = true; o.eff.soulWeak = { turns: 3, bad: true, prio: -2, boost: .5 }; } }, 3513: { human: true, pierce: 20, round: (b, s, o) => b.heal(s, b.direct(o, 100)) },
};
const cache = new Map();
/** 从官方说明读出来的魂印。 */
function read(id) { if (!cache.has(id)) cache.set(id, P.souls[id] ? require('./soul-hand/index.cjs').apply(id, compile(P.souls[id].tips, P.pets[id]?.name)) : null); return cache.get(id); }
/** 按时机装到这只精灵身上。登场时的先记下，等双方都在场再做（arrive）。 */
function install(b, side, first, soul) {
  const me = side.pet, count = side.souls ??= new Map(); side.soul = soul;
  // “若回合开始时……”：每回合开始先记下来
  const snaps = soul.parts.flatMap(p => p.run.snaps || []); if (snaps.length) side.eff.snaps = { begin: (b, s, o) => { s.snaps = new Map(snaps.map(x => [x, x.f({ b, self: s, foe: o, streak: 0, damage: 0 }, {})])); } };
  soul.parts.forEach((p, i) => {
    if (p.human && b.boss) return; const id = side.pets.indexOf(me) + ':' + p.group, left = () => p.limit === undefined || (count.get(id) || 0) < p.limit;
    const go = (b, s, o, x) => { if (p.ok && !p.ok(x || {}, s, o, b) || !left()) return; if (p.run(b, s, o, x) !== false) count.set(id, (count.get(id) || 0) + 1); };
    if (p.time === 'always') return p.run(b, side); if (p.time === 'enter' || p.time === 'first') { if (p.time === 'enter' || first) (b.entering ??= []).push([side, me, go]); return; }
    // 致死时保命：没写次数的按每场一次
    if (p.time === 'lethal') { const max = p.limit || 1; if ((count.get(id) || 0) < max) side.eff.endure = { left: p.left, whole: p.whole, saved: (b, s, o) => { const n = (count.get(id) || 0) + 1; count.set(id, n); if (n >= max) delete s.eff.endure; p.run(b, s, o); } }; return; }
    side.eff['p' + i] = p.time === 'cleared' ? { onClear: s => go(b, s, b.other(s)) } : { [p.time === 'foeHit' ? 'foeUsed' : p.time]: p.time === 'foeHit' ? (b, s, o, x) => { if (x.hit && attack(x.m)) go(b, s, o, x); } : go };
  });
  const kept = soul.keep && side.kept?.get(me); if (kept) { side.tally = kept.tally; Object.assign(side.eff, kept.eff); }
}
function arrive(b) { const old = b.phase; b.phase = 'enter'; for (const [s, pet, go] of (b.entering || []).splice(0)) if (s.pet === pet) go(b, s, b.other(s)); b.phase = old; }
/** 下场：官方写着“下场后保留”的，把累加的数值留着。 */
function leave(side) { if (side.pet?.hp > 0) side.pet.hp = Math.min(side.pet.hp, P.statsOf(side.pet)[0]); if (side.pet && side.soul?.keep) (side.kept ??= new Map()).set(side.pet, { tally: side.tally, eff: Object.fromEntries(Object.entries(side.eff).filter(([, e]) => e.acc)) }); side.soul = null; }
/** 上场时装上；human 的官方写明对 BOSS 无效。 */
function enter(b, side, first) {
  if (side.heir) { delete side.heir; side.eff.soulHeir = { turns: 2, prio: 2, boost: 2 }; } const mine = side.userId && !side.pet.locked?.trait, soul = mine ? SOULS[side.pet.id] : null; if (mine && !soul) { const auto = read(side.pet.id); if (auto) install(b, side, first, auto); return; } if (!soul || soul.human && b.boss) return;
  const { enter: start, human, ...hooks } = soul; side.eff.soul = hooks; start?.(side, first);
}
module.exports = { SOULS, enter, arrive, leave, read };
