'use strict';
/**
 * 刻印。存档的 marks 里每枚一条 { t 获得时间（唯一编号）, id, at 所在位置, pet 装在哪只（0 未装）, hole, mon 绑定的精灵, move 绑定的技能, adj 六项能力, gem }。
 * 装上后把对精灵的作用算好放在 pet.mk，能力计算和对战只看它，不用再查整份存档。能力顺序：刻印是攻、防、特攻、特防、速、体。
 */
const path = require('node:path'), P = require('./pets.cjs'), { generated } = require('./config.cjs'), CANNOT = 1965118; // “所需资源不足！”
const { marks, gems } = require(path.join(generated, 'marks.json'));
const ABILITY = 0, SKILL = 1, UNIVERSAL = 3, PIECE = 4, FULL = 55, BAG = 1, FORGE = 2, STORE = 3, HOLES = 3, COMMON = 2;
/** 泰坦之灵、通用刻印激活水晶、魂石、石之砂、原核碎片、二代刻印宝石原核。 */
const TITAN = 1400352, CRYSTAL = 300066, SOUL = 1702660, SAND = 1723854, SHARD = 1723855, CORE = 1723856;
/** 客户端现成提示：同一只精灵只能装 1 个专属刻印；已装备相同的或同系列的 2 个。 */
const ONE_EXCLUSIVE = 1965092, SAME_SERIES = 1965093;
/** 全效刻印的编号由能力刻印和技能刻印拼成。 */
const parts = id => id > 1e8 ? [Math.floor(id / 1e5), id % 1e5] : null, info = id => parts(id) ? { type: FULL } : marks[id], isMark = id => !!info(id) && info(id).type !== PIECE;
const total = a => a.reduce((n, v) => n + v, 0), have = (p, id, n = 1) => (p.items[id] || 0) >= n, take = (p, id, n) => { p.items[id] -= n; }, gain = (p, id, n) => { p.items[id] = (p.items[id] || 0) + n; };
const root = id => { while (P.pets[P.pets[id]?.from]) id = P.pets[id].from; return id; };
/** 编号必须是 10 位的时间戳，客户端靠位数认出它是全能刻印。 */
const stamp = p => p.lastMark = Math.max(Math.floor(Date.now() / 1000), (p.lastMark || 0) + 1);
function add(p, id, n = 1, at = BAG) { p.marks ??= []; for (; n > 0; n--) p.marks.push({ t: stamp(p), id, at, pet: 0, hole: 0, mon: 0, move: 0, adj: [...(info(id).base || [0, 0, 0, 0, 0, 0])], gem: 0 }); }
/** 图鉴、任务等记在 owed 里的刻印，兑现成实物。 */
function settle(p) { for (const [k, n] of Object.entries(p.owed)) { const id = k.startsWith('2_') && +k.slice(2); if (id && isMark(id)) { add(p, id, n); delete p.owed[k]; } } }
const list = p => p.marks || [], find = (p, t) => list(p).find(m => m.t === t), free = (p, id) => list(p).find(m => m.id === id && !m.pet && m.at !== FORGE), worn = (p, pet) => list(p).filter(m => m.pet === pet.catchTime);

/* —— 等级：与客户端 getCurrentGrade 的算法一致 —— */
/** 升到第 g 级时六项能力的总点数。 */
function pointsAt({ base, max, grade }, g) { const from = total(base), step = (total(max) - from) / (grade * (grade + 1) / 2); let v = from; for (let i = 1; i <= g; i++) v += Math.ceil(step * i); return g >= grade ? total(max) : Math.min(v, total(max)); }
function gradeOf(m) { const c = info(m.id), now = total(m.adj); if (c.type !== UNIVERSAL) return 0; if (now >= total(c.max)) return c.grade; let g = 0; while (g + 1 < c.grade && pointsAt(c, g + 1) <= now) g++; return g; }
const WEIGHTS = [1521, 1517, 1521, 1517, 1822, 1510], corners = c => (c.base || c.arg).filter(Boolean).length;
const totalCost = c => c.cost || Math.ceil(c.max.reduce((n, v, i) => n + v * WEIGHTS[i], 0) * Number((corners(c) - 1.47).toPrecision(3)));
const upgradeCost = m => { const c = info(m.id); return c.type === UNIVERSAL ? Math.max(0, Math.ceil((gradeOf(m) + 1) * totalCost(c) / (c.grade * (c.grade + 1) / 2))) : 0; };
/** 强化一级：新增的点数按各项还差多少分配。 */
function strengthen(p, m) {
  const c = m && info(m.id); if (c?.type !== UNIVERSAL) return CANNOT; const g = gradeOf(m), cost = upgradeCost(m); if (g >= c.grade || !have(p, TITAN, cost)) return CANNOT; take(p, TITAN, cost);
  let left = pointsAt(c, g + 1) - total(m.adj); const room = c.max.map((v, i) => v - m.adj[i]), all = total(room), add = room.map(v => Math.floor(v * left / all)); left -= total(add);
  for (let i = 0; left > 0; i = (i + 1) % 6) if (add[i] < room[i]) { add[i]++; left--; }
  m.adj = m.adj.map((v, i) => v + add[i]); refresh(p, m.pet); return 0;
}

/* —— 装备 —— */
const MORE_PP = 111;
const fits = (pet, m) => { const c = info(m.id); return c.pets ? c.pets.includes(pet.id) : !m.mon || root(m.mon) === root(pet.id); };
/** 能力孔装能力刻印，技能孔装技能刻印，全能和全效两边都行，通用孔什么都行。 */
const holds = (hole, type) => type !== PIECE && (hole === COMMON || type === UNIVERSAL || type === FULL || type === hole);
function bind(p, m, pet, move) {
  if (!m || !pet || info(m.id).type !== UNIVERSAL || m.mon || !fits(pet, m) || move && !P.pets[pet.id].moves.some(([id]) => id === move) && !P.movesOf(pet).some(v => v.id === move)) return CANNOT;
  m.mon = pet.id; if (move) m.move = move; refresh(p, m.pet); return 0;
}
/** 客户端每次装备前都会再绑一次：已绑定的照样算成功；镶了宝石但还没选技能的，这时补上技能。 */
function bindMove(p, m, pet, move) { if (m?.mon && pet && fits(pet, m) && (!m.move || !move)) { m.move ||= move; refresh(p, m.pet); return 0; } return bind(p, m, pet, move); }
function wear(p, pet, hole, id, t) {
  const m = t ? find(p, t) : free(p, id); if (!pet || hole >= HOLES || !m || m.id !== id || m.pet || m.at === FORGE || hole === COMMON && !pet.commonHole || !holds(hole, info(id).type) || !fits(pet, m)) return CANNOT;
  const c = info(id), on = worn(p, pet).filter(v => v.hole !== hole), others = on.map(v => info(v.id)); if (c.type === UNIVERSAL) {
    if (!m.mon) return CANNOT; if (c.pets && others.some(o => o.type === UNIVERSAL && o.pets)) return ONE_EXCLUSIVE; if (on.some(v => v.id === id) || c.series && others.filter(o => o.series === c.series).length >= 2) return SAME_SERIES;
  }
  for (const v of worn(p, pet)) if (v.hole === hole) v.pet = 0; Object.assign(m, { pet: pet.catchTime, hole, at: BAG }); refresh(p, pet.catchTime); return 0;
}
function off(p, pet, hole) { const m = pet && worn(p, pet).find(v => v.hole === hole); if (!m) return CANNOT; m.pet = 0; refresh(p, pet.catchTime); return 0; }
function openCommon(p, pet) { if (!pet || pet.commonHole || pet.level < 100 || !have(p, CRYSTAL)) return CANNOT; take(p, CRYSTAL, 1); pet.commonHole = 1; return 0; }
/** 重新算这只精灵身上刻印的作用。ids 是资料包里三个孔的编号：全能刻印写获得时间，其余写刻印编号。 */
function refresh(p, catchTime) {
  const pet = catchTime && [...p.bag, ...p.reserve, ...p.storage].find(v => v.catchTime === catchTime); if (!pet) return;
  P.keepHp(pet, () => {
    const mk = { ids: [0, 0, 0], stats: [0, 0, 0, 0, 0, 0], skills: [], gems: [] }, plus = a => a?.forEach((v, i) => { mk.stats[(i + 1) % 6] += v; });
    for (const m of worn(p, pet)) {
      const c = info(m.id); mk.ids[m.hole] = c.type === UNIVERSAL ? m.t : m.id;
      if (c.type === UNIVERSAL) { plus(m.adj); if (c.extra && gradeOf(m) === c.grade) plus(c.extra); if (m.gem && m.move) mk.gems.push([m.move, m.gem]); }
      for (const id of parts(m.id) || [m.id]) { const v = marks[id]; if (v.type === ABILITY) plus(v.arg); if (v.type === SKILL) { mk.skills.push(id); if (v.effect === MORE_PP) for (const move of v.moves) (mk.pp ??= {})[move] = v.arg; } }
    }
    if (mk.ids.some(Boolean)) pet.mk = mk; else delete pet.mk;
  });
  for (const m of P.movesOf(pet)) m.pp = Math.min(m.pp, P.maxPp(pet, m.id));
}

/* —— 宝石 —— */
const GEM2 = 1800201, second = id => id >= GEM2;
/** 镶嵌：失败时宝石消失，按官方表退一颗低级的。返回 { ok, back: [编号, 数量] }。已有宝石时只能换同类更高级或另一类的，旧的销毁。 */
function inlay(p, m, gem, random = Math.random) {
  const g = gems[gem], old = gems[m?.gem]; if (!m || info(m.id).type !== UNIVERSAL || !g || !have(p, gem) || old && old.kind === g.kind && g.lv <= old.lv) return null; take(p, gem, 1);
  if (random() * 100 < g.chance) { m.gem = gem; if (old && old.kind !== g.kind) m.move = 0; refresh(p, m.pet); return { ok: true, back: [0, 0] }; }
  const [a, b] = g.lose, back = gem - g.lv + a + Math.floor(random() * (b - a + 1)); gain(p, back, 1); return { ok: false, back: [back, 1] };
}
/** 合成下一级需要几颗，下标是当前等级减 1。二代宝石改用石之砂。 */
const NEED = [2, 4, 4, 5, 7, 8, 10, 16, 20], NEED_SAND = [10000, 20000, 30000, 40000], SHARDS = [112, 896, 8960, 143360, 2867200], CORE_PRICE = 3000000;
/** 一代宝石合成：n 是投入的颗数，不是得到的颗数。 */
function merge(p, gem, n) { const g = gems[gem], got = g && Math.floor(n / NEED[g.lv - 1]); if (!g?.next || second(gem) || !got || !have(p, gem, n)) return CANNOT; take(p, gem, got * NEED[g.lv - 1]); gain(p, g.next, got); return 0; }
function refine(p, gem, n) { const g = gems[gem], cost = n * NEED_SAND[g?.lv - 1]; if (!g?.next || !second(gem) || !(n > 0) || !have(p, gem, n) || !have(p, SAND, cost)) return CANNOT; take(p, gem, n); take(p, SAND, cost); gain(p, g.next, n); return 0; }
/** 粉碎：一代 6 级以上得原核碎片。二代得的辉耀碎片没有别的用处，不做。 */
function smash(p, gem, n) { const g = gems[gem], each = !second(gem) && SHARDS[g?.lv - 6]; if (!each || !(n > 0) || !have(p, gem, n)) return CANNOT; take(p, gem, n); gain(p, SHARD, n * each); return 0; }
function smelt(p, n) { if (!(n > 0) || !have(p, SHARD, n * CORE_PRICE)) return CANNOT; take(p, SHARD, n * CORE_PRICE); gain(p, CORE, n); return 0; }
const FIRST = Object.keys(gems).filter(id => !second(+id) && gems[id].lv === 1).map(Number), SECOND = Object.keys(gems).filter(id => second(+id) && gems[id].lv === 1).map(Number), one = (a, random) => a[Math.floor(random() * a.length)];
function recast(p, n, random = Math.random) { if (!(n > 0) || !have(p, CORE, n)) return CANNOT; take(p, CORE, n); while (n--) gain(p, one(SECOND, random), 1); return 0; }

/* —— 分解与合成 —— */
const YIELD = [500, 1000, 2000, 4000, 8000];
/** 分解得泰坦之灵；镶着的宝石按官方几率表折成 1 级宝石或石之砂。返回发给客户端看的两样东西。 */
function resolve(p, m) {
  const c = m && info(m.id); if (!c || m.pet || m.at === FORGE || c.type === PIECE || c.type === FULL) return null; const g = gradeOf(m); let n, back = [0, 0], sand = [0, 0];
  if (c.type === UNIVERSAL) n = YIELD[Math.max(0, corners(c) - 1)] + Math.ceil(totalCost(c) * (1 + g) * g * .2 / ((1 + c.grade) * c.grade)); else n = c.type === ABILITY ? YIELD[(c.quality || 1) - 1] : YIELD[0];
  if (m.gem) { const v = gems[m.gem]; if (second(m.gem)) gain(p, ...(sand = [SAND, Math.floor(v.worth * .3) || 600])); else gain(p, ...(back = [m.gem - v.lv + 1, [1, 1, 3, 10, 48, 336, 2688, 26880, 430080, 8601600][v.lv - 1]])); }
  gain(p, TITAN, n); p.marks.splice(p.marks.indexOf(m), 1); return { back, extra: sand };
}
/** 合成全效刻印：成功率和用量的算式与客户端显示的一致。失败时只损失魂石。返回 null 表示条件不够。 */
function synthesize(p, ability, skill, stones, random = Math.random) {
  const a = free(p, ability), s = free(p, skill); if (info(ability)?.type !== ABILITY || info(skill)?.type !== SKILL || !a || !s || !have(p, SOUL, stones)) return null;
  const v = marks[ability].arg, factor = Math.ceil(.2 * (v[0] + v[1] + v[2] + v[3]) + .3 * v[4] + .13 * v[5]) * 3, least = Math.ceil(factor * 1.6); if (stones < least) return null;
  take(p, SOUL, stones); const chance = Math.floor((1 - factor * 1.55 / 100) * 100) + Math.floor((stones - least) / Math.ceil(least / 60 * 2)); if (random() * 100 >= chance) return { ok: false };
  p.marks = p.marks.filter(m => m !== a && m !== s); add(p, ability * 1e5 + skill); return { ok: true };
}

/* —— 铸造间。官方的几率只在服务端，这里自定：越贵的机器出碎片越少、品质越高 —— */
const COSTS = [20000, 30000, 40000, 80000, 120000], LIT = 4214, ROOM = 20;
const bucket = f => Object.keys(marks).filter(id => f(marks[id], +id)).map(Number), common = q => bucket(c => c.type === ABILITY && !c.pets && c.quality === q), series = (a, b) => bucket((c, id) => c.type === UNIVERSAL && id >= a && id <= b);
const SKILLS = bucket(c => c.type === SKILL && c.moves.length && c.moves.every(m => P.moves[m])), WALK = series(40001, 40006), SIGNS = series(40007, 40012), STARS = series(40013, 40024), GODS = series(40025, 40032), Q = [0, 1, 2, 3, 4, 5].map(common);
const TABLE = [
  [[45, [50001]], [25, Q[1]], [5, Q[2]], [22, SKILLS], [3, WALK]],
  [[40, [50001, 50002]], [20, Q[1]], [10, [...Q[2], ...Q[3]]], [22, SKILLS], [8, WALK]],
  [[35, [50002]], [20, [...Q[2], ...Q[3]]], [5, Q[4]], [22, SKILLS], [12, WALK], [6, SIGNS]],
  [[25, [50002, 50003]], [15, [...Q[3], ...Q[4]]], [10, Q[5]], [15, SKILLS], [15, WALK], [15, SIGNS], [5, STARS]],
  [[15, [50003]], [20, Q[5]], [10, SKILLS], [10, WALK], [25, SIGNS], [15, STARS], [5, GODS]],
].map(t => t.filter(([, ids]) => ids.length));
const inForge = p => list(p).filter(m => m.at === FORGE);
/** 用第几台机器铸一枚。第一台常开；每铸一次有一半机会点亮下一台，点亮的机器用一次就灭。 */
function forge(p, machine, random = Math.random) {
  const cost = COSTS[machine - 1], lit = p.forever[LIT] || 0; if (!cost || p.coins < cost || inForge(p).length >= ROOM || machine > 1 && !(lit >> machine - 1 & 1)) return CANNOT; p.coins -= cost;
  let v = random() * total(TABLE[machine - 1].map(e => e[0])); const row = TABLE[machine - 1].find(e => (v -= e[0]) < 0) || TABLE[machine - 1][0]; add(p, one(row[1], random), 1, FORGE);
  let next = machine > 1 ? lit & ~(1 << machine - 1) : lit; if (machine < COSTS.length && random() < .5) next |= 1 << machine; p.forever[LIT] = next; return 0;
}
function pick(p) { for (const m of inForge(p)) if (info(m.id).type !== PIECE) m.at = BAG; }
function sell(p) { let n = 0; p.marks = list(p).filter(m => { if (m.at !== FORGE || info(m.id).type !== PIECE) return true; n += info(m.id).price; return false; }); p.coins += n; return n; }

/* —— 查询 —— */
/** 位置 0 为不限（不含铸造间）；种类 1 能力（含全能），2 技能，3 全效。 */
const KINDS = { 1: [ABILITY, UNIVERSAL], 2: [SKILL], 3: [FULL] };
const query = (p, at, kind) => list(p).filter(m => (at ? m.at === at : m.at !== FORGE) && (!kind || KINDS[kind]?.includes(info(m.id).type)));
/** CountermarkInfo */
const write = (w, m) => w.u32(m.id, m.pet, m.hole, m.t, m.mon, m.move, ...m.adj, m.gem, m.at);
/** 普通刻印按种类计数，不算装着的。 */
function counts(p, from, to) { const n = new Map(); for (const m of list(p)) if (m.id >= from && m.id <= to && !m.pet && m.at !== FORGE) n.set(m.id, (n.get(m.id) || 0) + 1); return [...n]; }

/* —— 对战里对技能的改动 —— */
const NEG = ([id, a]) => id === 4 && a[2] < 0, need = id => P.effects[id]?.args ?? 0, extra = (m, id, args) => m.list.push([id, Array.from({ length: need(id) }, (_, i) => args[i] ?? 0)]);
const bump = (m, id, i, n) => { for (const e of m.list) if (e[0] === id) e[1][i] += n; }, put = (m, id, i, n) => { for (const e of m.list) if (e[0] === id) e[1][i] = n; };
/** 按官方说明文字找到“几回合”“百分之几”是第几个参数。 */
const slot = (id, after) => { const k = P.effects[id]?.info.match(new RegExp(`\\{(\\d)\\}${after}`))?.[1]; return k === undefined ? -1 : +k; };
const PATCH = {
  101: (m, n) => { m.power += n; }, 102: (m, n) => extra(m, 29, [n]), 103: (m, n) => { m.priority += n; }, 104: (m, n) => { m.accuracy += n; }, 105: (m, n) => { bump(m, 31, 0, n); bump(m, 31, 1, n); }, 106: m => { m.mustHit = true; },
  107: (m, n) => { for (const e of m.list) { const i = slot(e[0], '回合'); if (i >= 0) e[1][i] += n; } }, 108: m => { m.list = m.list.filter(e => e[0] !== 6); }, 109: m => { m.list = m.list.filter(e => !NEG(e)); }, 110: m => { m.list = m.list.filter(e => e[0] !== 20); }, 111: () => {},
  112: (m, n) => { m.priority += n; m.cost = 2; }, 113: (m, n) => { m.power = n; m.list = m.list.filter(e => e[0] !== 70); }, 114: (m, n) => { m.power = n; for (const e of m.list) if (e[0] === 31) e[1][0] = e[1][1]; }, 115: m => extra(m, 33, []),
  116: m => { for (const e of m.list) if (e[0] === 4 || e[0] === 5) e[1][2] *= 2; }, 117: (m, n) => { for (const e of m.list) { const i = e[0] === 4 || e[0] === 5 ? -1 : slot(e[0], '%'); if (i >= 0) e[1][i] += n; } }, 118: m => extra(m, 22, [100, 1]), 119: (m, n) => { m.crit += n; }, 120: (m, n) => put(m, 9, 1, n),
  121: m => { m.list = m.list.filter(e => e[0] !== 161); }, 122: (m, n) => put(m, 142, 0, n), 123: (m, n) => bump(m, 419, 1, n), 124: (m, n) => put(m, 154, 1, n), 125: (m, n) => put(m, 43, 0, n), 126: (m, n) => bump(m, 125, 1, -n),
  127: (m, n) => { for (const e of m.list) if (e[0] === 4 && e[1][0] === 0) e[1][2] += n; }, 128: (m, n) => bump(m, 29, 0, n), 129: (m, n) => bump(m, 436, 0, n), 130: (m, n) => { for (const e of m.list) if (e[0] === 4 && e[1][0] === 2) e[1][2] += n; }, 131: (m, n) => bump(m, 447, 0, n),
};
/** 被技能刻印或宝石改动过的技能：编号 → 技能定义，没有改动的不列。 */
function book(pet) {
  const out = {}, open = id => { const c = P.moves[id]; let i = 0; return c && (out[id] ??= { ...c, list: c.effects.map(e => { const n = need(e), v = [e, c.args.slice(i, i + n)]; i += n; return v; }) }); };
  for (const id of pet.mk?.skills || []) for (const move of marks[id].moves) { const m = open(move); if (m) PATCH[marks[id].effect]?.(m, marks[id].arg); }
  for (const [move, gem] of pet.mk?.gems || []) { const m = open(move); if (m) for (const [id, args] of gems[gem].effects) extra(m, id, args); }
  for (const m of Object.values(out)) { m.effects = m.list.map(e => e[0]); m.args = m.list.flatMap(e => e[1]); delete m.list; } return out;
}
/** 战利品：泰坦之灵和 1 级宝石。官方来自各种活动，这里自定。 */
function spoils(p, level, boss, random = Math.random) { const got = [[TITAN, level * (boss ? 200 : 20)]]; if (boss) got.push([one(FIRST, random), 2], [SOUL, 5]); for (const [id, n] of got) gain(p, id, n); return got; }
module.exports = { CANNOT, marks, gems, info, isMark, BAG, FORGE, STORE, TITAN, CRYSTAL, SOUL, LIT, TABLE, FIRST, SECOND, add, settle, find, free, list, gradeOf, pointsAt, upgradeCost, strengthen, bind: bindMove, fits, wear, off, openCommon, refresh, inlay, merge, refine, smash, smelt, recast, resolve, synthesize, forge, pick, sell, query, write, counts, book, spoils };
