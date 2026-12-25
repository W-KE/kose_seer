'use strict';
/**
 * 技能石：给精灵装一个石头技能，每只最多一块。技能编号 = 类别（1 物理、2 特殊）×100000 + 额外特效 ×1000 + 石头编号，客户端按这个拆。
 * 带额外特效的叫“完美的技能石”，各特效的几率取自官方表；没抽到就是没有特效的普通版。
 */
const path = require('node:path'), P = require('./pets.cjs'), { generated } = require('./config.cjs'), { CANNOT } = require('./marks.cjs');
/** 道具编号 → { id, rank, need 需要的等级, chance 各特效的百分比 } */
const stones = require(path.join(generated, 'stones.json')), ranks = [1, 2, 3, 4, 5].map(r => Object.keys(stones).filter(id => stones[id].rank === r).map(Number));
/** 未鉴定的技能石，D 到 S。 */
const RANDOM = { 300401: 1, 300402: 2, 300403: 3, 300404: 4, 300405: 5 }, isStone = id => id > 100000, FEE = 500, MAX_OPEN = 999;
const one = (a, random) => a[Math.floor(random() * a.length)], have = (p, id, n = 1) => (p.items[id] || 0) >= n, gain = (p, id, n) => { p.items[id] = (p.items[id] || 0) + n; };
/** 返回新技能编号，0 为不能用。已有石头技能时直接换掉它；技能不满 4 个时直接加上；否则替换指定的那个。 */
function use(p, pet, item, replaced, kind, random = Math.random) {
  const s = stones[item]; if (!s || !pet || ![1, 2].includes(kind) || pet.level < s.need || !have(p, item)) return 0;
  let i = pet.moves.findIndex(m => isStone(m.id)); if (i < 0) i = pet.moves.length < 4 ? pet.moves.length : pet.moves.findIndex(m => m.id === replaced); if (i < 0) return 0;
  let v = random() * 100; const effect = s.chance.findIndex(c => (v -= c) < 0) + 1, id = kind * 100000 + effect * 1000 + s.id; p.items[item]--; pet.stone = id; pet.moves[i] = { id, pp: P.moves[id].pp }; return id;
}
/** 鉴定：开出同级的随机属性。返回逐颗的编号，客户端自己归类计数。 */
function open(p, item, n, random = Math.random) {
  const rank = RANDOM[item]; if (!rank || !(n > 0) || n > MAX_OPEN || !have(p, item, n)) return null; p.items[item] -= n; const got = [];
  while (n--) { const id = one(ranks[rank - 1], random); gain(p, id, 1); got.push(id); } return got;
}
/** 每块石头给合成贡献的百分点：[石头等级][目标等级]，与客户端显示成功率用的表一致。目标比最高的那块高一级。 */
const ODDS = { 1: { 2: 24, 3: 5.8, 4: 1.4, 5: .3 }, 2: { 3: 23, 4: 5.5, 5: 1.3 }, 3: { 4: 22, 5: 5.3 }, 4: { 5: 21 } };
/** 四块合一块。失败时每块各有一半机会损毁（官方只说“有一定几率”）。返回 null 为条件不够；lost 是损毁了第几块，从 1 数起。 */
function compose(p, items, random = Math.random) {
  const count = {}; for (const id of items) count[id] = (count[id] || 0) + 1;
  if (items.length !== 4 || p.coins < FEE || !items.every(id => stones[id] && stones[id].rank < 5) || !Object.entries(count).every(([id, n]) => have(p, id, n))) return null;
  const to = Math.max(...items.map(id => stones[id].rank)) + 1, chance = items.reduce((n, id) => n + (ODDS[stones[id].rank][to] || 0), 0); p.coins -= FEE;
  if (random() * 100 < chance) { for (const id of items) p.items[id]--; const id = one(ranks[to - 1], random); gain(p, id, 1); return { id, lost: [] }; }
  const lost = items.map((id, i) => i + 1).filter(() => random() < .5); for (const i of lost) p.items[items[i - 1]]--; return { id: 0, lost };
}
module.exports = { stones, ranks, RANDOM, ODDS, FEE, isStone, use, open, compose };
