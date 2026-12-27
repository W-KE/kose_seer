'use strict';
/** 任务奖励的发放。奖励是 [道具, 数量] 列表：道具 1 是赛尔豆，3 是积累经验（存在经验分配器里，由玩家分给精灵），5 是钻石，其余进背包。 */
const P = require('./pets.cjs');
/** 经验券：在经验分配器右下角的“兑换经验券”里换成积累经验。400510 是客户端也认的另一种十万券。 */
const TICKETS = { 400063: 100000, 400064: 1000, 400065: 10000, 400510: 100000 }, COINS = 1, EXP = 3, DIAMOND = 5, MAX = 0x7fffffff;
/** 返回合并后的列表，用来给客户端弹提示。 */
function give(p, list) {
  const sum = new Map(); for (const [id, n] of list) sum.set(id, (sum.get(id) || 0) + n);
  for (const [id, n] of sum) if (id === COINS) p.coins = Math.min(MAX, p.coins + n); else if (id === EXP) p.expPool = Math.min(MAX, p.expPool + n); else if (id === DIAMOND) p.diamonds += n; else p.items[id] = (p.items[id] || 0) + n;
  return [...sum];
}
/** 配置表里的“种类, 编号, 数量”。刻印（2）、头像框（8）还没有对应系统，先记在存档的 owed 里，做好后补发。称号（10）由成就按剧情进度认定，见 story.cjs 的 titles。 */
function givePrizes(p, prizes) {
  for (const [kind, id, n = 1] of prizes) if (kind !== 1 && kind !== 10) p.owed[`${kind}_${id}`] = (p.owed[`${kind}_${id}`] || 0) + n;
  return give(p, prizes.filter(v => v[0] === 1).map(([, id, n = 1]) => [id, n]));
}
/** 兑换经验券，返回换得的经验；券不够或经验池装不下时返回 0，什么都不扣。 */
function exchange(p, id, n) {
  const have = p.items[id] || 0, exp = (TICKETS[id] || 0) * n; if (!exp || n > have || p.expPool + exp > MAX) return 0;
  if (n === have) delete p.items[id]; else p.items[id] = have - n; p.expPool += exp; return exp;
}
/** 从分配器给一只精灵加经验，最多加到满级。 */
function feed(p, pet, amount) {
  const n = Math.min(amount, p.expPool, Math.max(0, P.expOf(pet, P.MAX_LEVEL) - pet.exp)); p.expPool -= n; return P.gainExp(pet, n);
}
/** 分配器四个按钮需要的经验：升 1 级、5 级、10 级、直接满级。 */
const steps = pet => [1, 5, 10, P.MAX_LEVEL].map(n => Math.max(0, P.expOf(pet, Math.min(P.MAX_LEVEL, pet.level + n)) - pet.exp));
module.exports = { give, exchange, givePrizes, feed, steps };
