'use strict';
const path = require('node:path'), { generated } = require('./config.cjs');
const load = n => require(path.join(generated, n + '.json'));
const pets = load('pets'), moves = load('moves'), natures = load('natures'), types = load('types'), effects = load('effects'), maps = load('maps'), items = load('items'), wild = load('wild'), evolutions = load('evolutions'), kinds = load('kinds');
/** 长效体力药剂：官方说明“接下来 3 回合内每回合恢复 70 点体力”，物品表里只写了立刻恢复的 100 点。 */
Object.assign(items[300742], { regen: 70, turns: 3 });
const MAX_LEVEL = 100, STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
/** 四种成长类型（官方表的 GrowthType）升到某级的累计经验。2～4 与 2010 年玩家实测的逐级表一致，5 差在 2 点以内。 */
const CURVES = { 2: l => l ** 3, 3: l => (6 * l ** 3) / 5 - 15 * l * l + 100 * l - 140, 4: l => (5 * l ** 3) / 4, 5: l => l ** 3 * (l <= 15 ? (l + 1) / 3 + 24 : l <= 36 ? l + 14 : l / 2 + 32) / 50 };
const curveOf = id => CURVES[pets[id]?.growth] ? pets[id].growth : 2;
const total = (curve, level) => level <= 1 ? 0 : Math.floor(CURVES[curve](level));
/** pet.exp 是按 pet.curve 那条曲线记的累计经验。进化换了成长类型，或者是按“等级³”记的老存档，就保持等级和本级进度比例换算过来。 */
function fit(pet) {
  const to = curveOf(pet.id), from = pet.curve ?? 2; pet.curve = to; if (from === to) return pet;
  const span = c => total(c, pet.level + 1) - total(c, pet.level), part = pet.level >= MAX_LEVEL ? 0 : Math.max(0, Math.min(1, (pet.exp - total(from, pet.level)) / span(from)));
  pet.exp = total(to, pet.level) + Math.min(span(to) - 1, Math.floor(part * span(to))); return pet;
}
/** 这只精灵升到 level 级（默认它现在的等级）要的累计经验。 */
const expOf = (pet, level = pet.level) => total(fit(pet).curve, level);
/** 直接设成某一级，本级进度清零。 */
const setLevel = (pet, level) => { pet.level = level; pet.curve = curveOf(pet.id); pet.exp = total(pet.curve, level); };
const NONE = [0, 0, 0, 0, 0, 0], BARE = [NONE, NONE];
/** 魂印说明（官方原文）；其中直接加能力的 gift 算进能力值，其余的在 souls.cjs。 */
const souls = load('souls');
/** 技能次数上限；三种技能刻印会增加（效果 111）。 */
const maxPp = (pet, id) => moves[id].pp + (pet.mk?.pp?.[id] || 0);
/** 性格只在最后取整一次：实况里 65 级萌伊优特攻 105，先取整会少 1。 */
function statsOf(pet) {
  const base = pets[pet.id].base, nature = natures[pet.nature] || natures[0], plus = pet.mk?.stats || NONE, gift = souls[pet.id]?.gift || NONE, [flat, percent] = pet.gear || BARE; // 刻印；服装的百分比加成按精灵自己的能力算，不含刻印
  return base.map((b, i) => { const v = (b * 2 + pet.dv + pet.ev[i] / 4) * pet.level / 100, own = i === 0 ? Math.floor(v) + pet.level + 10 + (pet.hpUp || 0) : Math.max(1, Math.floor((v + 5) * nature[i])); return own + plus[i] + gift[i] + flat[i] + Math.floor(own * percent[i] / 100); });
}
/** 当前等级能学的技能里取最近学会的 4 个；一个都还学不会时给最早的那个，免得没有技能可用。 */
function defaultMoves(id, level) { const all = [...pets[id].moves].sort((a, b) => a[1] - b[1]), known = [...new Set(all.filter(([, l]) => l <= level).map(([m]) => m))].slice(-4); return known.length ? known : all.slice(0, 1).map(([m]) => m); }
function create(id, level, catchTime, extra = {}) {
  if (!pets[id]) throw new Error(`没有这只精灵：${id}`);
  const pet = { id, catchTime, level, exp: total(curveOf(id), level), curve: curveOf(id), nature: Math.floor(Math.random() * 25), dv: Math.floor(Math.random() * 32), ev: [0, 0, 0, 0, 0, 0], hp: 0, moves: [], ...extra };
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
  const before = pet.level, learned = []; pet.exp = Math.min(expOf(pet, MAX_LEVEL), fit(pet).exp + amount);
  /** 进化换了成长类型时，超出本级的经验原样带到新曲线上。 */
  const evolved = () => { const spare = pet.exp - total(pet.curve, pet.level); grow(pet); const to = curveOf(pet.id); if (to !== pet.curve) { pet.curve = to; pet.exp = Math.min(total(to, MAX_LEVEL), total(to, pet.level) + spare); } };
  while (pet.level < MAX_LEVEL && pet.exp >= total(pet.curve, pet.level + 1)) {
    pet.level++; evolved();
    for (const [id, l] of pets[pet.id].moves) if (l === pet.level && !pet.moves.some(m => m.id === id) && !learned.some(m => m.id === id)) { const active = pet.moves.length < 4; if (active) pet.moves.push({ id, pp: moves[id].pp }); learned.push({ id, active }); }
  }
  evolved(); return { levels: pet.level - before, learned };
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
module.exports = { pets, souls, moves, natures, types, effects, kinds, maps, wild, items, STATS, MAX_LEVEL, expOf, fit, setLevel, statsOf, maxPp, movesOf, fifths, learnFifth, create, heal, keepHp, MAX_EV, MAX_EV_SUM, gainExp, gainEv, evolve, EVOLVE, evolutions, typeRate, defaultMoves };
