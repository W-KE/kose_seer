'use strict';
const path = require('node:path'), { generated } = require('./config.cjs');
const load = n => require(path.join(generated, n + '.json'));
const pets = load('pets'), moves = load('moves'), natures = load('natures'), types = load('types'), effects = load('effects'), maps = load('maps'), items = load('items');
const MAX_LEVEL = 100, STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
/** 官方各成长类型的经验曲线只在服务端，这里统一用等级³。 */
const expAt = level => level ** 3;
const levelAt = exp => { let l = 1; while (l < MAX_LEVEL && expAt(l + 1) <= exp) l++; return l; };
function statsOf(pet) {
  const base = pets[pet.id].base, nature = natures[pet.nature] || natures[0];
  return base.map((b, i) => { const v = Math.floor((b * 2 + pet.dv + pet.ev[i] / 4) * pet.level / 100); return i === 0 ? v + pet.level + 10 : Math.max(1, Math.floor((v + 5) * nature[i])); });
}
/** 当前等级能学的技能里取最近学会的 4 个。 */
const defaultMoves = (id, level) => [...new Set(pets[id].moves.filter(([, l]) => l <= level).sort((a, b) => a[1] - b[1]).map(([m]) => m))].slice(-4);
function create(id, level, catchTime, extra = {}) {
  if (!pets[id]) throw new Error(`没有这只精灵：${id}`);
  const pet = { id, catchTime, level, exp: expAt(level), nature: Math.floor(Math.random() * 25), dv: Math.floor(Math.random() * 32), ev: [0, 0, 0, 0, 0, 0], hp: 0, moves: [], ...extra };
  if (!pet.moves.length) pet.moves = defaultMoves(id, level).map(m => ({ id: m, pp: moves[m].pp }));
  pet.hp = statsOf(pet)[0]; return pet;
}
function heal(pet) { pet.hp = statsOf(pet)[0]; for (const m of pet.moves) m.pp = moves[m.id].pp; }
/** 加经验；返回升了几级和新学会的技能。技能不足 4 个时直接装上。 */
function gainExp(pet, amount) {
  const before = pet.level, hpBefore = statsOf(pet)[0]; pet.exp = Math.min(expAt(MAX_LEVEL), pet.exp + amount); pet.level = Math.max(before, levelAt(pet.exp));
  const learned = []; if (pet.level > before) {
    if (pet.hp > 0) pet.hp += statsOf(pet)[0] - hpBefore;
    for (const [id, l] of pets[pet.id].moves) if (l > before && l <= pet.level && !pet.moves.some(m => m.id === id)) { const active = pet.moves.length < 4; if (active) pet.moves.push({ id, pp: moves[id].pp }); learned.push({ id, active }); }
  }
  return { levels: pet.level - before, learned };
}
/** 与客户端 TypeXMLInfo.getRelations 相同。 */
function typeRate(attack, defend) {
  const a = types.names[attack]?.parts || [8], d = types.names[defend]?.parts || [8]; let sum = 0;
  for (const x of a) for (const y of d) sum += types.chart[types.names[x]?.en]?.[types.names[y]?.en] ?? 1;
  return sum / (a.length * d.length);
}
module.exports = { pets, moves, natures, types, effects, maps, items, STATS, MAX_LEVEL, expAt, levelAt, statsOf, create, heal, gainExp, typeRate, defaultMoves };
