'use strict';
/**
 * 三主宠：考验、超进化、专属特性、第五技能、专属刻印，以及三个完全体的关卡。官方面板都在客户端里（元素神殿，地图 981），这里补上它们要的命令和计数。
 * 面板按编号读计数和开关：value 与 flag 先看这里，没有的再查存档的 forever 与 bits。
 * 进化后特性和第五技能先锁着（pet.locked），在面板里激活才生效；加这条规则之前就有的精灵没有这个标记，不受影响。
 */
const { Writer } = require('./bytes.cjs'), L = require('./layouts.cjs'), P = require('./pets.cjs'), Marks = require('./marks.cjs'), Super = require('./super-evolution.cjs'), Rewards = require('./rewards.cjs'), Daily = require('./daily.cjs'), { today } = require('./materials.cjs'), Rule = require('../data/main-pets.json');
const { lines, gates: G, powers, redo, temple, custom } = Rule;
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“首发精灵已拥有该专属特性！”“首发精灵已拥有该第五技能！” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, NO_DIAMONDS = 210205, HAS_TRAIT = 1965083, HAS_FIFTH = 1965084;
const now = () => Math.floor(Date.now() / 1000), u32 = (...v) => new Writer().u32(...v).done(), OK = Buffer.alloc(4), die = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), roll = n => Math.random() * 100 < n;
P.wild[temple.map] ??= temple.wild;

/* —— 计数与开关 —— */
/** 过了零点清零的那些。 */
const DAILY = new Set([redo.count, G.star.bits, ...Object.values(G).map(g => g.count), G.pots.state, ...G.pots.minutes.map((_, i) => G.pots.state + 1 + i), ...lines.flatMap(l => [l.game.count, l.game.end])]), SIGNED = new Set(Object.values(powers).map(v => v.today));
const own = p => p.mainPets ??= {}, day = p => own(p).day?.date === today() ? own(p).day : own(p).day = { date: today(), n: {} };
const get = (p, id) => (DAILY.has(id) || SIGNED.has(id) ? day(p).n[id] : p.forever[id]) || 0, set = (p, id, v) => { (DAILY.has(id) || SIGNED.has(id) ? day(p).n : p.forever)[id] = v; };
const all = p => [...p.bag, ...p.reserve, ...p.storage], bit = (p, id, v) => { if (v) p.bits[id] = 1; else delete p.bits[id]; };
/** 某种精灵的这项能力是不是都激活了。官方每个账号只能做一次；这里再进化一只，按钮会重新亮起来。 */
const opened = (p, id, what) => what === 'mark' ? !!own(p).marks?.[id] : all(p).some(x => x.id === id) && all(p).every(x => x.id !== id || !x.locked?.[what]);
const mask = list => list.reduce((n, v, i) => n | (v ? 1 << i : 0), 0), POWERS = ['trait', 'fifth', 'mark'];
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  if (id === redo.flags) return mask(lines.flatMap(l => POWERS.map(k => opened(p, l.evo, k))));
  for (const [pet, v] of Object.entries(powers)) if (v.flags === id) return mask([...pet === '2947' ? [] : [!!p.dex?.[pet]], ...v.cost.map(([k]) => opened(p, +pet, k))]);
  return DAILY.has(id) ? get(p, id) : undefined;
}
/** 特性图标、第五技能、今天签到没有。19372～19375 是把旧材料换成新材料的一次性转换，这里不需要，一律答做过了。 */
function flag(p, id) {
  if (id >= 19372 && id <= 19375) return 1; if (SIGNED.has(id)) return get(p, id);
  for (const l of lines) { if (l.traitBit === id) return opened(p, l.evo, 'trait'); if (l.fifthBit === id) return opened(p, l.evo, 'fifth'); } return undefined;
}

/* —— 考验与关卡的对战 —— */
/** 客户端发来的对手编号 → 是哪一关的第几个。 */
const foes = {};
for (const l of lines) l.trials.forEach((id, i) => { foes[id] = { kind: 'trial', line: l, i, pet: l.foes[i], met: true }; foes[id + 1] = { ...foes[id], met: false }; });
for (const [kind, g] of Object.entries(G)) (g.foes || [g.foe]).forEach((pet, i) => { foes[g.boss + i] = { kind, i, pet }; });
function boss(f) {
  const [level, times] = f.kind === 'trial' ? [f.met ? custom.trial : 100, f.met ? 1 : custom.hard] : custom.foe, p = P.create(f.pet, level, 0, { dv: 31, nature: 0 });
  return { pet: f.pet, level, hp: Math.floor(P.statsOf(p)[0] * times), moves: p.moves.map(m => m.id), rules: {}, coins: 0, exp: Math.floor((P.pets[f.pet].exp || 50) * level / 7), gate: f };
}
/** 开打前的条件。每日次数在开打时扣，不论输赢。 */
const START = {
  trial: (p, f) => f.line.base.includes(p.bag[0].id) && (get(p, f.line.trial) & (1 << f.i) - 1) === (1 << f.i) - 1 ? 0 : UNMET,
  star: p => spend(p, G.star), chain: (p, f) => get(p, G.chain.at) === f.i ? spend(p, G.chain) : UNMET, ore: p => spend(p, G.ore),
  flames: (p, f) => p.bits[G.flames.on] && !(get(p, G.flames.state) & (17 << f.i)) ? 0 : UNMET,
  caves: (p, f) => p.bits[G.caves.on] && now() - get(p, G.caves.start) < G.caves.time && floorOf(p) === f.i >> 1 && !(get(p, G.caves.state) & 1 << f.i) ? 0 : UNMET,
  pots: (p, f) => potState(p, f.i) ? UNMET : 0,
};
function spend(p, g) { const n = get(p, g.count); if (n >= g.limit) return LIMIT; set(p, g.count, n + 1); return 0; }
const floorOf = p => { let n = 0; for (let v = get(p, G.caves.state); v; v >>= 1) n += v & 1; return n >> 1; };
const potState = (p, i) => get(p, G.pots.state) >> i * 2 & 3, setPot = (p, i, v) => set(p, G.pots.state, get(p, G.pots.state) & ~(3 << i * 2) | v << i * 2);
/** 返回 { code } 或 { boss }；不认识的编号返回 null。 */
function fight(p, id) { const f = foes[id]; if (!f) return null; const code = START[f.kind]?.(p, f) || 0; return code ? { code } : { code, boss: boss(f) }; }
/** 赢了之后，返回得到的 [[道具, 数量]]。 */
const WON = {
  trial(p, f) { if (f.line.base.includes(p.bag[0].id)) set(p, f.line.trial, get(p, f.line.trial) | 1 << f.i); },
  /** 每胜一场亮一个印，亮出三角形就能再领 5 个并重置。 */
  star(p) { const g = G.star, v = get(p, g.bits), off = [0, 1, 2, 3, 4, 5].filter(i => !(v >> i & 1)), next = v | 1 << off[die(0, off.length - 1)]; set(p, g.bits, next); if ((next & 21) === 21 || (next & 42) === 42) bit(p, g.ready, 1); return [[g.item, 1]]; },
  chain(p, { i }) { const g = G.chain; set(p, g.at, i < 3 && roll(g.next[i]) ? i + 1 : 0); return [[g.item, g.gain[i]]]; },
  shards(p) { for (let i = 0; i < 4; i++) { const n = get(p, G.shards.bars + i) + die(...G.shards.roll); set(p, G.shards.bars + i, n > G.shards.full ? 0 : n); } },
  ore: () => [[G.ore.hammer, custom.hammers]],
  flames(p, { i }) { set(p, G.flames.state, get(p, G.flames.state) | 1 << i); },
  /** 每层两个对手，只有一个带着寂灭之息；第一个没有就一定在第二个身上。 */
  caves(p, { i }) {
    const g = G.caves, floor = i >> 1, v = get(p, g.state), hit = !!(v & 1 << (i ^ 1)) || roll(50); bit(p, g.hit, hit); set(p, g.state, v | (hit ? 3 << floor * 2 : 1 << i));
    if (hit && floor === 4) leave(p); return hit ? [[g.item, g.gain[floor]]] : [];
  },
  pots(p, { i }) { setPot(p, i, 1); set(p, G.pots.state + 1 + i, now()); },
  flowers(p, { i }) { const v = get(p, G.flowers.state); set(p, G.flowers.state, v & ~(3 << i * 8) | die(1, 3) << i * 8); },
  light(p, { i }) { const g = G.light, n = get(p, g.have) + die(...g.roll[i]), over = n > g.full; bit(p, g.over, over); set(p, g.have, over ? 0 : n); },
};
const leave = p => { bit(p, G.caves.on, 0); set(p, G.caves.state, 0); };
function ended(p, b, won) {
  const f = b.gate; if (!won) { if (f.kind === 'flames') set(p, G.flames.state, get(p, G.flames.state) | 16 << f.i); return []; }
  const got = WON[f.kind](p, f) || []; give(p, got); return got;
}
const give = (p, list) => { for (const [id, n] of list) p.items[id] = (p.items[id] || 0) + n; };
/** 元素神殿的野生精灵掉哪种特训石；别的地图返回 0。 */
function stone(p, foe) { const id = p.map === temple.map && temple.stones[foe]; if (!id || Math.random() >= temple.odds) return 0; give(p, [[id, 1]]); return id; }

/* —— 进化与能力 —— */
const pay = (p, id, n) => { if ((p.items[id] || 0) < n) return NO_ITEM; p.items[id] -= n; return 0; };
/** 2014 年的面板：三关考验都过了，首发直接超进化，不要材料。别的编号返回 null，走超进化表。 */
function evolve(p, pet, id) {
  const l = lines.find(v => v.trialEvo === id); if (!l) return null; if (!l.base.includes(pet.id) || get(p, l.trial) !== 7) return UNMET;
  set(p, l.trial, 0); Super.transform(p, pet, l.evo); return 0;
}
/** 2015 年的面板：用主宠本源换超进化。返回 { code, pet }；别的兑换编号返回 null。 */
function exchange(p, id) {
  const times = Buys.times.find(v => v[4] === id); if (times) return { code: regain(p, times), items: [] };
  if (id === G.shards.exchange) { if (get(p, G.shards.have) < G.shards.cost) return { code: NO_ITEM }; set(p, G.shards.have, get(p, G.shards.have) - G.shards.cost); const items = [[G.shards.item, 1]]; give(p, items); return { code: 0, items }; }
  const l = lines.find(v => v.exchange === id); if (!l) return null; const pet = p.bag.find(x => x.id === l.base[2]); if (!pet) return { code: UNMET };
  const code = pay(p, l.essence, redo.evolve); if (!code) Super.transform(p, pet, l.evo); return { code, pet };
}
/** 激活特性、第五技能，或领专属刻印。price 收费，返回结果码；条件不对时不收。 */
function unlock(p, pet, what, mark, price) {
  if (what === 'mark') { const code = price(); if (!code) { Marks.add(p, mark); (own(p).marks ??= {})[pet.id] = 1; } return code; }
  if (!pet.locked?.[what]) return what === 'trait' ? HAS_TRAIT : HAS_FIFTH; const code = price(); if (code) return code;
  delete pet.locked[what]; if (!Object.keys(pet.locked).length) delete pet.locked; P.learnFifth(pet); return 0;
}
/** 完全体的能力提升面板：每天签到一次，用得到的材料换能力。首发必须是完全体。 */
function power(p, id, n) { const v = powers[id], [what, cost] = v.cost[n - 1] || [], pet = p.bag[0]; if (!what || pet.id !== +id || what === 'mark' && opened(p, +id, 'mark')) return UNMET; return unlock(p, pet, what, lines.find(l => l.full === +id).fullMark, () => pay(p, v.item, cost)); }
function sign(p, id) { const v = powers[id], n = get(p, v.days), gift = v.signs[n]; if (!gift || get(p, v.today)) return { code: LIMIT }; set(p, v.days, n + 1); set(p, v.today, 1); return { code: 0, list: Rewards.give(p, [[v.item, gift[0]], [gift[1], gift[2]]]) }; }

/* —— 花钻石 —— */
const Buys = Rule.diamonds, timesKey = name => name === 'redo' ? redo.count : G[name].count;
/** 商品 → { price, mid, ok? }。先买到中间物品，客户端再发兑换或命令用掉它。 */
const products = {};
for (const [product, mid, price, name] of Buys.times) products[product] = { mid, price, ok: p => get(p, timesKey(name)) > 0 };
products[Buys.relight[0]] = { mid: Buys.relight[1], price: Buys.relight[2] };
Buys.pots.take[2].forEach((price, i) => { products[Buys.pots.take[0] + i] = { mid: Buys.pots.take[1] + i, price }; });
products[Buys.pots.ripen[0]] = { mid: Buys.pots.ripen[1], price: Buys.pots.ripen[2] };
for (const [product, mid, price] of [...Buys.beat, ...Object.values(Buys.whole)]) products[product] = { mid, price };
/** 1104。不归这里管的返回 null。 */
function buy(p, product, n) {
  const g = products[product]; if (!g) return null; if (n !== 1 || g.ok && !g.ok(p)) return { code: UNMET }; if ((p.diamonds || 0) < g.price) return { code: NO_DIAMONDS };
  p.diamonds -= g.price; p.items[g.mid] = (p.items[g.mid] || 0) + 1; return { code: 0, price: g.price };
}
/** 用掉买到的次数：当天用掉的次数减一。 */
function regain(p, [, mid, , name]) { const id = timesKey(name); if (!get(p, id)) return UNMET; const code = pay(p, mid, 1); if (!code) set(p, id, get(p, id) - 1); return code; }
/** 一键完全体：面板买完直接发超进化命令，手里有那张券就用券代替材料。没有券返回 null，走超进化表。 */
function whole(p, pet, id) {
  const g = Buys.whole[id]; if (!g || !p.items[g[1]]) return null; const e = Super.entries.find(v => v.id === id); if (!e.from.includes(pet.id)) return UNMET;
  p.items[g[1]]--; if (e.bit) p.bits[e.bit] = 1; Super.transform(p, pet, e.to); return 0;
}

/* —— 命令 —— */
/** 改动成功就存档并回一个空包；list 是要弹提示的奖励。 */
function done(s, cmd, code, list) { if (s.battle) code ||= UNMET; if (code) return s.error(cmd, code); s.changed(); s.reply(cmd, OK); if (list?.length) { s.reply(8004, L.award(list)); if (list.some(v => v[0] === 1)) s.coins(); } }
/** 三个第五技能小游戏共用：1 开始，2 交成绩，3 VIP 领分（没有 VIP）。 */
const game = l => (s, r) => {
  const op = r.u32(), n = r.u32(), g = l.game, p = s.player; if (op === 3) return done(s, g.cmd, UNMET); if (op === 1) { if (get(p, g.count) >= Rule.games) return done(s, g.cmd, LIMIT); set(p, g.count, get(p, g.count) + 1); own(p).playing = g.cmd; return done(s, g.cmd, 0); }
  if (own(p).playing === g.cmd) { delete own(p).playing; set(p, g.end, now()); const score = Math.min(n, g.max); if (g.item) give(p, [[g.item, score]]); else set(p, g.score, get(p, g.score) + score); } return done(s, g.cmd, 0);
};
/** 积分够了，让首发学会第五技能。 */
const openFifth = l => (s, r) => {
  r.u32(); const g = l.game, p = s.player, pet = s.ownPet(r.u32()); if (pet?.id !== l.evo) return done(s, g.open, UNMET);
  return done(s, g.open, unlock(p, pet, 'fifth', 0, () => { if (g.item) return pay(p, g.item, g.need); if (get(p, g.score) < g.need) return NO_ITEM; set(p, g.score, get(p, g.score) - g.need); return 0; }));
};
const commands = {
  /** 不看地图的挑战：编号。 */
  41129(s, r) { const id = r.u32(); if (s.lesson(id) || require('./shengting.cjs').start(s, id)) return null; const guess = !s.battle && (require('./new-year.cjs').challenge(s.player, id) || require('./puni.cjs').challenge(s.player, id) || require('./holy-puni.cjs').challenge(s.player, id) || require('./akexiya.cjs').challenge(s.player, id) || require('./kings.cjs').challenge(s.player, id)), f = guess || !s.battle && require('./career.cjs').challenge(s.player, id) || (!s.battle && s.player.bag.some(x => x.hp > 0) ? fight(s.player, id) : { code: 11001 }); if (!f) return s.unknown(41129, id); if (f.code) return s.error(41129, f.code); s.changed(); s.beginBattle(require('./bosses.cjs').create(f.boss), 3, f.boss); return null; },
  41080: (s, r) => { const id = r.u32(); return u32(value(s.player, id) ?? (s.player.forever[id] || 0)); },
  /** 正拥有哪些精灵，只回有的；曾经拥有过没有，逐个回。 */
  42011: (s, r) => { const n = Math.min(r.u32(), 500), ids = r.rest().slice(0, n), have = new Set(all(s.player).map(x => x.id)); return new Writer().list(ids.filter(id => have.has(id)), (w, id) => w.u32(id)).done(); },
  46089: (s, r) => { const n = Math.min(r.u32(), 500); return new Writer().list(r.rest().slice(0, n), (w, id) => w.u32(s.player.dex?.[id] ? 1 : 0)).done(); },
  /** 用 5 个特训石激活专属特性：捕捉时间。 */
  43080(s, r) { const pet = s.ownPet(r.u32()), l = lines.find(v => v.evo === pet?.id); return done(s, 43080, l ? unlock(s.player, pet, 'trait', 0, () => pay(s.player, l.stone, Rule.stones)) : UNMET); },
  /** 主宠本源面板。5、6、7：特性、第五技能、刻印（捕捉时间）；8、9：小游戏开始和结算（水、火、草本源，赛尔豆，泰坦之灵）；1～4 是旧材料转换，不需要。 */
  47251(s, r) {
    const op = r.u32(), v = r.rest(), p = s.player;
    if (op === 8) { if (get(p, redo.count) >= redo.games) return done(s, 47251, LIMIT); set(p, redo.count, get(p, redo.count) + 1); own(p).playing = 47251; return done(s, 47251, 0); }
    if (op === 9) { if (own(p).playing !== 47251) return done(s, 47251, UNMET); delete own(p).playing; const n = redo.max.map((m, i) => Math.min(m, v[i] || 0)); Rewards.give(p, [...lines.map((l, i) => [l.essence, n[i]]), [1, n[3]], [Marks.TITAN, n[4]]].filter(e => e[1])); done(s, 47251, 0); return s.coins(); }
    if (op < 5) return OK; const pet = s.ownPet(v[0]), l = lines.find(e => e.evo === pet?.id), what = POWERS[op - 5]; if (!l || !what || what === 'mark' && opened(p, l.evo, 'mark')) return done(s, 47251, UNMET);
    return done(s, 47251, unlock(p, pet, what, l.mark, () => pay(p, l.essence, redo.power)));
  },
  /** 鲁斯王完全体。1 签到；2 能力提升（第几个）；3 收碎片；4 星阵奖励。 */
  42205(s, r) {
    const op = r.u32(), n = r.u32(), p = s.player, g = G.shards; if (op === 1) { const { code, list } = sign(p, 2947); return done(s, 42205, code, list); } if (op === 2) return done(s, 42205, power(p, 2947, n));
    if (op === 3) { const bars = [0, 1, 2, 3].map(i => g.bars + i), sum = bars.reduce((t, id) => t + get(p, id), 0); if (!sum) return done(s, 42205, UNMET); const code = spend(p, g); if (!code) { set(p, g.have, get(p, g.have) + sum); for (const id of bars) set(p, id, 0); } return done(s, 42205, code); }
    if (op !== 4 || !p.bits[G.star.ready]) return done(s, 42205, UNMET); bit(p, G.star.ready, 0); set(p, G.star.bits, 0); const list = [[G.star.item, G.star.bonus]]; give(p, list); return done(s, 42205, 0, list);
  },
  /** 炽焰金刚完全体。1 能力提升；2 开矿（用几个锤子）；3、4 是花钻石的；5：1 签到，2 开始提炼，3 领熔岩之精，4 开始探索，5 探索到时间。 */
  43669(s, r) {
    const op = r.u32(), n = r.u32(), p = s.player, end = (code, list) => done(s, 43669, code, list); if (op === 1) return end(power(p, 2958, n));
    if (op === 3) { const g = G.flames, bit16 = 16 << n - 1, v = get(p, g.state); if (!(n >= 1 && n <= 4) || !(v & bit16)) return end(UNMET); const code = pay(p, Buys.relight[1], 1); if (!code) set(p, g.state, v & ~bit16); return end(code); }
    if (op === 4) { const times = Buys.times.find(v => v[3] === ['ore', 'flames', 'caves'][n - 1]); return end(times ? regain(p, times) : UNMET); }
    if (op === 2) { const g = G.ore, odds = g.odds[n - 1], code = odds ? pay(p, g.hammer, n) : UNMET; if (code) return end(code); const hit = roll(odds), list = hit ? [[g.item, 1]] : []; bit(p, g.hit, hit); give(p, list); return end(0, list); }
    if (op !== 5) return end(UNMET); if (n === 1) { const { code, list } = sign(p, 2958); return end(code, list); }
    const f = G.flames, c = G.caves; if (n === 2) { if (p.bits[f.on]) return end(UNMET); const code = spend(p, f); if (!code) { bit(p, f.on, 1); set(p, f.state, 0); } return end(code); }
    if (n === 3) { if (!p.bits[f.on]) return end(UNMET); const v = get(p, f.state), lit = [0, 1, 2, 3].filter(i => v >> i & 1).length, list = lit ? [[f.item, lit]] : []; bit(p, f.on, 0); set(p, f.state, 0); give(p, list); return end(0, list); }
    if (n === 4) { const code = p.bits[c.on] ? UNMET : spend(p, c); if (!code) { bit(p, c.on, 1); set(p, c.state, 0); set(p, c.start, now()); } return end(code); } if (n === 5) leave(p); return end(n === 5 ? 0 : UNMET);
  },
  /** 蒙娜丽莎完全体。1 能力提升；2 签到；6 收花盆（第几个）；8 领圣洁之花；9 领晨阳之光；3、4、7 是花钻石的。 */
  47257(s, r) {
    const op = r.u32(), n = r.u32(), p = s.player, end = (code, list) => done(s, 47257, code, list); if (op === 1) return end(power(p, 2966, n)); if (op === 2) { const { code, list } = sign(p, 2966); return end(code, list); }
    if (op === 3 || op === 4) {
      const i = n - 1, [, mid] = op === 3 ? Buys.pots.take : Buys.pots.ripen; if (!(i >= 0 && i < 5) || potState(p, i) !== (op === 3 ? 0 : 1)) return end(UNMET); const code = pay(p, mid + (op === 3 ? i : 0), 1); if (code) return end(code);
      if (op === 3) setPot(p, i, 1); set(p, G.pots.state + 1 + i, op === 3 ? now() : 0); return end(0);
    }
    if (op === 7) { const g = Buys.beat[n - 1]; if (!g) return end(UNMET); const code = pay(p, g[1], 1); if (!code) WON.flowers(p, { i: n - 1 }); return end(code); }
    if (op === 6) { const g = G.pots, i = n - 1; if (!(i >= 0 && i < 5) || potState(p, i) !== 1 || now() - get(p, g.state + n) < g.minutes[i] * 60) return end(UNMET); setPot(p, i, 3); const list = [[g.item, g.gain[i]]]; give(p, list); return end(0, list); }
    if (op === 8) { const g = G.flowers, v = get(p, g.state), row = v & 3, col = v >> 8 & 3; if (!row || !col) return end(UNMET); const code = spend(p, g); if (code) return end(code); set(p, g.state, 0); const list = [[g.item, g.grid[(row - 1) * 3 + col - 1]]]; give(p, list); return end(0, list); }
    if (op === 9) { const g = G.light, sum = get(p, g.have); if (!sum) return end(UNMET); const code = spend(p, g); if (code) return end(code); set(p, g.have, 0); const list = [[g.item, sum]]; give(p, list); return end(0, list); } return end(UNMET);
  },
};
for (const l of lines) { commands[l.game.cmd] = game(l); commands[l.game.open] = openFifth(l); }
module.exports = { buy, whole, Rule, foes, NO_ITEM, LIMIT, UNMET, HAS_TRAIT, HAS_FIFTH, value, flag, fight, ended, stone, evolve, exchange, commands };
