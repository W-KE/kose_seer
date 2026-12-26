'use strict';
const path = require('node:path'), { generated } = require('./config.cjs');
const load = n => require(path.join(generated, n + '.json'));
const pets = load('pets'), moves = load('moves'), natures = load('natures'), types = load('types'), effects = load('effects'), maps = load('maps'), items = load('items'), wild = load('wild'), evolutions = load('evolutions'), kinds = load('kinds');
/** 长效体力药剂：官方说明“接下来 3 回合内每回合恢复 70 点体力”，物品表里只写了立刻恢复的 100 点。 */
Object.assign(items[300742], { regen: 70, turns: 3 });
const MAX_LEVEL = 100, STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
/** 官方各成长类型的经验曲线只在服务端，这里统一用等级³。 */
const expAt = level => level ** 3;
const levelAt = exp => { let l = 1; while (l < MAX_LEVEL && expAt(l + 1) <= exp) l++; return l; };
const NONE = [0, 0, 0, 0, 0, 0], BARE = [NONE, NONE];
/** 魂印里直接加能力的，算进能力值；其余的在 souls.cjs。 */
const GIFT = [15, 10, 10, 10, 10, 10], GIFTS = { 2488: GIFT, 2489: GIFT, 2510: GIFT, 2525: GIFT, 2754: [250, 0, 0, 0, 0, 0], 2417: [40, 25, 0, 0, 0, 11], 2384: [15, 12, 5, 0, 5, 5] };
/** 技能次数上限；三种技能刻印会增加（效果 111）。 */
const maxPp = (pet, id) => moves[id].pp + (pet.mk?.pp?.[id] || 0);
/** 性格只在最后取整一次：实况里 65 级萌伊优特攻 105，先取整会少 1。 */
function statsOf(pet) {
  const base = pets[pet.id].base, nature = natures[pet.nature] || natures[0], plus = pet.mk?.stats || NONE, gift = GIFTS[pet.id] || NONE, [flat, percent] = pet.gear || BARE; // 刻印；服装的百分比加成按精灵自己的能力算，不含刻印
  return base.map((b, i) => { const v = (b * 2 + pet.dv + pet.ev[i] / 4) * pet.level / 100, own = i === 0 ? Math.floor(v) + pet.level + 10 + (pet.hpUp || 0) : Math.max(1, Math.floor((v + 5) * nature[i])); return own + plus[i] + gift[i] + flat[i] + Math.floor(own * percent[i] / 100); });
}
/** 当前等级能学的技能里取最近学会的 4 个；一个都还学不会时给最早的那个，免得没有技能可用。 */
function defaultMoves(id, level) { const all = [...pets[id].moves].sort((a, b) => a[1] - b[1]), known = [...new Set(all.filter(([, l]) => l <= level).map(([m]) => m))].slice(-4); return known.length ? known : all.slice(0, 1).map(([m]) => m); }
function create(id, level, catchTime, extra = {}) {
  if (!pets[id]) throw new Error(`没有这只精灵：${id}`);
  const pet = { id, catchTime, level, exp: expAt(level), nature: Math.floor(Math.random() * 25), dv: Math.floor(Math.random() * 32), ev: [0, 0, 0, 0, 0, 0], hp: 0, moves: [], ...extra };
  if (!pet.moves.length) pet.moves = defaultMoves(id, level).map(m => ({ id: m, pp: moves[m].pp }));
  pet.hp = statsOf(pet)[0]; return pet;
}
/** 全部可用的技能，含第五技能。 */
const movesOf = pet => pet.fifth ? [...pet.moves, pet.fifth] : pet.moves;
/** 已经学会的第五技能，第一个是初始的。三主宠的要在面板里激活，见 main-pets.cjs。 */
const fifths = pet => (pet.locked?.fifth ? [] : pets[pet.id].fifth || []).filter(([id, l]) => l <= pet.level && moves[id]).map(([id]) => id);
/** 官方表里第五技能写着学习等级，所以到级就学会；进化、重置后现在的不适用了就换成初始的。 */
function learnFifth(pet) { const all = fifths(pet); if (all.includes(pet.fifth?.id)) return; if (all.length) pet.fifth = { id: all[0], pp: moves[all[0]].pp }; else delete pet.fifth; }
function heal(pet) { pet.hp = statsOf(pet)[0]; for (const m of movesOf(pet)) m.pp = maxPp(pet, m.id); }
/** 改动精灵后，体力上限涨多少，当前体力就跟着涨多少；倒下的不会因此复活。 */
function keepHp(pet, change) { const before = statsOf(pet)[0], out = change(); if (pet.hp > 0) pet.hp = Math.max(1, pet.hp + statsOf(pet)[0] - before); return out; }
/** 到级自动进化；evolveFlag 不为 0 的要去实验室的精灵进化仓（客户端只对它们提示去进化仓）。 */
function grow(pet) { for (;;) { const c = pets[pet.id]; if (!c.to || c.evolveFlag || !c.evolveLevel || pet.level < c.evolveLevel || !pets[c.to]) return; pet.id = c.to; } }
/** 加经验；返回升了几级和新学会的技能。逐级升，先进化再学技能；技能不足 4 个时直接装上。早就够级的精灵也在这时补上进化。 */
const gainExp = (pet, amount) => keepHp(pet, () => {
  const before = pet.level, learned = []; pet.exp = Math.min(expAt(MAX_LEVEL), pet.exp + amount); const after = Math.max(before, levelAt(pet.exp));
  while (pet.level < after) {
    pet.level++; grow(pet);
    for (const [id, l] of pets[pet.id].moves) if (l === pet.level && !pet.moves.some(m => m.id === id) && !learned.some(m => m.id === id)) { const active = pet.moves.length < 4; if (active) pet.moves.push({ id, pp: moves[id].pp }); learned.push({ id, active }); }
  }
  grow(pet); return { levels: after - before, learned };
});
const MAX_EV = 255, MAX_EV_SUM = 510;
/** 打败一只精灵得到的学习力，按官方表的 YieldingEV；单项和总和都有上限（总和 510 与客户端显示一致）。 */
const gainEv = (pet, foe) => keepHp(pet, () => {
  const gain = pets[foe].ev; if (gain.length !== 6 || gain.some(n => !(n >= 0))) return; let left = MAX_EV_SUM - pet.ev.reduce((a, b) => a + b, 0);
  gain.forEach((n, i) => { const add = Math.max(0, Math.min(n, MAX_EV - pet.ev[i], left)); pet.ev[i] += add; left -= add; });
});
/** 客户端现成提示：“这只精灵还不满足进化的条件”“等级太低，需要达到 N 级”“你的精灵不能被进化”。 */
const EVOLVE = { UNMET: 13006, LEVEL: 13007, CANNOT: 13009 };
/** 精灵进化仓：branch 从 1 数起。成功返回 0，并扣掉材料。 */
function evolve(pet, branch, bag) {
  const c = pets[pet.id], b = evolutions[c.evolveFlag]?.[branch - 1]; if (!b || !pets[b.to]) return EVOLVE.CANNOT; if (pet.level < c.evolveLevel) return EVOLVE.LEVEL;
  if (b.item) { if (!((bag[b.item] || 0) >= b.count)) return EVOLVE.UNMET; bag[b.item] -= b.count; }
  keepHp(pet, () => { pet.id = b.to; }); return 0;
}
/** 与客户端 TypeXMLInfo.getRelations 相同。 */
function typeRate(attack, defend) {
  const a = types.names[attack]?.parts || [8], d = types.names[defend]?.parts || [8]; let sum = 0;
  for (const x of a) for (const y of d) sum += types.chart[types.names[x]?.en]?.[types.names[y]?.en] ?? 1;
  return sum / (a.length * d.length);
}
module.exports = { pets, moves, natures, types, effects, kinds, maps, wild, items, STATS, MAX_LEVEL, expAt, levelAt, statsOf, maxPp, movesOf, fifths, learnFifth, create, heal, keepHp, MAX_EV, MAX_EV_SUM, gainExp, gainEv, evolve, EVOLVE, evolutions, typeRate, defaultMoves };
