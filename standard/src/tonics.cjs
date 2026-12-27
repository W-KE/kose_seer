'use strict';
/** 对战外给精灵用的道具：升级秘药和能量珠。数值全部来自官方物品表与效果表。 */
const path = require('node:path'), P = require('./pets.cjs'), { generated } = require('./config.cjs');
/** levels：道具 → { add 升几级 } 或 { to 升到几级 }；beads：道具 → { icon, times 可用场数, eid 效果编号, args, stat 能力下标 }。 */
const { levels, beads } = require(path.join(generated, 'tonics.json'));
/** 客户端现成提示：“你的精灵已经100级了哦”“不能使用药剂”。 */
const MAXED = 11051, CANNOT = 10538;
const EID = { STAT: 26, CRIT: 30, CALM: 47, GUARD: 203 };
/** 升级后保留本级已有的经验。成功返回 0。 */
function levelUp(pet, item) {
  const t = levels[item]; if (!t) return CANNOT; if (pet.level >= P.MAX_LEVEL) return MAXED;
  const level = Math.min(P.MAX_LEVEL, t.to || pet.level + t.add); if (level <= pet.level) return CANNOT;
  while (pet.level < level) P.gainExp(pet, P.expOf(pet, pet.level + 1) - P.expOf(pet)); return 0;
}
/** 作用相同的能量珠互相替换，不叠加；不同的可以同时生效。与怀旧版一致。 */
const kind = item => `${beads[item].eid}:${beads[item].stat ?? ''}`;
function feed(pet, item) {
  if (!beads[item]) return CANNOT; pet.beads = [...(pet.beads || []).filter(b => kind(b.item) !== kind(item)), { item, left: beads[item].times }]; return 0;
}
/** 每场对战上过场的精灵扣一次，不论输赢或撤退。 */
function spend(pet) { if (!pet.beads) return; for (const b of pet.beads) b.left--; pet.beads = pet.beads.filter(b => b.left > 0); if (!pet.beads.length) delete pet.beads; }
/** 对战加成：能力值、暴击（十六分之几）、双方伤害减少 %、受到伤害减少 %。 */
function bonus(pet) {
  const out = { stats: [0, 0, 0, 0, 0, 0], crit: 0, calm: 0, guard: 0 };
  for (const { item } of pet.beads || []) {
    const { eid, args, stat } = beads[item];
    if (eid === EID.STAT) out.stats[stat] += args[1]; else if (eid === EID.CRIT) out.crit += args[0]; else if (eid === EID.CALM) out.calm = args[0]; else if (eid === EID.GUARD) out.guard = args[1];
  }
  return out;
}
module.exports = { levels, beads, MAXED, CANNOT, levelUp, feed, spend, bonus };
