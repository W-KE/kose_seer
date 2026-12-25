'use strict';
/** 培养道具：天赋、性格、学习力、体力上限、特性、降级、还原，以及背包里直接给精灵用的体力活力药剂。道具做什么由官方物品表决定，见 tools/export-data.cjs。 */
const path = require('node:path'), P = require('./pets.cjs'), Traits = require('./traits.cjs'), { generated } = require('./config.cjs');
const items = require(path.join(generated, 'care.json'));
const MAX_DV = 31, MAX_HP_UP = 20;
/** 客户端现成提示，依次是：不能使用药剂、个体已达 31、学习力总和已满、单项学习力已满、只能对非融合精灵使用、已经有特性、没有特性可以重置、要用高于当前星级的药剂、特性不能再升级。 */
const CANNOT = 10538, DV_FULL = 10773, EV_SUM = 11166, EV_FULL = 11167, FUSED = 13045, HAS_TRAIT = 13046, NO_TRAIT = 13047, LOW_STAR = 10564, NO_STAR = 10565;
const die = (n, random) => Math.floor(random() * n);
/** 抽一个与现在不同的，免得白花一个道具。odds 是各项的权重。 */
function pick(list, now, random, odds = list.map(() => 1)) {
  const rest = list.map((v, i) => [v, odds[i]]).filter(([v]) => v !== now); let v = random() * rest.reduce((n, e) => n + e[1], 0);
  return (rest.find(e => (v -= e[1]) < 0) || rest[0])[0];
}
const total = pet => pet.ev.reduce((a, b) => a + b, 0);
const OPS = {
  dv(pet, op, random) { if (pet.dv >= MAX_DV) return DV_FULL; pet.dv = op.to ?? (op.random ? die(MAX_DV + 1, random) : Math.min(MAX_DV, Math.max(0, pet.dv + (op.either && random() < .5 ? -1 : op.add)))); },
  nature(pet, op, random) { if (op.list.length === 1 && op.list[0] === pet.nature) return CANNOT; pet.nature = pick(op.list, pet.nature, random, op.odds); },
  hpUp(pet, op) { const now = pet.hpUp || 0; if (now >= MAX_HP_UP) return CANNOT; pet.hpUp = Math.min(MAX_HP_UP, now + op.add); },
  forget(pet, op) { const all = op.stat === undefined; if (!(all ? total(pet) : pet.ev[op.stat])) return CANNOT; if (all) pet.ev.fill(0); else pet.ev[op.stat] = 0; },
  study(pet, op) { const n = Math.min(op.add, P.MAX_EV - pet.ev[op.stat], P.MAX_EV_SUM - total(pet)); if (pet.ev[op.stat] >= P.MAX_EV) return EV_FULL; if (n <= 0) return EV_SUM; pet.ev[op.stat] += n; },
  /** 直接注满一项；放不下就不用，与客户端的判断一致。 */
  inject(pet, op) { if (pet.ev[op.stat] >= P.MAX_EV) return EV_FULL; if (total(pet) - pet.ev[op.stat] + P.MAX_EV > P.MAX_EV_SUM) return EV_SUM; pet.ev[op.stat] = P.MAX_EV; },
  openTrait(pet, op, random) { if (P.pets[pet.id].fused) return FUSED; if (pet.trait) return HAS_TRAIT; pet.trait = pick(Traits.POOL, 0, random); },
  resetTrait(pet, op, random) { if (P.pets[pet.id].fused) return FUSED; if (!pet.trait) return NO_TRAIT; pet.trait = pick(Traits.POOL, pet.trait, random); },
  setTrait(pet, op) { if (!pet.trait) return NO_TRAIT; if (!Traits.traits[op.trait] || op.trait === pet.trait) return CANNOT; pet.trait = op.trait; },
  star(pet, op) { if (!pet.trait) return NO_TRAIT; const now = Traits.traits[pet.trait].star, star = op.to ?? now + 1; if (now >= Traits.MAX_STAR) return NO_STAR; if (star <= now) return LOW_STAR; const next = Traits.atStar(pet.trait, star); if (!next) return NO_STAR; pet.trait = next; },
  levelDown(pet) { if (pet.level <= 1) return CANNOT; pet.level--; pet.exp = P.expAt(pet.level); },
  /** 官方说明：还原成 1 级、学习力清空、性格和天赋重新随机；客户端确认框还写着“恢复为初始状态”，所以退回最初形态。特性和“永久提升”的体力上限没提到会清掉，保留。 */
  reset(pet, op, random) { while (P.pets[P.pets[pet.id].from]) pet.id = P.pets[pet.id].from; if (pet.form !== pet.id) delete pet.form; delete pet.locked; Object.assign(pet, { level: 1, exp: P.expAt(1), ev: [0, 0, 0, 0, 0, 0], nature: die(25, random), dv: die(MAX_DV + 1, random), moves: P.defaultMoves(pet.id, 1).map(id => ({ id, pp: P.moves[id].pp })) }); },
};
const apply = (pet, op, random = Math.random) => P.keepHp(pet, () => OPS[op.do](pet, op, random)) || 0;
/** 用药：满了就不浪费；倒下的精灵喝体力药剂会醒过来。 */
function drink(pet, { hp, pp }) {
  const max = P.statsOf(pet)[0], room = P.movesOf(pet).some(m => m.pp < P.maxPp(pet, m.id)); if (!(hp && pet.hp < max || pp && room)) return CANNOT;
  pet.hp = Math.min(max, pet.hp + hp); if (pp) for (const m of P.movesOf(pet)) m.pp = Math.min(P.maxPp(pet, m.id), m.pp + pp); return 0;
}
/** 对一只精灵用一个道具，成功返回 0，否则返回客户端有提示的结果码，不改动精灵。 */
function use(pet, item, random = Math.random) { const op = items[item], potion = P.items[item]; if (op && OPS[op.do]) return apply(pet, op, random); return potion ? drink(pet, potion) : CANNOT; }
/** 全能性格转化剂：玩家自己选。 */
const setNature = (pet, item, nature) => items[item]?.do !== 'chooseNature' || !P.natures[nature] ? CANNOT : apply(pet, { do: 'nature', list: [nature] });
/** 学习力注入剂的命令不带道具编号，按能力和是否全能找玩家拥有的那一种。 */
const injector = (bag, stat, any) => +(Object.keys(items).find(id => bag[id] > 0 && (any ? items[id].do === 'chooseInject' : items[id].do === 'inject' && items[id].stat === stat)) || 0);
const inject = (pet, stat) => stat >= 0 && stat < 6 ? apply(pet, { do: 'inject', stat }) : CANNOT;
const usable = id => !!items[id];
module.exports = { items, use, setNature, injector, inject, usable, MAX_HP_UP, CANNOT, DV_FULL, EV_SUM, EV_FULL, FUSED, HAS_TRAIT, NO_TRAIT, LOW_STAR, NO_STAR };
