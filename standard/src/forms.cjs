'use strict';
/** 形态固定、还原胶囊。只改变显示：精灵照常升级进化，客户端按捕捉时间把它画成固定的形态。 */
const P = require('./pets.cjs');
const FIX = 300152, FREE = 300153;
/** 客户端现成提示：“你的物品数量不够”“无法对终极形态的精灵使用形态固定胶囊”“非法的形态ID”。 */
const NO_ITEM = 14281, FINAL = 14286, BAD_FORM = 14287;
const canEvolve = id => { const c = P.pets[id]; return !!(c.to || P.evolutions[c.evolveFlag]?.length); };
/** form 为 0 是还原，否则是要固定的形态，只能是现在的形态。成功返回 0。 */
function set(pet, form, bag) {
  const item = form ? FIX : FREE; if (!bag[item]) return NO_ITEM;
  if (form ? form !== pet.id || pet.form === form : !pet.form) return BAD_FORM; if (form && !canEvolve(form)) return FINAL;
  bag[item]--; if (form) pet.form = form; else delete pet.form; return 0;
}
module.exports = { FIX, FREE, NO_ITEM, FINAL, BAD_FORM, set };
