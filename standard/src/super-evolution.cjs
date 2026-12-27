'use strict';
/**
 * 超进化。官方是几百个各自的活动面板，大多已经打不开，所以统一放进实验室的精灵进化仓（客户端那边见 evolve-fix.cjs）；
 * 还能打开的面板走官方命令 43076，按官方表的材料。
 */
const fs = require('node:fs'), P = require('./pets.cjs'), Marks = require('./marks.cjs'), Export = require('../tools/super-evolution.cjs'), Rule = require('../data/super-evolution.json'), { COMPLETE } = require('./tasks.cjs');
if (!fs.existsSync(Export.FILE)) Export.run();
const { paid, noIcon, ...table } = JSON.parse(fs.readFileSync(Export.FILE, 'utf8')), { UNMET, CANNOT } = P.EVOLVE, STONE = Rule.stone;
const LOCKED = new Set(require('../data/main-pets.json').lines.flatMap(l => [l.evo, l.full]));
const entries = [...table.entries, ...Rule.extra].map(e => ({ ...e, to: Rule.targets[e.id] || e.to })), COST = [[STONE, Rule.stones]];
/** 归档里没有目标精灵的条目，做不了。 */
const blocked = entries.filter(e => !P.pets[e.to]), open = entries.filter(e => P.pets[e.to]);
const official = e => e.items.length > 0 && e.items.every(([id]) => !paid.includes(id) && !noIcon.includes(id));
/** 精灵 → [{ to, cost, bit }]。官方给同一个进化开了多条的（一键、限时优惠等）合成一条：有正常材料就用官方材料，否则用超进化原石。 */
const routes = {};
const rank = e => official(e) * 2 + Rule.prefer.includes(e.id);
const elsewhere = new Set(Rule.activity);
for (const e of open.filter(e => !elsewhere.has(e.id)).sort((a, b) => rank(b) - rank(a))) for (const id of e.from) {
  if (!P.pets[id] || P.evolutions[P.pets[id].evolveFlag]?.some(b => b.to === e.to)) continue; // 进化仓里本来就有
  const list = routes[id] ??= [], same = list.find(r => r.to === e.to); if (same) same.bit ||= e.bit; else list.push({ to: e.to, cost: official(e) ? e.items : COST, bit: e.bit, from: e.from });
}
/** 还能普通进化成同组更高形态的，先进化完再来。 */
const ready = (id, r) => ![P.pets[id].to, ...(P.evolutions[P.pets[id].evolveFlag] || []).map(b => b.to)].some(n => r.from.includes(n));
/** 精灵 → 进化仓里追加的分支。仓里一个分支只能显示一种材料，要几种材料的就占几个分支，点哪个都一样。 */
const branches = {};
for (const [id, list] of Object.entries(routes)) { const b = list.filter(r => ready(id, r)).flatMap(r => r.cost.map(([item, count]) => ({ to: r.to, item, count, route: r }))); if (b.length) branches[id] = b; }

const marks = require(require('node:path').join(require('./config.cjs').generated, 'marks.json')).marks;
/**
 * 超进化附赠专属全能刻印（自定：官方数据没写哪枚是附赠的，原来的活动大多没了）。精灵 → 刻印编号。
 * 三主宠和圣灵谱尼有自己的拿法，markElsewhere 里的要在别的活动里自己换，都不送。
 */
const GIFT = {};
const plain = s => s.replace(/[·•]/g, ''), UNIVERSAL = 3;
for (const to of new Set(open.filter(e => !elsewhere.has(e.id)).map(e => e.to))) {
  if (LOCKED.has(to)) continue;
  const name = plain(P.pets[to].name), score = ([id, m]) => /超进化/.test(m.name) * 2e6 + plain(m.name).startsWith(name + '专属') * 1e6 + +id;
  const best = Object.entries(marks).filter(([id, m]) => m.type === UNIVERSAL && m.pets?.includes(to) && !Rule.markElsewhere.includes(+id)).sort((a, b) => score(b) - score(a))[0];
  if (best) GIFT[to] = +best[0];
}
/** 手里有超进化形态、还没领过的补上，每枚每个账号一次。返回 [[刻印, 1]]。 */
function gift(player) {
  const got = player.evoMarks ??= [], list = [];
  for (const pet of [...player.bag, ...player.reserve || [], ...player.storage || []]) {
    const id = GIFT[pet.id]; if (!id || got.includes(id)) continue; got.push(id);
    if (!Marks.list(player).some(m => m.id === id)) { Marks.add(player, id); list.push([id, 1]); }
  }
  return list;
}
/** 变成新形态：等级、性格、天赋、学习力等都留着；新形态学不会的技能换成它最近学会的，技能石的技能保留。 */
function transform(player, pet, to) {
  P.keepHp(pet, () => {
    pet.id = to; if (LOCKED.has(to)) pet.locked = { trait: 1, fifth: 1 }; else delete pet.locked; const learn = P.pets[to].moves, kept = pet.moves.filter(m => m.id === pet.stone || learn.some(([id]) => id === m.id));
    for (const id of P.defaultMoves(to, pet.level).reverse()) if (kept.length < 4 && !kept.some(m => m.id === id)) kept.push({ id, pp: P.moves[id].pp }); pet.moves = kept; P.learnFifth(pet);
  });
  // 客户端的说明是“非专属刻印一起进化”：专属刻印戴不了就取下
  for (const m of Marks.list(player)) { if (m.pet !== pet.catchTime) continue; if (m.mon && !Marks.info(m.id).pets) m.mon = to; if (!Marks.fits(pet, m)) m.pet = 0; else if (m.move && !P.pets[to].moves.some(([id]) => id === m.move) && !P.movesOf(pet).some(v => v.id === m.move)) m.move = 0; }
  Marks.refresh(player, pet.catchTime);
}
function pay(player, pet, { to, cost, bit }) {
  if (cost.some(([id, n]) => (player.items[id] || 0) < n)) return UNMET; for (const [id, n] of cost) player.items[id] -= n;
  if (bit) player.bits[bit] = 1; transform(player, pet, to); return 0;
}
/** 进化仓：branch 从 1 数起，原有的普通分支在前。成功返回 0。 */
function machine(player, pet, branch) {
  const n = P.evolutions[P.pets[pet.id].evolveFlag]?.length || 0; if (branch <= n) return P.evolve(pet, branch, player.items);
  const b = branches[pet.id]?.[branch - n - 1]; return b ? pay(player, pet, b.route) : CANNOT;
}
/** 官方面板：按超进化编号。官方只写了活动条件、没有材料的，也收超进化原石。 */
function byId(player, pet, id) { const e = open.find(v => v.id === id && !elsewhere.has(id) && v.from.includes(pet.id)); return e ? pay(player, pet, { ...e, cost: e.items.length ? e.items : COST }) : CANNOT; }
/** 这个编号的超进化做过没有。没有记录位的条目一律算没做过。 */
const done = (player, id) => { const e = entries.find(v => v.id === id); return !!(e?.bit && player.bits[e.bit]); };

/** 打赢后的材料：BOSS 固定给原石，再给背包里的精灵超进化还缺的官方材料；野生精灵小概率给 1 颗原石。返回 [[道具, 数量]]。 */
function spoils(player, boss, random = Math.random) {
  const got = new Map(), have = id => player.items[id] || 0, add = (id, n) => { if (n > 0 && !got.has(id)) got.set(id, n); };
  if (boss || random() < Rule.wild) add(STONE, Math.min(boss ? Rule.boss : 1, Rule.limit - have(STONE)));
  if (boss) for (const pet of player.bag) for (const r of routes[pet.id] || []) for (const [id, n] of r.cost) if (id !== STONE && have(id) < n && !got.has(id) && (n >= Rule.wins || random() < n / Rule.wins)) add(id, Math.min(Math.ceil(n / Rule.wins), n - have(id)));
  for (const [id, n] of got) player.items[id] = have(id) + n; return [...got];
}
/** 看完一集剧情另发的材料，每集只发一次。 */
function story(player, task) { const list = Rule.stories[task], got = player.evoStories ??= []; if (!list || got.includes(+task)) return []; got.push(+task); return list; }
/** 加这条规则之前就看完的剧情，进游戏时补发。 */
function catchUp(player) { for (const id of Object.keys(Rule.stories)) if (player.tasks[id] === COMPLETE) for (const [item, n] of story(player, id)) player.items[item] = (player.items[item] || 0) + n; }
module.exports = { GIFT, gift, transform, story, catchUp, STONE, Rule, entries, blocked, routes, branches, machine, byId, done, spoils };
