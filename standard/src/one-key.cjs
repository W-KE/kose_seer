'use strict';
/**
 * 一键超级极品（客户端面板 PetOneKeyPanel_201410，命令 43138）。
 * 付费时面板先用钻石买若干个“新一键极品单价”（商品 241554，见 shop.cjs），再发命令；单价个数、默认性格和学习力都照面板里的常量。
 */
const P = require('./pets.cjs'), Traits = require('./traits.cjs'), Care = require('./care.cjs'), { NO_DIAMONDS } = require('./shop.cjs');
const MID = 1702426, FREE_CHANCE = 1400307;
/** 勾选项按位传：等级、天赋、体力上限、学习力、性格、特性；第 6 位用免费次数，第 7 位付费。 */
const LEVEL = 1, DV = 2, HP = 4, STUDY = 8, NATURE = 16, TRAIT = 32, FREE = 64, PAID = 128;
/** 每项要几个单价（每个 10 钻石），顺序同上。 */
const UNITS = [6, 15, 8, 15, 15, 3];
/** 性格传 25 表示没自己选。 */
const AUTO = 25;
/** 这两只的体力上限能提到 32，其余是 20。 */
const HP_CAP = { 2873: 32, 3311: 32 };
/** 按精灵的 CharacterAttrParam 给的默认配法：[性格, 学习力满的两项]（体力 0、攻击 1、防御 2、特攻 3、特防 4、速度 5）。 */
const DEFAULTS = [[1, 1, 5], [1, 1, 0], [7, 0, 2], [7, 2, 4], [8, 3, 5], [1, 3, 0], [15, 0, 4]];
/** 双防型按当前两项防御挑性格：防御不高于特防用狂妄，否则悠闲。 */
function defaults(pet) {
  const style = P.pets[pet.id].style, row = DEFAULTS[style]; if (!row) return null; const [nature, a, b] = row, stats = P.statsOf(pet);
  return { nature: style === 3 && stats[2] <= stats[4] ? 15 : nature, ev: [0, 1, 2, 3, 4, 5].map(i => i === a || i === b ? P.MAX_EV : 0) };
}
/** 成功返回 0 并改好精灵、扣掉次数或单价；否则返回结果码，什么都不动。 */
function apply(player, pet, bits, nature, ev, random = Math.random) {
  const chosen = bits & 63, free = !!(bits & FREE), paid = !!(bits & PAID);
  if (!pet || !chosen || bits >= 256 || free === paid) return Care.CANNOT;
  const cost = UNITS.reduce((n, units, i) => n + (chosen >> i & 1) * units, 0), own = id => player.items[id] || 0;
  if (free && !own(FREE_CHANCE)) return Care.CANNOT; if (paid && own(MID) < cost) return NO_DIAMONDS;
  const auto = defaults(pet), custom = ev.some(n => n);
  if (chosen & NATURE && (nature === AUTO ? !auto : !P.natures[nature])) return Care.CANNOT;
  if (chosen & STUDY && (custom ? ev.length !== 6 || ev.some(n => n > P.MAX_EV) || ev.reduce((a, b) => a + b, 0) !== P.MAX_EV_SUM : !auto)) return Care.CANNOT;
  if (chosen & TRAIT && P.pets[pet.id].fused) return Care.FUSED;
  // 升级放在最前（可能进化）；gainExp 自己按体力上限的变化补体力，不能再套在下面的 keepHp 里
  if (chosen & LEVEL && pet.level < P.MAX_LEVEL) P.gainExp(pet, P.expOf(pet, P.MAX_LEVEL) - P.expOf(pet));
  P.keepHp(pet, () => {
    if (chosen & DV) pet.dv = 31;
    if (chosen & HP) pet.hpUp = Math.max(pet.hpUp || 0, HP_CAP[pet.id] || Care.MAX_HP_UP);
    if (chosen & STUDY) pet.ev = custom ? [...ev] : auto.ev;
    if (chosen & NATURE) pet.nature = nature === AUTO ? auto.nature : nature;
    if (chosen & TRAIT) { const rest = Traits.POOL.filter(id => id !== pet.trait); pet.trait = rest[Math.floor(random() * rest.length)]; }
  });
  if (free) player.items[FREE_CHANCE]--; else player.items[MID] -= cost;
  return 0;
}
module.exports = { apply, MID, FREE_CHANCE, UNITS, AUTO, LEVEL, DV, HP, STUDY, NATURE, TRAIT, FREE, PAID };
