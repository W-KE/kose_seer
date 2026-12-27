'use strict';
/**
 * 六界神王殿：每天选一种难度，向六位界王和六界神王各取三颗星。每颗星有一条随机的取胜条件，照条件赢才亮；三星得界神印记，七位全满另有奖励。每天 24 次，输了、没照条件赢也算。
 * 面板读的计数：11410 难度 | 用掉几次 << 8；11411～11414 每位 16 位：星数，三条条件的编号（各四位）。
 * 难度、奖励、条件取自客户端；对手的强度自定，见 data/kings.json。
 */
const path = require('node:path'), P = require('./pets.cjs'), Daily = require('./daily.cjs'), Rewards = require('./rewards.cjs'), { Writer } = require('./bytes.cjs'), { generated } = require('./config.cjs'), { today } = require('./materials.cjs'), { movesOf } = require('./trial.cjs'), Rule = require('../data/kings.json');
const { levels, goods } = require(path.join(generated, 'kings.json'));
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”；没有上架的钻石道具。 */
const NO_DIAMONDS = 210205, NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, OK = Buffer.alloc(4), STATE = 11410, STARS = 3, IMPRINT = 1721558, EXCHANGE = 13070;
/** 十条取胜条件，顺序同客户端的表；f 是打赢时的情形，见 battle.cjs 的 final。 */
const RULES = [f => f.m?.category === 1, f => f.m?.category === 2, f => !!f.m && f.crit, f => f.m?.priority > 0, f => !!f.m?.mustHit, f => f.full, f => f.raised, f => f.round > 6, f => f.round <= 3, f => f.used <= 3];
const own = p => p.kings ??= {}, day = p => own(p).date === today() ? own(p) : p.kings = { date: today(), level: 0, times: 0, stars: [], rules: [] };
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  const at = id - STATE; if (at < 0 || at > 4) return undefined; const d = day(p); if (!d.level) return 0; if (!at) return d.level | d.times << 8;
  const one = i => i < Rule.pets.length ? d.stars[i] | d.rules[i].reduce((n, r, k) => n | r << 4 + k * 4, 0) : 0; return (one(at * 2 - 2) | one(at * 2 - 1) << 16) >>> 0;
}
function draw(random) { const all = RULES.map((_, i) => i + 1); return Array.from({ length: STARS }, () => all.splice(Math.floor(random() * all.length), 1)[0]); }
/** 选难度，每天一次。 */
function choose(p, level, random = Math.random) { const d = day(p); if (d.level || !levels[level - 1]) return UNMET; Object.assign(d, { level, stars: Rule.pets.map(() => 0), rules: Rule.pets.map(() => draw(random)) }); return 0; }
/** 41129 的编号：每种难度连着七个。不归这里管的返回 null，否则 { code } 或 { boss }。 */
function challenge(p, id) {
  const n = id - Rule.first, count = Rule.pets.length; if (n < 0 || n >= count * levels.length) return null; const d = day(p), at = n % count; if (d.level !== Math.floor(n / count) + 1 || d.stars[at] >= STARS) return { code: UNMET }; if (d.times >= Rule.times) return { code: LIMIT }; if (!p.bag.some(x => x.hp > 0)) return { code: 11001 };
  d.times++; const pet = Rule.pets[at], v = Rule.foes[d.level - 1]; return { code: 0, boss: { pet, level: 100, hp: v.hp, moves: movesOf(pet, v.status), rules: { noEqualize: true, noPercent: true }, hooks: { boost: v.hit }, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * 100 / 7), king: { at, level: d.level } } };
}
/** 打完一场，返回得到的 [[道具, 数量]]。战胜就算一次“六界神王”，不管照没照条件。 */
function ended(p, { king: { at, level } }, won, b) {
  if (!won) return []; Daily.record(p, Daily.KIND.KING); const d = day(p); if (d.level !== level || d.stars[at] >= STARS || !RULES[d.rules[at][d.stars[at]] - 1]({ ...b.final, round: b.round, used: b.me.used.size })) return [];
  if (++d.stars[at] < STARS) return []; const v = levels[level - 1]; return Rewards.give(p, [[IMPRINT, v.each + (d.stars.every(n => n >= STARS) ? v.all : 0)]]);
}
/** 1104：买一次当天的挑战次数，或者直接通过一位界王。买完面板发 45767 [33, 哪一位]。不归这里管的返回 null。 */
function buy(p, product, n) {
  const g = Object.values(Rule.diamonds).find(v => v[0] === product); if (!g) return null; const [, item, price] = g, d = day(p);
  if (n !== 1 || !(g === Rule.diamonds.times ? d.times > 0 : d.level)) return { code: UNMET }; if ((p.diamonds || 0) < price) return { code: NO_DIAMONDS };
  p.diamonds -= price; p.items[item] = (p.items[item] || 0) + 1; return { code: 0, price };
}
/** 33、0 用掉买到的次数；33、k 直接通过面板上第 k 位界王（三颗星全亮）。返回结果码。 */
function skip(p, k) {
  const d = day(p), [, item] = k ? Rule.diamonds.pass : Rule.diamonds.times; if (!p.items[item] || (k ? !d.level || !(k >= 1 && k < Rule.pets.length) || d.stars[k] >= STARS : !d.times)) return UNMET;
  p.items[item]--; if (!k) { d.times--; return 0; } d.stars[k] = STARS; const v = levels[d.level - 1]; Daily.record(p, Daily.KIND.KING); Rewards.give(p, [[IMPRINT, v.each + (d.stars.every(n => n >= STARS) ? v.all : 0)]]); return 0;
}
/** 兑换 13070～13075：界神印记换抗性道具。不归这里管的返回 null。 */
function exchange(p, id) { const g = goods[id - EXCHANGE]; if (!g) return null; if ((p.items[IMPRINT] || 0) < g.price) return { code: NO_ITEM }; p.items[IMPRINT] -= g.price; return { code: 0, items: Rewards.give(p, [[g.item, g.n]]) }; }
const commands = {
  /** 32 选难度；33 是买了次数或直接通过以后发来的。 */
  45767(s, r) { const op = r.u32(), n = r.u32(); if (op !== 32 && op !== 33) return s.unknown(45767, op); const code = s.battle ? UNMET : op === 33 ? skip(s.player, n) : choose(s.player, n); if (code) return s.error(45767, code); s.changed(); return OK; },
};
module.exports = { buy, skip, levels, goods, Rule, RULES, IMPRINT, NO_ITEM, LIMIT, UNMET, value, choose, challenge, ended, exchange, commands };
