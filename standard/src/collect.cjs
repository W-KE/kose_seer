'use strict';
/** 精灵收集计划（精灵博士派特）：每组凑齐四只指定的精灵领一只，每组只能领一次。名单和奖励取自客户端面板，第一组的奖励是第二只初始精灵，三选一。 */
const P = require('./pets.cjs'), STARTERS = [1, 4, 7];
const GROUPS = {
  1: { need: [10, 16, 22, 33], reward: STARTERS }, 2: { need: [27, 53, 65, 51], reward: [71] }, 3: { need: [83, 89, 145, 178], reward: [275] },
  4: { need: [228, 237, 399, 414], reward: [669] }, 5: { need: [553, 557, 574, 716], reward: [969] }, 6: { need: [491, 738, 764, 805], reward: [1195] },
};
/** 客户端现成提示：“没有完成任务不能领奖品！”“已经领取过奖励！” */
const UNDONE = 10043, TAKEN = 10061;
const taken = (p, group) => !!p.collect?.includes(group);
/** 与客户端面板的判断相同：四只的原形态现在都在背包或仓库里，进化掉的不算。返回结果码或领到的精灵。 */
function claim(p, group, id, catchTime) {
  const g = GROUPS[group]; if (!g || !g.reward.includes(id)) return { code: UNDONE }; if (taken(p, group)) return { code: TAKEN }; const have = new Set([...p.bag, ...p.reserve, ...p.storage].map(x => x.id)); if (!g.need.every(n => have.has(n))) return { code: UNDONE };
  const pet = P.create(id, 1, catchTime()); (p.collect ??= []).push(group); p.storage.push(pet); return { code: 0, pet };
}
module.exports = { STARTERS, GROUPS, UNDONE, TAKEN, taken, claim };
