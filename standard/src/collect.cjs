'use strict';
/** 精灵收集计划（精灵博士派特）：每组凑齐四只指定的精灵领一只，每组只能领一次。名单和奖励取自客户端面板，第一组的奖励是第二只初始精灵，三选一。
 * 例外（自定）：第一组能领两次。第三只初始精灵官方要打玩家对战，老版本的第一只来自新手剧情，现在的剧情送的是另一套，这两条都走不到，所以在这里补一次。 */
const P = require('./pets.cjs'), STARTERS = [1, 4, 7];
const GROUPS = {
  1: { need: [10, 16, 22, 33], reward: STARTERS }, 2: { need: [27, 53, 65, 51], reward: [71] }, 3: { need: [83, 89, 145, 178], reward: [275] },
  4: { need: [228, 237, 399, 414], reward: [669] }, 5: { need: [553, 557, 574, 716], reward: [969] }, 6: { need: [491, 738, 764, 805], reward: [1195] },
};
/** 客户端现成提示：“没有完成任务不能领奖品！”“已经领取过奖励！” */
const UNDONE = 10043, TAKEN = 10061;
/** 这组领够了没有：面板打开时问的就是这个。第一组两次，其余一次。 */
const taken = (p, group) => (p.collect?.filter(g => g === group).length || 0) >= (group === 1 ? 2 : 1);
/** 与客户端面板的判断相同：四只的原形态现在都在背包或仓库里，进化掉的不算。返回结果码或领到的精灵。 */
function claim(p, group, id, catchTime) {
  const g = GROUPS[group]; if (!g || !g.reward.includes(id)) return { code: UNDONE }; if (taken(p, group) || group === 1 && p.collectFirst === id) return { code: TAKEN }; /* 第二次要选另一只 */ const have = new Set([...p.bag, ...p.reserve, ...p.storage].map(x => x.id)); if (!g.need.every(n => have.has(n))) return { code: UNDONE };
  const pet = P.create(id, 1, catchTime()); (p.collect ??= []).push(group); if (group === 1) p.collectFirst ??= id; p.storage.push(pet); return { code: 0, pet };
}
module.exports = { STARTERS, GROUPS, UNDONE, TAKEN, taken, claim };
