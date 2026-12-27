'use strict';
/**
 * S 级精灵关卡：2021 年 7 月起的一套模板，每只三档（简单、困难、地狱）各五场，通关得精灵因子，因子换精灵、特性、第五技能、专属刻印。
 * 面板（SpetBase*）按编号读四个计数器，编号每只不同，都在 generated/spet.json：progress 第 8～15 位是正在打哪一档、第 16～23 位是打赢了几场；times 今天用掉的次数；fails 这一轮输了几场；gain 第 1、2、3 位是刻印、特性、第五技能领过没有，第 5、6、7 位是三档的扫荡解锁没有。
 * 规则种类：1 不可重复上阵；2 限几回合；3 禁用精灵；4 必须几级；5 一轮里输超过几场就作废；6 一天连胜几次解锁扫荡；7、8 官方没有写内容，不起作用。
 */
const path = require('node:path'), P = require('./pets.cjs'), L = require('./layouts.cjs'), { Writer } = require('./bytes.cjs'), { generated } = require('./config.cjs'), Marks = require('./marks.cjs'), Super = require('./super-evolution.cjs'), { today } = require('./materials.cjs'), Daily = require('./daily.cjs'), { effects } = require('./spet-foes.cjs'), Rule = require('../data/spet.json');
const { designs, factors } = require(path.join(generated, 'spet.json'));
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵”“你的赛尔豆不足” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001, NO_COINS = 10016, COIN_RATE = 100;
const NO_REPEAT = 1, ROUNDS = 2, BANNED = 3, LEVEL = 4, FAILS = 5, STREAK = 6, SINGLE = 1, NOTICE = 1309;
const u32 = (...v) => new Writer().u32(...v).done(), OK = Buffer.alloc(4), counters = new Map();
for (const [id, d] of Object.entries(designs)) for (const k of ['progress', 'times', 'fails', 'gain']) counters.set(d[k], [+id, k]);
const own = p => p.spet ??= {}, day = p => own(p).day?.date === today() ? own(p).day : own(p).day = { date: today(), n: {} };
/** 今天的进度：lv 正在打哪一档（1～3，0 没有），done 赢了几场，fails 输了几场，used 上过场的精灵，times 用掉几次，wins 各档连胜。 */
const state = (p, id) => day(p).n[id] ??= { lv: 0, done: 0, fails: 0, used: [], times: 0, wins: [0, 0, 0] };
const gained = (p, id) => (own(p).gains ??= {})[id] || 0, gain = (p, id, bit) => { gained(p, id); own(p).gains[id] = gained(p, id) | 1 << bit; };
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, n) {
  const hit = counters.get(n); if (!hit) return undefined; const [id, k] = hit; if (k === 'gain') return gained(p, id); const s = own(p).day?.date === today() && own(p).day.n[id]; if (!s) return 0;
  return k === 'progress' ? s.lv && s.lv << 8 | s.done << 16 : s[k];
}
const rulesOf = (d, lv) => d.levels[lv - 1].rules.map(n => [n, ...d.rules[n]]), find = (d, lv, kind) => rulesOf(d, lv).find(r => r[1] === kind), end = s => Object.assign(s, { lv: 0, done: 0, fails: 0, used: [], fighting: false });
/** 能不能打下一场：{ code } 弹通用提示；{ rule, pets } 是哪条规则不满足、哪几只重复；都没有就能打。 */
function check(p, id, lv) {
  const d = designs[id], s = state(p, id); if (!d?.levels[lv - 1] || s.lv && s.lv !== lv) return { code: UNMET }; if (!s.lv && s.times >= d.limit) return { code: LIMIT };
  const [, type] = d.levels[lv - 1].foes[s.done], team = type === SINGLE ? p.bag.slice(0, 1) : p.bag; if (!team.some(x => x.hp > 0)) return { code: NO_PET };
  for (const [n, kind, ...args] of rulesOf(d, lv)) {
    if (kind === NO_REPEAT) { const pets = team.filter(x => s.used.includes(x.id)).map(x => x.id); if (pets.length) return { rule: n, pets }; }
    if (kind === BANNED && team.some(x => args.includes(x.id)) || kind === LEVEL && team.some(x => x.level < args[0])) return { rule: n, pets: [] };
  }
  return { team };
}
function boss(id, lv, s) {
  const d = designs[id], [pet, , tier, text] = d.levels[lv - 1].foes[s.done], v = Rule.foes[lv - 1][tier], e = effects(text, v), p = P.create(pet, 100, 0, { dv: 31, nature: 0 });
  return { pet, level: 100, hp: v.hp, moves: p.moves.map(m => m.id), rules: e.rules, hooks: e.hooks, flatProof: e.flatProof, unknown: e.unknown, limit: find(d, lv, ROUNDS)?.[2] || 0, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * 100 / 7), spet: { id, lv } };
}
/** 输一场：累计超过规定就作废。返回要弹提示的规则号。 */
function lose(d, s, late) {
  const lv = s.lv, max = find(d, lv, FAILS); s.fighting = false; s.fails++; if (max && s.fails > max[2]) { s.wins[lv - 1] = 0; end(s); return max[0]; } return late ? find(d, lv, ROUNDS)[0] : 0;
}
/** 打完一场。notice 留给面板打完后来问“输在哪条规则上”。返回得到的 [[道具, 数量]]。 */
function ended(p, { spet: { id, lv } }, won, battle) {
  const d = designs[id], s = state(p, id); own(p).notice = 0; if (s.lv !== lv) return []; // 打到一半过了零点，这一轮已经清掉了
  if (!won) { const rule = lose(d, s, !!battle.late); if (rule) own(p).notice = id & 255 | rule << 8; return []; }
  s.fighting = false; s.done++; if (find(d, lv, NO_REPEAT)) s.used.push(...[...battle.me.used].map(x => x.id)); const level = d.levels[lv - 1]; if (s.done < level.foes.length) return [];
  const need = Object.values(d.rules).find(r => r[0] === STREAK)?.[1] || Infinity; if (++s.wins[lv - 1] >= need) gain(p, id, 4 + lv); end(s); return pack(p, d, level.out);
}
/** 通关或扫荡一档的产出。扫荡道具的官方说明是“直接完成当前关卡”，所以也算通关一次。 */
const pack = (p, d, n) => { Daily.record(p, Daily.KIND.FACTOR); p.items[d.item] = (p.items[d.item] || 0) + n; return [[d.item, n]]; }, pay = (p, id, n) => { if ((p.items[id] || 0) < n) return NO_ITEM; p.items[id] -= n; return 0; };
/** 激活首发的特性或第五技能，或领专属刻印。返回结果码。 */
function unlock(p, pet, item, what, price) {
  if (!pet.locked?.[what]) return TAKEN; const code = pay(p, item, price); if (code) return code; delete pet.locked[what]; if (!Object.keys(pet.locked).length) delete pet.locked; P.learnFifth(pet); return 0;
}
/** 41283：2、3、4 用因子换刻印、特性、第五技能；5 起是扫荡，每种付法占三个，依次是三档。 */
function trade(p, id, op) {
  const d = designs[id], lead = p.bag[0]; if (!d) return { code: UNMET };
  if (op >= 5) {
    const lv = (op - 5) % 3 + 1, way = Math.floor((op - 5) / 3), s = state(p, id), cost = d.sweep[lv - 1] || [], item = cost.length < 3 ? cost[0] : cost[way]; if (!item || way > 2 || s.lv || !(gained(p, id) >> 4 + lv & 1)) return { code: UNMET }; if (s.times >= d.limit) return { code: LIMIT };
    const code = pay(p, item, 1); if (code) return { code }; s.times++; return { code, list: pack(p, d, d.levels[lv - 1].out) };
  }
  const what = [, , 'mark', 'trait', 'fifth'][op], price = d.price[what]; if (!price || lead?.id !== d.pet || gained(p, id) >> op - 1 & 1) return { code: UNMET };
  const code = what === 'mark' ? pay(p, d.item, price) : unlock(p, lead, d.item, what, price); if (!code) { if (what === 'mark') Marks.add(p, d.mark); gain(p, id, op - 1); } return { code };
}
const LOCK = { trait: 1, fifth: 1 }, designOf = Object.fromEntries(Object.entries(designs).map(([id, d]) => [d.pet, +id]));
/* —— 花钻石 —— 商品、价格、兑换编号都照官方表：[商品, 价格, 中间物品, 兑换编号] */
const NO_DIAMONDS = 210205, KINDS = ['direct', 'factor', 'times'], products = {}, exchanges = {};
for (const [id, d] of Object.entries(designs)) {
  d.shop.exchange.forEach(([product, price, item, exchange], i) => { if (price > 0 && exchange) exchanges[exchange] = products[product] = { id: +id, kind: KINDS[i], price, item, exchange }; });
  for (const [product, price, item] of d.shop.sweep) if (price > 0) products[product] = { id: +id, kind: 'sweep', price, item };
}
const factorOf = pet => Object.values(factors).find(f => f.pet === pet);
/** 至尊获得过、或者这只只能领一次且已经有了。 */
const owned = (p, id) => !!own(p).direct?.[id] || !!(factorOf(designs[id].pet)?.once && p.dex?.[designs[id].pet]);
/** 1104：扫荡券直接到手，别的先买到中间物品。不归这里管的返回 null。 */
function buy(p, product, n) {
  const g = products[product]; if (!g) return null; const many = g.kind === 'sweep' || g.kind === 'factor';
  if (!(n >= 1 && n <= (many ? 999 : 1)) || g.kind === 'times' && !state(p, g.id).times || g.kind === 'direct' && owned(p, g.id)) return { code: UNMET };
  if ((p.diamonds || 0) < g.price * n) return { code: NO_DIAMONDS }; p.diamonds -= g.price * n; p.items[g.item] = (p.items[g.item] || 0) + n; return { code: 0, price: g.price * n };
}
/** 至尊获得给 1 级精灵，特性、第五技能、专属刻印一起开（给什么是推断的）。不归这里管的返回 null。 */
function exchange(p, exchangeId, nextCatchTime) {
  const g = exchanges[exchangeId]; if (!g) return null; const d = designs[g.id], have = p.items[g.item] || 0; if (!have) return { code: NO_ITEM };
  if (g.kind === 'times') { const s = state(p, g.id); if (!s.times) return { code: UNMET }; p.items[g.item]--; s.times--; return { code: 0, items: [] }; }
  if (g.kind === 'factor') { p.items[g.item] = 0; p.items[d.item] = (p.items[d.item] || 0) + have; return { code: 0, items: [[d.item, have]] }; }
  if (owned(p, g.id)) return { code: TAKEN }; p.items[g.item]--; (own(p).direct ??= {})[g.id] = 1;
  const pet = P.create(d.pet, 1, nextCatchTime()); P.learnFifth(pet); (p.bag.length < 6 ? p.bag : p.storage).push(pet); Daily.record(p, Daily.KIND.PET);
  if (d.mark) Marks.add(p, d.mark); for (const bit of [1, 2, 3]) gain(p, g.id, bit); return { code: 0, pet, items: d.mark ? [[d.mark, 1]] : [] };
}
/** 41413 因子背包：1 换精灵，每颗因子另收 100 赛尔豆，有前置形态的由首发进化而来；2 特性；3 第五技能。回 u32：特性、第五技能已经有了是 1。 */
function compose(s, item, op) {
  const p = s.player, f = factors[item], lead = p.bag[0]; if (!f) return { code: UNMET };
  if (op === 1) {
    if (f.once && p.dex?.[f.pet]) return { code: TAKEN }; if (f.need && lead?.id !== f.need) return { code: UNMET }; if ((p.items[item] || 0) >= f.cost && p.coins < f.cost * COIN_RATE) return { code: NO_COINS }; const code = pay(p, item, f.cost); if (code) return { code }; p.coins -= f.cost * COIN_RATE;
    let pet = lead; if (f.need) Super.transform(p, pet, f.pet); else { pet = P.create(f.pet, 1, s.store.nextCatchTime(p)); p.storage.push(pet); } pet.locked = { ...f.trait && { trait: 1 }, ...f.fifth && { fifth: 1 } }; if (!Object.keys(pet.locked).length) delete pet.locked; P.learnFifth(pet); return { code, pet, fresh: !f.need };
  }
  const what = op === 2 ? 'trait' : op === 3 ? 'fifth' : null; if (!what || !f[what] || lead?.id !== f.pet) return { code: UNMET }; const code = unlock(p, lead, item, what, f[what]); if (code === TAKEN) return { code: 0, had: 1 };
  if (!code && designOf[f.pet]) gain(p, designOf[f.pet], op); return { code, had: 0 };
}
/** 玩家资料里归这里管的数（41206 按编号问）。只有 1309（刚才输在哪条规则上）有内容，问过就清。 */
function info(p, n) { if (n !== NOTICE) return undefined; const v = own(p).notice || 0; own(p).notice = 0; return v; }
const commands = {
  /** 能不能打：第几只，第几档。回：不满足的规则号，重复上阵的精灵。 */
  41284(s, r) { const c = s.battle ? { code: UNMET } : check(s.player, r.u32(), r.u32()); if (c.code) return s.error(41284, c.code); return new Writer().u32(c.rule || 0).list(c.pets || [], (w, id) => w.u32(id)).done(); },
  /** 打下一场；第二个数是 0 为放弃这一轮。第一场开打时扣次数。 */
  41282(s, r) {
    const id = r.u32(), lv = r.u32(), p = s.player; if (!designs[id] || s.battle) return s.error(41282, UNMET); const now = state(p, id);
    if (!lv) { if (now.lv) now.wins[now.lv - 1] = 0; end(now); s.changed(); return OK; }
    if (now.fighting) { lose(designs[id], now); if (!now.lv) { s.changed(); return s.error(41282, UNMET); } } // 上一场没打完就断线了，算输
    const c = check(p, id, lv); if (!c.team) return s.error(41282, c.code || UNMET); if (!now.lv) Object.assign(now, { lv, times: now.times + 1 }); now.fighting = true; own(p).notice = 0; s.changed();
    s.reply(41282, OK); const b = boss(id, lv, now); if (b.unknown.length) s.log('没做的对手特效', designs[id].name, b.unknown.join('；')); s.beginBattle(require('./bosses.cjs').create(b), 3, b, c.team, true);
  },
  41283(s, r) { const { code, list } = s.battle ? { code: UNMET } : trade(s.player, r.u32(), r.u32()); if (code) return s.error(41283, code); s.changed(); s.reply(41283, OK); if (list) s.reply(8004, L.award(list)); },
  41413(s, r) { const { code, pet, fresh, had = 0 } = s.battle ? { code: UNMET } : compose(s, r.u32(), r.u32()); if (code) return s.error(41413, code); s.changed(); s.reply(41413, u32(had)); if (pet) s.coins(); if (fresh) s.reply(8004, L.award([], pet)); else if (pet) s.reply(2508, L.updateProp([pet])); },
};
module.exports = { buy, exchange, products, designs, factors, Rule, NO_ITEM, LIMIT, UNMET, TAKEN, NO_COINS, value, info, check, boss, ended, commands };
