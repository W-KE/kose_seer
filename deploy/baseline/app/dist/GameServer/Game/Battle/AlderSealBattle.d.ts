/**
 * 光明异能王·奥尔德：六重试炼与真身五条命
 *
 * 官方规则（7k7k 2013-01-06 / 4399 攻略）：
 * - 力量试炼：80级，2000体力，天生攻击/特攻+2、必定先制，强化无法清除。
 * - 智慧试炼：10000体力，频繁使用圣洁光芒偷取强化。
 * - 勇气试炼：10000体力，受到的伤害被压低（单次约100）。
 * - 正义试炼：10000体力，技能会让挑战者不断陷入异常状态。
 * - 仁慈试炼：10000体力，攻击造成多少伤害就回复多少体力。
 * - 坚韧试炼：10000体力，每回合回复500体力，会偷强化、使用圣者之心。
 * - 真身：五条命，2000 / 8000 / 20000 / 12000 / 50000。
 *   第一条命攻击+2且必定先手；第二条命偷强化；第三条命每回合附加异常；
 *   第四条命PP无限且造成伤害回血；第五条命PP无限、每次出招消耗2倍PP、
 *   偷强化并免疫瞬杀。
 *
 * 本模块只作用于 668 号地图（异能部落）的 1-7 号挑战，不影响其他Boss。
 */
export declare function InitAlder(battle: any): void;
/** 对奥尔德造成的伤害修正（勇气试炼压低单次伤害）。 */
export declare function ModifyAlderDamage(battle: any, defender: any, damage: number): number;
/** 真身或多命Boss体力归零后的换命处理。 */
export declare function ResolveAlderSurvival(battle: any, boss: any): void;
/** 回合开始：正义试炼与真身第三条命附加异常。 */
export declare function OnTurnStart(battle: any): void;
/** 奥尔德对玩家造成伤害后：仁慈试炼与真身第四条命按伤害回血。 */
export declare function OnDamageApplied(battle: any, attacker: any, defender: any, damage: number): void;
/** 力量试炼：能力提升无法被消除。 */
export declare function IsStatClearImmune(pet: any): boolean;
/** 真身第五条命免疫瞬杀。 */
export declare function IsInstantKillImmune(pet: any): boolean;
/** 真身第五条命：每次出招消耗2倍PP。 */
export declare function PPCostMultiplier(battle: any): number;
/** 回合结束：坚韧试炼每回合回复500。 */
export declare function HealAlder(battle: any): void;
//# sourceMappingURL=AlderSealBattle.d.ts.map