'use strict';
/**
 * 技能附加效果。编号、参数含义取自官方 effectInfo.xml 与 RobotCoreDLL 的 Effect_N；异常状态说明取自 EffectDesXmlInfo.xml。
 * power 在算伤害前执行，用来改威力、倍率；after 在命中后执行。没列在这里的效果会记入 Battle.missing。
 *
 * c = { b 对战, self, foe, id 技能编号, m 技能, first 是否先出手, power, mult, flat 附加固定伤害, crit 致命一击加成(1/16), damage 实际伤害 }
 */
const P = require('./pets.cjs');
/** 异常状态编号，与客户端 AttackValue.status 的下标一致。 */
const S = { PARALYSIS: 0, POISON: 1, BURN: 2, LEECHING: 3, LEECHED: 4, FROSTBITE: 5, FEAR: 6, FATIGUE: 7, SLEEP: 8 };
const CONTROL = [S.PARALYSIS, S.FEAR, S.FATIGUE, S.SLEEP, 9, 15, 19, 22, 23, 27, 39, 40, 41], WEAKEN = [S.POISON, S.BURN, S.FROSTBITE], STATUS_COUNT = 45;
/** 2020 年以后的状态，规则见官方 EffectDesXmlInfo.xml；ATTACHED 是附属类，可以和别的异常并存。狂信没有信仰对象可查，一律按无法行动算；魇昧只做了无法切换。 */
const RARE = { WARD: 12, RAGE: 14, SUBMIT: 31, STUCK: 32, STARGIFT: 33, STARWISE: 34, OVERCLOCK: 35, BOIL: 36, TEMPER: 37, REDEEM: 38, THUNDER: 42, FREEZING: 43, NIGHTMARE: 44 }, ATTACHED = [12, 14, 33, 34, 35, 37, 38, 42, 43], ROOTS = [19, 32, 44];
/** 其余弱化类异常：混乱、衰弱、流血、失明、失神、沉默。 */
const CONFUSED = 10, FAINT = 11, BLEEDING = 16, BLIND = 20, DAZED = 29, SILENT = 30, CURSE = 23, HEX = { FLAME: 24, DOOM: 25, FRAIL: 26 }, BOUND = 28, TINDER = 13, LESSER = [CONFUSED, FAINT, BLEEDING, BLIND, DAZED, SILENT, BOUND, TINDER, 31, 32, 36, 44, ...Object.values(HEX)];
/** 异常到期后变成什么：[异常, 能力, 回合]。冰封、焚烬、感染、诅咒（随机变成烈焰、致命、虚弱诅咒之一）。 */
const TURN_INTO = { 15: [S.FROSTBITE, [4]], 22: [S.BURN, [5]], 27: [S.POISON, [0, 2]], [CURSE]: [null, []], 35: [19, [], 2], 39: [DAZED, []], 40: [SILENT, [], 2], 43: [15, [], 3] };
const GRASS = 1, FIRE = 3, ELECTRIC = 5, MALE = 1, FEMALE = 2;
const max = s => s.stats[0], gender = s => P.pets[s.pet.id].gender, has = (s, i) => s.status[i] > 0;
/** 对“之后”的出手生效，本回合不算。 */
const next = n => n + 1;
/** 对对手的出手生效：先出手包含本回合，后出手从下回合起算。 */
const during = (c, n) => c.first ? n : n + 1;
const status = i => ({ after: (c, [p]) => { if (c.b.roll(p)) c.b.inflict(c.foe, i); } });
/** 受到物理攻击时让攻击方陷入异常。 */
const thorns = i => ({ after: (c, [n, p]) => { c.self.eff['thorns' + i] = { turns: during(c, n), status: i, chance: p }; } });
const guard = (key, value = () => ({})) => ({ after: (c, a) => { c.self.eff[key] = { turns: during(c, a[0]), ...value(a) }; } });
const buff = (key, value = () => ({})) => ({ after: (c, a) => { c.self.eff[key] = { turns: next(a[0]), ...value(a) }; } });
const double = when => ({ power: (c, a) => { if (when(c, a)) c.power *= 2; } });
const EFFECTS = {
  1: { after: c => c.b.heal(c.self, c.damage / 2) },
  2: double(c => c.foe.pet.hp * 2 < max(c.foe)),
  3: { after: c => { c.self.stages = c.self.stages.map(v => Math.max(0, v)); } },
  4: { after: (c, [i, p, n]) => { if (c.b.roll(p)) c.b.shift(c.self, i, n); } },
  5: { after: (c, [i, p, n]) => { if (c.b.roll(p)) c.b.shift(c.foe, i, n); } },
  6: { after: (c, [n]) => c.b.lose(c.self, c.damage / n) },
  7: { power: c => { const d = c.foe.pet.hp - c.self.pet.hp; if (d > 0 && !c.foe.rules.noEqualize) c.exact = d; else c.fail = true; } },
  8: { power: c => { c.spare = true; } },
  // 实测的上限是“面板威力 + top”，见哔哩哔哩专栏 opus/638053156103651361
  9: { power: (c, [step, top]) => { c.power += Math.min(top, step * c.streak); } },
  10: status(S.PARALYSIS), 11: status(S.POISON), 12: status(S.BURN), 14: status(S.FROSTBITE), 15: status(S.FEAR), 16: status(S.SLEEP),
  13: { after: (c, [n]) => { if (!c.b.typeParts(c.foe).includes(GRASS) && c.b.inflict(c.foe, S.LEECHED, n)) c.self.status[S.LEECHING] = n; } },
  20: { after: (c, [p, n]) => { if (c.b.roll(p)) c.b.inflict(c.self, S.FATIGUE, n); } },
  21: { after: (c, [a, b, n]) => { c.self.eff.reflect = { turns: during(c, c.b.between(a, b)), part: n }; } },
  28: { after: (c, [n]) => { if (!c.foe.rules.noPercent) c.b.lose(c.foe, max(c.foe) / n); } },
  29: { power: (c, [n]) => { c.flat += n; } },
  30: double(c => !c.first),
  31: { power: (c, [a, b]) => { c.times = c.b.between(a, b); } },
  32: buff('crit'),
  /* —— 刻印宝石专用的效果 —— */
  543: { power: (c, [n]) => { c.crit += n; } }, 1703: { after: (c, [p]) => { if (c.b.roll(p)) c.self.slot.pp++; } }, 1528: { after: (c, [n]) => c.b.lose(c.foe, n) },
  1705: { after: (c, [p]) => { if (c.b.roll(p)) for (const m of P.movesOf(c.self.pet)) m.pp = Math.min(P.maxPp(c.self.pet, m.id), m.pp + 1); } },
  34: { power: (c, [n]) => { if (c.self.taken) c.flat += c.self.taken * n; else c.fail = true; } },
  // 只看对手与这一击对应的攻击和防御等级，没有上限，出处同上
  35: { power: c => { const i = c.m.category === 2 ? 2 : 0; c.power += 20 * (Math.max(0, c.foe.stages[i]) + Math.max(0, c.foe.stages[i + 1])); } },
  37: { power: (c, [n, k]) => { if (c.self.pet.hp * n < max(c.self)) c.power *= k; } },
  38: { after: (c, [n]) => { c.foe.stats[0] = Math.max(1, max(c.foe) - n); c.foe.pet.hp = Math.min(c.foe.pet.hp, max(c.foe)); } },
  39: { after: (c, [p, n]) => { if (c.b.roll(p)) for (const m of P.movesOf(c.foe.pet)) m.pp = Math.max(0, m.pp - n); } },
  40: double(c => c.first),
  41: { after: (c, [a, b]) => { c.self.eff.fireGuard = { turns: during(c, c.b.between(a, b)) }; } },
  42: { after: (c, [a, b]) => { c.self.eff['type' + ELECTRIC] = { turns: next(c.b.between(a, b)), type: ELECTRIC, rate: 2 }; } },
  43: { after: (c, [n]) => c.b.heal(c.self, max(c.self) / n) },
  44: guard('specialGuard'), 50: guard('physicalGuard'), 45: guard('copyDefence'), 51: buff('copyAttack'),
  46: { after: (c, [n]) => { c.self.eff.block = { count: n }; } },
  47: guard('noDrop'), 48: guard('noStatus'),
  49: { after: (c, [n]) => { c.self.eff.shield = { hp: n }; } },
  52: guard('firstStrike'), 53: buff('attackRate', a => ({ rate: a[1] })), 54: guard('foeRate', a => ({ rate: 1 / a[1] })),
  56: { after: (c, [n]) => { c.self.eff.type = { turns: during(c, n), type: c.b.typeOf(c.foe) }; } },
  57: { after: (c, [n, k]) => { c.self.eff.regenPart = { turns: n, part: k }; } },
  58: buff('sureCrit'),
  59: { after: (c, stats) => { c.b.lose(c.self, c.self.pet.hp); c.self.gift = stats; } },
  60: { after: (c, [n, k]) => { c.foe.eff.bleed = { turns: n, amount: k, bad: true }; } },
  61: { power: c => { c.power = c.b.between(50, 150); } },
  63: { after: c => { c.self.stages.forEach((v, i) => { if (v < 0) { c.b.shift(c.foe, i, v); c.self.stages[i] = 0; } }); } },
  64: { power: c => { if (WEAKEN.some(i => has(c.self, i))) { c.power *= 2; c.ignoreBurn = true; } } },
  65: { after: (c, [n, type, rate]) => { c.self.eff['type' + type] = { turns: next(n), type, rate }; } },
  66: { after: (c, [n]) => { if (c.foe.pet.hp <= 0) c.b.heal(c.self, max(c.self) / n); } },
  67: { after: (c, [n]) => { if (c.foe.pet.hp <= 0) c.foe.maxCut = n; } },
  68: guard('endure'),
  76: { after: (c, [p, n, k]) => { if (c.b.roll(p)) c.foe.eff.bleed = { turns: n, amount: k, bad: true }; } },
  77: { after: (c, [n, k]) => { c.self.eff.regen = { turns: n, amount: k }; } },
  81: buff('sureHit'),
  82: { power: c => { const g = gender(c.foe); if (g === MALE) c.mult *= 2; else if (g === FEMALE) c.mult /= 2; } },
  83: { after: c => { const g = gender(c.self); if (g === MALE) c.self.eff.haste = { turns: next(2) }; else if (g === FEMALE) c.self.eff.sureCrit = { turns: next(2) }; } },
  84: thorns(S.PARALYSIS), 92: thorns(S.FROSTBITE), 108: thorns(S.BURN), 146: thorns(S.POISON),
  88: { power: (c, [p, k]) => { if (c.b.roll(p)) c.mult *= k; } },
  89: { after: (c, [n, k]) => { c.self.eff.lifesteal = { turns: n, part: k }; } },
  93: { power: (c, [p, n]) => { if (c.b.roll(p)) c.flat += n; } },
  95: { power: (c, [n]) => { if (has(c.foe, S.SLEEP)) c.crit += n; } },
  96: double(c => has(c.foe, S.BURN)), 102: double(c => has(c.foe, S.PARALYSIS)),
  105: { after: (c, [n]) => c.b.heal(c.self, c.damage / n) },
  129: double((c, [g]) => gender(c.foe) === g),
  130: { power: (c, [g, n]) => { if (gender(c.foe) === g) c.flat += n; } },
  131: { after: (c, [g]) => { if (c.first && gender(c.foe) === g) c.self.eff.immune = { turns: 1 }; } },
  133: { power: (c, [n]) => { if (has(c.foe, S.BURN)) c.flat += n; } },
  145: { after: (c, [n]) => { if (has(c.foe, S.POISON)) c.b.heal(c.self, max(c.self) / n); } },
  /** 只在组队对战里有意义，单打的回复由同一技能的 43 负责。 */
  201: {},
  402: { power: (c, [n]) => { if (!c.first) c.flat += n; } },
};
/** 宝石效果，编号按等级连着排：增加威力；微弱时有几率按普通算；自己、对手体力低于某个数时先制 +1（这两组等级越高编号越小）。 */
[1, 4, 7, 10, 14, 17, 20, 24, 27, 30].forEach((n, i) => { EFFECTS[1402 + i] = { power: c => { c.plus += n; } }; });
for (let i = 0; i < 5; i++) {
  EFFECTS[1712 + i] = { power: c => { c.plain = c.b.roll(5 * i + 5); } }; EFFECTS[1912 + i] = { prio: (b, self) => +(self.pet.hp < 150 - 30 * i) }; EFFECTS[1917 + i] = { prio: (b, self, foe) => +(foe.pet.hp < 150 - 30 * i) };
}
const more = require('./effects-more.cjs')({ P, S, CONTROL, WEAKEN, LESSER, ATTACHED }), text = require('./effect-text.cjs')({ P, S, kit: more.kit });
Object.assign(EFFECTS, more.table);
EFFECTS[33] = { after: c => { more.kit.dispel(c.b, c.foe); } };
/** 某个效果怎么生效：先看手写的，再按说明文字；都没有返回 null。 */
const effectOf = (id, args) => EFFECTS[id] || text.compile(id, args);
module.exports = { RARE, ATTACHED, ROOTS, EFFECTS, effectOf, text, LESSER, TURN_INTO, CURSE, HEX, BOUND, TINDER, CONFUSED, FAINT, BLEEDING, BLIND, DAZED, SILENT, S, CONTROL, WEAKEN, STATUS_COUNT, FIRE };
