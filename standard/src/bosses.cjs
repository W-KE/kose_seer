'use strict';
/**
 * 赛尔先锋队的 BOSS。客户端只发“编号”，是哪只由玩家所在地图和编号决定，数据在 data/bosses.json。
 * rules：lives 倒下后还能复活几次；immune 免疫的异常（true 为全部，下标见 effects.cjs）；noDrop 能力不会下降；stages 出场时的能力变化；
 *   thorns 受到物理攻击时让对方陷入异常；critBelow / rush 体力低于百分之几时必定致命一击 / 必定先出手且只用攻击技能；priority 先制；dodge 闪避几率；
 *   regen 每回合回复；freePp 技能次数无限；neutral 不受属性克制影响；order 只有按这个属性顺序轮流攻击才有伤害；noEqualize、noPercent 对“同生共死”、按比例扣体力的技能免疫；
 *   restore 回合结束时体力低于这个数就回满；wane 连着两回合打中时后一次伤害除以几；reflect 受到伤害的几分之一弹给对方；afflict 打中对方时附加异常。
 */
const P = require('./pets.cjs'), { bosses } = require('../data/bosses.json');
/** 客户端现成提示：“场景中不存在这个BOSS！”；任务状态 3 为已完成，先锋队面板据此显示已战胜。 */
const NONE = 10420, COMPLETE = 3;
const find = (map, region) => bosses.find(b => b.map === map && b.regions.includes(region));
const create = b => P.create(b.pet, b.level, 0, { dv: 31, nature: b.nature || 0, moves: b.moves.map(id => ({ id, pp: P.moves[id].pp })) });
/** 记下战胜；返回是不是第一次。 */
function beaten(player, b) { if (!b.task || player.tasks[b.task] === COMPLETE) return false; player.tasks[b.task] = COMPLETE; if (b.essence && !b.recruit) player.items[b.essence] = (player.items[b.essence] || 0) + 1; return true; }
module.exports = { bosses, NONE, COMPLETE, find, create, beaten };
