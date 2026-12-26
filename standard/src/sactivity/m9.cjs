'use strict';
/**
 * 导航探险。步骤、集齐五种通关道具过关、和种类 21 一样（见 m21.cjs），不同的是：
 *   护符换成导航道具，打赢第 N 只按概率掉一种；地图不能选，按导航道具的概率抽；探险打赢三只后按地图的概率得 1 个通关道具。
 * args：[0] 每场战斗几张通行证，[1～25] 五只对手各掉五种导航道具的概率，[26] 抽地图要几张通行证，[27～51] 五种导航道具各去五张地图的概率，
 *   [52] 取消挑战规则要几张通行证，[53] 每通关一次沙漠，沙漠里得后两种道具的概率加几个百分点，[55～79] 五张地图各给五种通关道具的概率，
 *   [80～84] 五种通关道具各要几个，[85] 规则“使用某系精灵战胜”的属性，[86] “最后一击伤害不超过”的数，[87] “暴击次数不小于”的次数。
 * forever：同种类 21，另外位 12～15 挑战规则（0 无、1 属性、2 最后一击、3 暴击），位 24～31 沙漠里后两种道具的概率；面板按它显示。
 * 旷野、绿洲没有挑战规则，沙漠起三条里等概率抽一条，没打成换一条（4399 攻略 202001 欧维帕德、202002 蜜雪儿）。属性看击败对手时场上那只精灵；最后一击看打掉的体力；暴击按有伤害的暴击次数算。打赢但不符合规则不记胜。
 */
const { expedition } = require('./m21.cjs'), P = require('../pets.cjs');
const DRAW = 6, KINDS = 5, DESERT = 3, RULES = 4, TYPE = 1, LAST = 2, CRIT = 3, FULL = 100;
const ITEMS = {
  8: [1720993, 1720995, 1720997, 1720999, 1721001, 1721003, 1720983, 1720985, 1720987, 1720989, 1720991],
  14: [1721149, 1721151, 1721152, 1721153, 1721154, 1721155, 1721139, 1721140, 1721141, 1721142, 1721143],
  18: [1721351, 1721381, 1721382, 1721383, 1721384, 1721385, 1721341, 1721342, 1721343, 1721344, 1721345],
};
/** args 从 from 起的五个数当概率，抽第几个（0～4）。 */
function weighted(c, from) {
  const odds = c.args.slice(from, from + KINDS); let roll = c.random() * odds.reduce((a, b) => a + b, 0);
  const i = odds.findIndex(v => (roll -= v) < 0); return i < 0 ? odds.findLastIndex(v => v > 0) : i;
}
/** 沙漠里得后两种道具的概率。 */
const rare = ({ s, args }) => Math.min(FULL, args[68] + args[69] + args[53] * (s.deserts || 0));
function reward(c) {
  const { s, args, random } = c; if (s.map !== DESERT) return [weighted(c, 50 + KINDS * s.map), 1];
  const chance = rare(c); s.deserts = (s.deserts || 0) + 1;
  if (random() * FULL >= chance) { const from = 50 + KINDS * DESERT, odds = args.slice(from, from + 3); let roll = random() * odds.reduce((a, b) => a + b, 0); return [odds.findIndex(v => (roll -= v) < 0), 1]; }
  return [random() * (args[68] + args[69]) < args[68] ? 3 : 4, 1];
}
function passed({ s, args }, b) {
  if (s.rule === TYPE) return P.pets[b.me.pet.id].type === args[85];
  if (s.rule === LAST) return (b.me.dealt || 0) <= args[86];
  if (s.rule === CRIT) return (b.sactCrits || 0) >= args[87];
  return true;
}
/** 旷野、绿洲没有挑战规则，从沙漠起三条里抽一条。 */
function roll(c) { c.s.rule = c.s.map >= DESERT ? 1 + Math.floor(c.random() * (RULES - 1)) : 0; }
module.exports = expedition({
  cmd: 45764, items: ITEMS, explore: 26, cancel: 52, need: 80,
  drop: (c, i) => weighted(c, 1 + KINDS * i),
  travel: (c, arg) => arg === DRAW ? weighted(c, 27 + KINDS * (c.s.compass - 1)) + 1 : 0,
  begin: roll,
  lost: roll,
  word: c => (c.s.rule || 0) << 12 | rare(c) << 24,
  cancelRule: ({ s }) => { if (!s.rule) return false; s.rule = 0; return true; },
  hooks: ({ s }) => s.rule === CRIT ? { filter: (b, from, n, { crit }) => { if (crit) b.sactCrits = (b.sactCrits || 0) + 1; return n; } } : {},
  passed, reward,
});
