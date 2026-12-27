'use strict';
/**
 * 欢喜元旦节：祖系新星的试炼（找出藏书的精灵，得祖系之书）、元旦热身战（得福气值）、勇士报到处、福气大作战、元旦商店。数值都在 data/new-year.json。
 * 面板读的计数：10588 是今天的试炼，第 1～4 位 1 为正在猜、第 5～8 位找到几次、第 9～12 位书在第几只身上、第 13～16 位猜错过哪几只；207018 第 1～8 位剩几次热身、第 9 位今天开始过；
 * 104665 福气值；104663 报到过哪几天；10589 今天几个福袋，10587 领过哪几档；107145、140006 是福气值和书各兑换过几次，每种四位。位标记 9747：开场对话看过。
 * 一直开放，只有报到按日期。限购和报到每届重算。日期都按北京时间。
 */
const P = require('./pets.cjs'), L = require('./layouts.cjs'), Daily = require('./daily.cjs'), Rewards = require('./rewards.cjs'), Super = require('./super-evolution.cjs'), { Writer } = require('./bytes.cjs'), Rule = require('../data/new-year.json');
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001;
const BOOK = 1718881, TICKET = 1718931, TALKED = 9747, FIRST_FOE = 14977, INTRO = 0, HIDE = 1, GUESS = 2, OK = Buffer.alloc(4), NEW_SEASON = 10 * 86400;
const clock = { now: () => Math.floor(Date.now() / 1000) }, beijing = (more = 0) => new Date((clock.now() + 8 * 3600 + more) * 1000), date = () => beijing().toISOString().slice(0, 10), monthDay = () => `${beijing().getUTCMonth() + 1}-${beijing().getUTCDate()}`;
/** 第几届：新年前十天起算下一届。 */
const season = () => beijing(NEW_SEASON).getUTCFullYear();
const own = p => p.newYear ??= { luck: 0 }, today = p => own(p).day?.date === date() ? own(p).day : own(p).day = { date: date(), found: 0, boss: 0, guessing: 0, wrong: 0, warm: 0, bags: 0, gifts: 0 };
const term = p => own(p).term?.year === season() ? own(p).term : own(p).term = { year: season(), signed: 0, shop: [], books: [] };
const pack = list => Array.from(list, v => v || 0).reduce((n, v, i) => n + v * 16 ** i, 0);
const VALUES = {
  10588: p => { const d = today(p); return d.guessing | d.found << 4 | d.boss << 8 | d.wrong << 12; }, 207018: p => Rule.warmUp.daily - today(p).warm | 1 << 8, 104665: p => own(p).luck, 104663: p => term(p).signed,
  10589: p => today(p).bags, 10587: p => today(p).gifts, 107145: p => pack(term(p).shop), 140006: p => pack(term(p).books),
};
const value = (p, id) => VALUES[id]?.(p), give = (p, list) => ({ code: 0, list: Rewards.give(p, list) }), have = (p, id) => p.items[id] || 0;
/** 对手与首发同级。 */
function boss(p, pet, newYear) {
  const level = Math.max(Rule.custom.minLevel, p.bag[0].level), b = P.create(pet, level, 0, { dv: 15, nature: 0 }); return { pet, level, hp: P.statsOf(b)[0], moves: b.moves.map(m => m.id), rules: {}, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * level / 7), newYear };
}
const ready = p => p.bag.some(x => x.hp > 0) ? 0 : NO_PET;
/** 去打猜的那一只（1～4）。返回结果码或对手。 */
function guess(p, n) { const d = today(p); if (!d.guessing || !d.boss || d.wrong >> n - 1 & 1) return { code: UNMET }; const code = ready(p); return code ? { code } : { boss: boss(p, Rule.trial.foes[n - 1], { guess: n }) }; }
function warmUp(p) { const d = today(p); if (d.warm >= Rule.warmUp.daily) return { code: LIMIT }; const code = ready(p); if (code) return { code }; d.warm++; const { foes } = Rule.warmUp; return { boss: boss(p, foes[Math.floor(Math.random() * foes.length)], { warm: d.warm }) }; }
/** 打完一场，返回得到的 [[道具, 数量]]；福气值不是道具，由面板自己提示。 */
function ended(p, { newYear: { guess: n, warm } }, won, random = Math.random) {
  if (!won) return []; const d = today(p);
  if (warm) { own(p).luck += Rule.warmUp.luck * (random() * 100 < Rule.custom.double ? 2 : 1); return warm <= Rule.warmUp.tickets ? give(p, [[TICKET, 1]]).list : []; }
  if (!d.guessing) return []; if (n !== d.boss) { d.wrong |= 1 << n - 1; return []; } // 打到一半过了零点，这一轮已经清掉了
  Object.assign(d, { guessing: 0, boss: 0, wrong: 0, found: d.found + 1 }); return give(p, [[BOOK, 1]]).list;
}
/** 试炼：0 看过开场，1 藏书，2 开始猜。 */
function trial(p, op) {
  const d = today(p); if (op === INTRO) { p.bits[TALKED] = 1; return { code: 0 }; } if (op !== HIDE && op !== GUESS) return { code: UNMET }; if (d.found >= Rule.trial.daily) return { code: LIMIT };
  if (op === HIDE) d.boss ||= 1 + Math.floor(Math.random() * Rule.trial.foes.length); else if (d.boss) d.guessing = 1; else return { code: UNMET }; return { code: 0 };
}
function signIn(p) {
  const { days, gift, holiday, more } = Rule.signIn, now = monthDay(), i = days.indexOf(now), t = term(p); if (i < 0) return { code: UNMET }; if (t.signed >> i & 1) return { code: TAKEN }; t.signed |= 1 << i; return give(p, [...gift, ...holiday.includes(now) ? more : []]);
}
/** 客户端把分数拆成四位一组，放在第 2、4、6、8 组，其余几组是随机数。 */
const score = v => [1, 3, 5, 7].reduce((n, g, i) => n | (v >>> g * 4 & 15) << i * 4, 0);
function play(p) { if (!have(p, TICKET)) return { code: NO_ITEM }; p.items[TICKET]--; own(p).playing = true; return { code: 0 }; }
function scored(p, v) { if (!own(p).playing) return { code: UNMET }; delete own(p).playing; const n = Math.min(Rule.bags.most, score(v)); today(p).bags += n; own(p).luck += n * Rule.bags.luck; return { code: 0 }; }
function gift(p, n) { const g = Rule.bags.gifts[n - 1], d = today(p); if (!g || d.bags < g[0]) return { code: UNMET }; if (d.gifts >> n - 1 & 1) return { code: TAKEN }; d.gifts |= 1 << n - 1; return give(p, g[1]); }
/** 兑换道具；shop 收福气值，books 收书。 */
function buy(p, kind, n) {
  const e = Rule[kind][n - 1], t = term(p)[kind]; if (!e) return { code: UNMET }; const [price, most, item, count] = e; if ((t[n - 1] || 0) >= most) return { code: LIMIT };
  if (kind === 'shop' ? own(p).luck < price : have(p, BOOK) < price) return { code: NO_ITEM }; if (kind === 'shop') own(p).luck -= price; else p.items[BOOK] -= price; t[n - 1] = (t[n - 1] || 0) + 1; return give(p, [[item, count]]);
}
function adopt(p, n, nextCatchTime) { const { price, list } = Rule.pets, id = list[n - 1]; if (!id) return { code: UNMET }; if (have(p, BOOK) < price) return { code: NO_ITEM }; p.items[BOOK] -= price; const pet = P.create(id, 1, nextCatchTime()); p.storage.push(pet); return { code: 0, list: [], pet }; }
/** 用书超进化；不是这几个编号的返回 undefined。 */
function evolve(p, pet, id) {
  const c = Rule.evolve[id]; if (!c) return undefined; const e = Super.entries.find(v => v.id === id), luck = c.luck || 0; if (!e.from.includes(pet.id)) return UNMET; if (have(p, BOOK) < c.books || own(p).luck < luck) return NO_ITEM;
  p.items[BOOK] -= c.books; own(p).luck -= luck; Super.transform(p, pet, e.to); return 0;
}
/** 花钻石直接得 50 点福气值（商品 255149，先买中间物品 1718933，再兑换 12247）；价格照官方。 */
const LUCK = { product: 255149, item: 1718933, price: 8, exchange: 12247, gain: 50 };
function purchase(p, product, n) {
  if (product !== LUCK.product) return null; if (n !== 1) return { code: UNMET }; if ((p.diamonds || 0) < LUCK.price) return { code: 210205 };
  p.diamonds -= LUCK.price; p.items[LUCK.item] = (p.items[LUCK.item] || 0) + 1; return { code: 0, price: LUCK.price };
}
function redeem(p, id) { if (id !== LUCK.exchange) return null; if (!p.items[LUCK.item]) return { code: NO_ITEM }; p.items[LUCK.item]--; own(p).luck += LUCK.gain; return { code: 0, items: [] }; }
/** 回结果；得到东西就弹提示。 */
function answer(s, cmd, { code, list, pet, boss: foe }) {
  if (code) return s.error(cmd, code); if (pet) Daily.record(s.player, Daily.KIND.PET); s.changed(); s.reply(cmd, OK); if (pet || list?.length) s.reply(8004, L.award(list, pet)); if (foe) s.beginBattle(require('./bosses.cjs').create(foe), 3, foe);
}
const commands = {
  43306(s, r) {
    const kind = r.u32(), n = r.u32(), p = s.player; if (s.battle) return s.error(43306, UNMET);
    const act = { 7: () => [() => ({ code: 0 }), () => signIn(p), () => warmUp(p)][n]?.(), 8: () => play(p), 9: () => scored(p, n), 10: () => gift(p, n), 11: () => buy(p, 'shop', n), 12: () => trial(p, n), 13: () => adopt(p, n, () => s.store.nextCatchTime(p)) }[kind], out = act?.();
    return out ? answer(s, 43306, out) : s.unknown(43306, `${kind}/${n}`);
  },
  45900(s, r) { const kind = r.u32(), n = r.u32(); if (kind !== 4) return s.unknown(45900, kind); return s.battle ? s.error(45900, UNMET) : answer(s, 45900, buy(s.player, 'books', n + 1)); },
};
/** 41129 挑战：编号 14977～14980 是试炼的四只；不是的返回 null。 */
const challenge = (p, region) => region >= FIRST_FOE && region < FIRST_FOE + Rule.trial.foes.length ? guess(p, region - FIRST_FOE + 1) : null;
module.exports = { purchase, redeem, Rule, BOOK, TICKET, NO_ITEM, LIMIT, UNMET, TAKEN, clock, value, score, trial, ended, evolve, challenge, commands };
