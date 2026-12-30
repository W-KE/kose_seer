'use strict';
/**
 * 现在能得到哪些精灵：从服务端真正的发放途径算起，沿进化、融合、超进化、因子兑换一直推到推不动为止。
 * 后台赠送、剧情里借来的精灵不算；关卡打不打得过、每天几次不考虑。
 * 新加了发精灵的地方，要在 direct() 或 steps() 里补上，并把文件名写进 CHECKED，测试会核对。
 */
const fs = require('node:fs'), path = require('node:path'), { generated, root } = require('../src/config.cjs');
/** 已经核对过的、会造出或改变精灵的源文件。bosses、gm、titan 不给玩家发，store 里那只建号时会清空，super-evolution 和 hatch 在下面按规则算。 */
const CHECKED = ['akexiya', 'anniversary', 'bosses', 'career', 'collect', 'dex', 'fusion', 'game', 'gm', 'hatch', 'holy-puni', 'main-pets', 'new-year', 'newcomer', 'puni', 'sactivity', 'shengting', 'spet', 'store', 'super-evolution', 'titan', 'towers', 'train-door', 'trial', 'wish'];
/** S 级精灵关卡有面板的最后一个编号；之后的只有因子表，进不去。 */
const LAST_PANEL = 203;
const json = n => JSON.parse(fs.readFileSync(path.join(generated, n), 'utf8'));
/** 服务端的规则。extra 只给测试和“补上这只会怎样”用。 */
function load() {
  const P = require('../src/pets.cjs'), Main = require('../data/main-pets.json'); require('../src/main-pets.cjs'); // 后者会补上元素神殿的野生精灵
  const year = fs.existsSync(path.join(root, 'src/new-year.cjs')) ? require('../data/new-year.json') : null;
  const career = fs.existsSync(path.join(root, 'src/career.cjs')) ? require('../data/career.json') : null;
  return { P, Main, year, career, Super: require('../src/super-evolution.cjs'), Spet: json('spet.json'), Trial: json('trial.json'), SActivity: json('sactivity.json'), open: require('../data/sactivity.json').open, Towers: json('towers.json'), Wish: json('wish.json'), Tasks: json('tasks.json'), extra: require('../data/tasks.json'), Story: json('story.json'), book: json('book.json'), essences: json('essences.json'), shop: json('shop.json'), care: json('care.json'), Achieve: json('achieve.json'), Daily: json('daily.json'), bosses: require('../data/bosses.json').bosses, Collect: require('../src/collect.cjs').GROUPS, Newcomer: require('../data/newcomer.json'), Materials: require('../src/materials.cjs'), dark: require('../src/dark.cjs').all, TrainDoor: require('../data/train-door.json') };
}
/** 道具 → 最多能攒到几个；能反复得到的是 Infinity。只管精元、因子、进化材料这些会变成精灵的。 */
function items(R) {
  const n = new Map(), add = (id, c = 1) => n.set(+id, (n.get(+id) || 0) + c), often = id => add(id, Infinity), prizes = l => { for (const [k, id, c = 1] of l) if (k === 1) add(id, c); };
  for (const b of [...R.bosses, ...R.dark]) if (b.essence) add(b.essence);
  for (const g of R.TrainDoor.gates) add(g.essence); add(R.TrainDoor.mystery.essence);
  add(require('../data/puni.json').essence);
  for (const [id, t] of Object.entries(R.Tasks)) for (const [i, c] of t.rewards || R.extra.rewards[id]?.rewards || []) add(i, t.type ? Infinity : c);
  for (const c of [...Object.values(R.Story.chapters), ...Object.values(R.Story.lines)]) for (const s of [...c.stories, ...c.gifts.filter(Boolean)]) prizes(s.prizes);
  for (const g of Object.values(R.Achieve.groups)) for (const [i, c] of g.gifts) add(i, c);
  for (const l of R.book.levels) for (const [k, i, c] of R.book.rewards[l.reward]?.list || []) if (k === 'item') add(i, c);
  for (const g of R.Daily.gifts) for (const [k, i] of g.prizes) if (k === 1) often(i);
  for (const g of Object.values(R.Newcomer.gifts)) for (const [i, c] of g.items || []) add(i, c);
  Object.values(R.Materials.mines).forEach(m => often(m.item)); Object.values(R.Materials.drops).forEach(d => often(d[0])); Object.keys(R.shop.coins).forEach(often); Object.values(R.shop.diamonds).forEach(g => often(g.item));
  for (const [id, d] of Object.entries(R.Spet.designs)) if (id <= LAST_PANEL) often(d.item);
  for (const k of Object.values(R.Trial.kings)) for (const l of k.levels) often(l.base[0]);
  for (const t of Object.values(R.Towers)) for (const [i] of [...t.box, ...t.floors.flatMap(f => f.out)]) often(i);
  for (const [i] of [...R.Wish.signs.flat(), ...R.Wish.wishes.flatMap(w => w.prizes)]) often(i); for (const g of Object.values(R.Wish.goods)) if (g.item) often(g.item);
  return n;
}
/** 直接发到手的：[精灵, 途径, 说明]。 */
function direct(R, have) {
  const { P } = R, out = [], add = (id, how, note) => { if (P.pets[id]) out.push([+id, how, note]); };
  for (const [map, list] of Object.entries(P.wild)) for (const [id] of list) add(id, '野外', P.maps[map]?.name || `地图 ${map}`);
  const from = new Map([[require('../data/puni.json').essence, '谱尼真身'], ...R.bosses.map(b => [b.essence, b.name]), ...R.dark.map(b => [b.essence, `暗黑武斗场的${b.name}`]), ...R.TrainDoor.gates.map(g => [g.essence, `训练师之门${g.name}系擂主`]), [R.TrainDoor.mystery.essence, '训练师之门迷之门弗洛斯']]); for (const [item, e] of Object.entries(R.essences)) if (have.get(+item)) add(e.pet, 'BOSS', `战胜${from.get(+item) || ''}得精元孵化`);
  for (const [id, r] of Object.entries(R.extra.rewards)) if (r.pet) add(r.pet, '任务', R.Tasks[id]?.name || id);
  for (const g of Object.values(R.Newcomer.gifts)) for (const w of ['bag', 'reserve', 'storage']) for (const [id] of g[w] || []) add(id, '新手剧情', '');
  for (const s of Object.values(R.Trial.swaps)) if (s.pet && have.get(s.item) >= s.price) add(s.pet, '精灵王试炼', '王者晶石换');
  add(require('../data/shengting.json').power.pet, '活动', '圣霆·雷伊');
  for (const t of Object.values(R.Towers)) t.floors.forEach((f, i) => f.pet && add(f.pet, '勇者之塔', `打败第 ${i + 1} 层首领 ${f.need} 次`));
  for (const g of Object.values(R.Wish.goods)) if (g.pet) add(g.pet, '星愿漂流瓶', '星愿石换');
  for (const id of R.year?.pets.list || []) add(id, '活动', '欢喜元旦节');
  for (const id of R.open) { const d = R.SActivity.designs[id]; if (!d.origin) add(d.power.pet, '活动', d.name); }
  for (const j of R.career?.jobs || []) add(j.pet, '活动', `重建太空站（${j.name}兑换）`);
  add(require('../data/akexiya.json').pet, '活动', '冰之契约·阿克希亚');
  const ten = require('../data/anniversary.json');
  for (const id of ten.pets.list) add(id, '活动', '十周年汇总（纪念币换）');
  for (const [id] of ten.pools.flat(2)) add(id, '活动', '十周年祈愿树');
  return out;
}
/** 要先有别的精灵才行的：{ need 每组至少有一只, to, how, note }。 */
function steps(R, have) {
  const { P, Super, Main } = R, out = [], add = (need, to, how, note = '') => { if (P.pets[to]) out.push({ need, to: +to, how, note }); }, name = id => P.pets[id]?.name || id;
  for (const [id, c] of Object.entries(P.pets)) {
    if (c.to && !c.evolveFlag && c.evolveLevel) add([[+id]], c.to, '进化', `${name(id)} ${c.evolveLevel} 级`);
    for (const b of P.evolutions[c.evolveFlag] || []) if (!b.item || have.get(b.item) >= b.count) add([[+id]], b.to, '进化', `${name(id)}，进化仓`);
    if (P.pets[c.from] && Object.keys(R.care).some(i => R.care[i].do === 'reset' && have.get(+i))) { let base = +id; while (P.pets[P.pets[base].from]) base = P.pets[base].from; add([[+id]], base, '还原', `${name(id)}用还原药剂`); }
  }
  for (const [id, list] of Object.entries(Super.routes)) for (const r of list) add([[+id]], r.to, '超进化', name(id)); // 材料都能从 BOSS 掉
  add([[300]], 5000, '超进化', '圣灵谱尼的获得页');
  for (const l of Main.lines) add([l.base], l.evo, '超进化', '三主宠');
  for (const r of Main.fusion.recipes) add([[r.main], r.sub], r.pet, '融合', `${name(r.main)}＋${name(r.sub[0])}一族`);
  for (const g of Object.values(R.Collect)) for (const id of g.reward) add(g.need.map(n => [n]), id, '收集计划', g.need.map(name).join('、'));
  for (const id of R.open) { const d = R.SActivity.designs[id]; if (d.origin) add([[d.origin]], d.power.pet, '活动', d.name); }
  for (const [item, f] of Object.entries(R.Spet.factors)) if (have.get(+item) >= f.cost) add(f.need ? [[f.need]] : [], f.pet, 'S 级关卡', '精灵因子换');
  return out;
}
/** 从 start（精灵 → { how, note, via }）推到推不动。图鉴等级奖励要看收集了几种，也在这里算。 */
function spread(rules, start, dex) {
  const got = new Map(start), kinds = new Set(), waiting = new Map(), queue = [], left = rules.map(s => s.need.length), met = rules.map(s => s.need.map(() => false));
  const put = (id, how) => { if (got.has(id)) return; got.set(id, how); queue.push(id); }, fire = i => { const s = rules[i]; put(s.to, { how: s.how, note: s.note, via: s.need[0]?.find(id => got.has(id)) || 0 }); };
  rules.forEach((s, i) => s.need.forEach((any, k) => { for (const id of any) { if (!waiting.has(id)) waiting.set(id, []); waiting.get(id).push([i, k]); } })); queue.push(...got.keys()); rules.forEach((s, i) => { if (!left[i]) fire(i); });
  for (;;) {
    for (let id; (id = queue.shift()) !== undefined;) { const k = dex?.forms[id] || id; if (dex?.listed.has(k)) kinds.add(k); for (const [i, n] of waiting.get(id) || []) if (!met[i][n]) { met[i][n] = true; if (!--left[i]) fire(i); } }
    for (const l of dex?.levels || []) if (kinds.size * 6 >= l.need) for (const id of l.pets) put(id, { how: '图鉴奖励', note: `${l.need} 分`, via: 0 }); if (!queue.length) return got;
  }
}
/** 全部算好：pets 是 精灵 → { how, note, via }；unlock(编号或一组编号) 是补上以后一共能多得到哪几只（含它自己）。 */
function obtainable(R = load()) {
  const have = items(R), start = new Map(); for (const [id, how, note] of direct(R, have)) if (!start.has(id)) start.set(id, { how, note, via: 0 });
  const rules = steps(R, have), dex = { forms: R.book.forms, listed: new Set(R.book.pets), levels: R.book.levels.map(l => ({ need: l.need, pets: (R.book.rewards[l.reward]?.list || []).filter(e => e[0] === 'pet').map(e => e[1]) })).filter(l => l.pets.length) };
  const pets = spread(rules, start, dex), out = new Map(); for (const s of rules) for (const id of new Set(s.need.flat())) { if (!out.has(id)) out.set(id, []); out.get(id).push(s); }
  const unlock = first => { const more = new Set([first].flat().map(Number).filter(id => !pets.has(id))), has = id => pets.has(id) || more.has(id), queue = [...more]; for (let id; (id = queue.shift()) !== undefined;) for (const s of out.get(id) || []) if (!has(s.to) && s.need.every(any => any.some(has))) { more.add(s.to); queue.push(s.to); } return more; };
  return { R, pets, rules, unlock };
}
module.exports = { CHECKED, LAST_PANEL, load, obtainable };
