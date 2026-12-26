'use strict';
/**
 * 种树：打首领拿种子，播种后用两种培育道具把两项能量加到 100，长出果子，按这棵树的规则战胜首领后采摘；果子可以按价换通关道具，通关道具集齐过关。
 * args：[0]、[1] 每天几场（面板两处读同一个计数，所有战斗共用），[2]、[3] 灌溉、浇水各消耗几个培育道具，[4～7] 两项能量每次加多少的下限和上限，
 * [12] 通关道具要几个，[13] 最后一击的技能属性，[14] 几回合内，[15] 击败时体力不超过多少，[17]、[18] 一场培育战给几个道具的下限和上限，[19] 一棵树最多几个果子（长出 1 到这么多个，4399 攻略 202001 混沌·阿内斯），
 * [20] 打赢商人降价的几率（百分比），[21～23] 降价 0～2 次时几个果子换一个通关道具，换完降价从头算（同一攻略）。
 * forever：[0] 第 0 字节树的状态（0 没播种、1 生长、2 结果），第 1、2 字节两项能量；[1] 低 16 位通关道具数、高 16 位果子数；
 * [2] 三个果子的种类（各 4 位，1 直接是通关道具）、第 12～15 位果子个数、第 16～27 位三个果子的状态（0 要打、1 可采、2 已采）、第 28～31 位规则（1～3）；
 * [3] 第 0 字节商人降价次数，第 16、17 位两个培育对手打赢过。
 * 操作：17 参数 1 打种子；18 参数 1 播种、2 灌溉、3 浇水；19 打第几个果子（0～2）；20 采第几个果子；21 参数 1 打商人、2 兑换；22 参数 1、2 打培育对手。付钱的（一键、直接过关、直接买）不做。
 * 自定的部分：果子直接是通关道具的几率（TREASURE）；两个培育对手各给自己那种道具，两个都打赢过后重新开放；树的规则在三条里随机，背包里没有那个属性的攻击技能时不出属性那条，
 * 每打完一场果子战重新抽（免得卡在一条过不了的规则上）；商人“打跑了”只当作什么也没发生；对手强度。
 */
const P = require('../pets.cjs'), { NO_ITEM, LIMIT, UNMET } = require('../sactivity-codes.cjs');
const SEED = 17, TREE = 18, GUARD = 19, PICK = 20, TRADE = 21, TRAIN = 22, FULL = 100, TREASURE = 0.35, GROWING = 1, RIPE = 2;
/** [种子, 两种培育道具, 通关道具, 果子]，取自客户端活动配置。 */
const ITEMS = { 7: [1720969, 1720970, 1720972, 1720966, 1720968], 13: [1721112, 1721113, 1721115, 1721110, 1721119], 23: [1721514, 1721515, 1721516, 1721512, 1721519] };
const between = (c, low, high) => low + Math.floor(c.random() * (high - low + 1));
const stock = s => s.got || [0, 0];
function gain(c, i, n) { const g = c.s.got = [...stock(c.s)]; g[i] += n; if (g[0] >= c.args[12]) c.pass(); }
/** 抽这棵树的规则。 */
function rule(c) {
  const typed = c.p.bag.some(pet => P.movesOf(pet).some(m => P.moves[m.id].type === c.args[13] && P.moves[m.id].category !== 4)), list = typed ? [1, 2, 3] : [2, 3];
  c.s.rule = list[Math.floor(c.random() * list.length)];
}
const PASSED = [(c, b) => b.finisher === c.args[13], (c, b) => b.round <= c.args[14], (c, b) => b.me.pet.hp <= c.args[15]];
/** 记下最后一击的属性。 */
const hooks = () => ({ filter: (b, from, n, { m }) => { b.finisher = n >= from.pet.hp ? m.type : null; return n; } });
function forever({ s }) {
  const fruit = s.fruit || [], [a, b] = stock(s);
  const tree = fruit.reduce((word, f, i) => word | f.kind << 4 * i | f.state << 4 * (i + 4), fruit.length << 12 | (s.rule || 0) << 28);
  return [((s.state || 0) | (s.light || 0) << 8 | (s.water || 0) << 16) >>> 0, (a | b << 16) >>> 0, tree >>> 0, ((s.level || 0) | (s.trained || 0) << 16) >>> 0];
}
function fight(c, pet, tier, tag, more) {
  if (c.used() >= c.args[0]) return { code: LIMIT };
  return { fight: { pet, tier, tag, started: () => c.use(), ...more } };
}
function tend(c, arg) {
  const { s, p, args } = c, ids = ITEMS[c.id], spend = (id, n) => { if ((p.items[id] || 0) < n) return false; p.items[id] -= n; return true; };
  if (arg === 1) { if (s.state) return { code: UNMET }; if (!spend(ids[0], 1)) return { code: NO_ITEM }; s.state = GROWING; s.light = s.water = 0; return; }
  const key = { 2: 'light', 3: 'water' }[arg]; if (!key || s.state !== GROWING || s[key] >= FULL) return { code: UNMET }; if (!spend(ids[arg - 1], args[arg])) return { code: NO_ITEM };
  s[key] = Math.min(FULL, s[key] + between(c, args[2 * arg], args[2 * arg + 1]));
  if (s.light >= FULL && s.water >= FULL) { s.state = RIPE; s.fruit = Array.from({ length: between(c, 1, args[19]) }, () => ({ kind: c.random() < TREASURE ? 1 : 0, state: 0 })); rule(c); }
}
function op(c, what, arg) {
  const { s, t, args } = c, fruit = s.state === RIPE ? s.fruit[arg] : undefined;
  if (what === SEED && arg === 1) return s.state ? { code: UNMET } : fight(c, t.bosses[0], 'chase', { seed: true }, { soften: 1.5 });
  if (what === TREE) return tend(c, arg);
  if (what === GUARD) return fruit?.state !== 0 ? { code: UNMET } : fight(c, t.bosses[0], 'solo', { fruit: arg }, { soften: 0.7, hooks: hooks() });
  if (what === PICK) {
    if (fruit?.state !== 1) return { code: UNMET }; fruit.state = 2; gain(c, fruit.kind ? 0 : 1, 1); if (s.fruit.every(f => f.state === 2)) for (const k of ['state', 'light', 'water', 'fruit', 'rule']) delete s[k]; return;
  }
  if (what === TRADE && arg === 1) return (s.level || 0) >= 2 ? { code: UNMET } : fight(c, t.bosses[3], 'escape', { merchant: true });
  if (what === TRADE && arg === 2) { const price = args[21 + (s.level || 0)]; if (stock(s)[1] < price) return { code: NO_ITEM }; gain(c, 1, -price); gain(c, 0, 1); delete s.level; return; }
  if (what !== TRAIN || !(arg === 1 || arg === 2) || (s.trained || 0) >> arg - 1 & 1) return { code: UNMET };
  return fight(c, t.bosses[arg], 'chase', { train: arg }, { soften: 1.5 });
}
function ended(c, won, battle, tag) {
  const { s, args } = c, ids = ITEMS[c.id];
  if (tag.fruit !== undefined) { const f = s.fruit?.[tag.fruit]; if (won && f && PASSED[s.rule - 1](c, battle)) f.state = 1; if (f) rule(c); return; }
  if (!won) return;
  if (tag.seed) return [[ids[0], 1]];
  if (tag.merchant) { if (c.random() * 100 < args[20]) s.level = Math.min(2, (s.level || 0) + 1); return; }
  s.trained = (s.trained || 0) | 1 << tag.train - 1; if (s.trained === 3) s.trained = 0; return [[ids[tag.train], between(c, args[17], args[18])]];
}
module.exports = { cmd: 45762, items: ITEMS, forever, daily: c => [c.used(), c.used()], op, ended };
