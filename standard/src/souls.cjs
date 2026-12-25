'use strict';
/**
 * 魂印（专属特性）。官方两千多条，一只一个样，数据表里只有给玩家看的说明文字；这里只做目前能得到的精灵，逐只照说明写，其余的没有作用。
 * 升级后更强的版本和“组合加成”需要的活动都没有，一律按最初的、未激活的算。只给玩家一方：官方的对手按关卡表单独配置。
 * enter 上场时执行（first 为本场第一次上场）；begin 每回合开始时执行；其余是持续效果，触发点与 effects.cjs 用的相同。
 */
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
/** 上场时装上；human 的官方写明对 BOSS 无效。 */
function enter(b, side, first) {
  if (side.heir) { delete side.heir; side.eff.soulHeir = { turns: 2, prio: 2, boost: 2 }; } const soul = side.userId && !side.pet.locked?.trait ? SOULS[side.pet.id] : null; if (!soul || soul.human && b.boss) return;
  const { enter: start, human, ...hooks } = soul; side.eff.soul = hooks; start?.(side, first);
}
module.exports = { SOULS, enter };
