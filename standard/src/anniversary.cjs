'use strict';
/**
 * 十周年汇总（2019-06）：星辰之中的祈愿树，和开宝箱、用十周年纪念币兑换。数值在 data/anniversary.json。
 * 面板读的计数：104838 累计祈愿几次；104839 领奖标记（位 2、3 祈愿树进度，4～7 开箱里程碑，9～11 主宠，13 水晶）；104840 依次是本周清完几个奖池、三组奖池各用第几套（每项四位）；
 * 104841～104843 三组奖池抽到过哪几件；104844 累计开箱；104845 第 6～11 位强化道具；104853 第 1～19 位圣刻印和装饰，第 21 位起每四位是可换两次的装饰换了几次；
 * 10735 今天还能祈愿几次；1031、1032 刚抽中的是第几件。位标记 1000443：本周奖池定好了。皮肤和新基地小屋没有做，换不了。日期按北京时间。
 */
const P = require('./pets.cjs'), L = require('./layouts.cjs'), Daily = require('./daily.cjs'), Marks = require('./marks.cjs'), Rewards = require('./rewards.cjs'), { Writer } = require('./bytes.cjs'), Rule = require('../data/anniversary.json');
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, OK = Buffer.alloc(4);
const COIN = 1720197, TICKET = 1720198, FILLED = 1000443, ENERGY_GLOBAL = 220;
const clock = { now: () => Math.floor(Date.now() / 1000) };
const date = () => new Date((clock.now() + 8 * 3600) * 1000).toISOString().slice(0, 10);
/** 奖池每周五换（面板上写着），以那个周五作这一周的编号。 */
const friday = () => { const d = new Date((clock.now() + 8 * 3600) * 1000); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 2) % 7); return d.toISOString().slice(0, 10); };
const own = p => p.anniversary ??= { wishes: 0, opened: 0, bits: 0, boosts: 0, shop: 0, twice: 0 };
const today = p => own(p).day?.date === date() ? own(p).day : own(p).day = { date: date(), wished: 0, wins: 0 };
function week(p, random = Math.random) {
  const o = own(p); if (o.week?.id === friday()) return o.week;
  return o.week = { id: friday(), done: 0, wished: 0, sets: [0, 1, 2].map(() => 1 + Math.floor(random() * 3)), got: [0, 0, 0], last: [0, 0] };
}
const left = p => Math.max(0, Math.min(Rule.wish.daily - today(p).wished, Rule.wish.weekly - week(p).wished));
const VALUES = {
  104838: p => own(p).wishes, 104839: p => own(p).bits, 104840: p => week(p).done | week(p).sets.reduce((n, v, i) => n | v << 4 * (i + 1), 0),
  104841: p => week(p).got[0], 104842: p => week(p).got[1], 104843: p => week(p).got[2], 104844: p => own(p).opened, 104845: p => own(p).boosts,
  104853: p => own(p).shop + own(p).twice * 2 ** 20, 10735: p => left(p), 1031: p => week(p).last[0], 1032: p => week(p).last[1],
};
const value = (p, id) => VALUES[id]?.(p);
/** 奖品可能是精灵、刻印或道具；返回给客户端弹窗的 [[编号, 数量]]。 */
function give(p, id, n, nextCatchTime) {
  if (id < 100000 && P.pets[id]) { const pet = P.create(id, 1, nextCatchTime()); p.storage.push(pet); Daily.record(p, Daily.KIND.PET); return { code: 0, list: [], pet }; }
  if (Marks.isMark(id)) Marks.add(p, id, n); else Rewards.give(p, [[id, n]]); return { code: 0, list: [[id, n]] };
}
/** 祈愿树：0 定本周奖池，1～3 在第几组奖池抽，4～6 奖池清完后把剩下的次数换成礼品券，7、8 领进度奖励。 */
function wish(p, op, nextCatchTime, random = Math.random) {
  const o = own(p), w = week(p, random);
  if (op === 0) { p.bits[FILLED] = 1; return { code: 0, list: [] }; }
  if (op === 7 || op === 8) {
    const [need, id, n] = Rule.custom.milestones[op - 7], bit = 1 << (op - 6);
    if (o.wishes * Rule.custom.energyPerWish < need) return { code: UNMET }; if (o.bits & bit) return { code: TAKEN }; o.bits |= bit; return give(p, id, n, nextCatchTime);
  }
  const times = left(p); if (!times) return { code: LIMIT };
  if (op >= 4 && op <= 6) { today(p).wished += times; w.wished += times; o.wishes += times; return give(p, TICKET, times, nextCatchTime); }
  const group = op - 1, set = w.sets[group] - 1, pool = Rule.pools[group]?.[set]; if (!pool || w.done !== group) return { code: UNMET };
  const rest = pool.map((_, i) => i).filter(i => !(w.got[group] >> set * 6 + i & 1)); if (!rest.length) return { code: UNMET };
  const i = rest[Math.floor(random() * rest.length)]; w.got[group] |= 1 << set * 6 + i; today(p).wished++; w.wished++; o.wishes++;
  w.last = [group * 18 + set * 6 + i + 1, i + 1]; if (rest.length === 1) w.done++;
  return give(p, pool[i][0], pool[i][1], nextCatchTime);
}
/** 花纪念币；不够返回 false。 */
function pay(p, price) { if ((p.items[COIN] || 0) < price) return false; p.items[COIN] -= price; return true; }
/** 宝箱：1 用礼品券开，2 用纪念币开，3～6 四档累计奖励（成就和称号自动记），9 第 150 次的水晶。 */
function box(p, op, nextCatchTime, random = Math.random) {
  const o = own(p);
  if (op === 1 || op === 2) {
    if (op === 1) { if (!(p.items[TICKET] > 0)) return { code: NO_ITEM }; p.items[TICKET]--; } else if (!pay(p, Rule.box.coins)) return { code: NO_ITEM };
    o.opened++; const [id, n] = Rule.box.list[Math.floor(random() * Rule.box.list.length)]; return give(p, id, n, nextCatchTime);
  }
  const crystal = op === 9, need = crystal ? Rule.box.crystal[0] : Rule.box.milestones[op - 3], bit = 1 << (crystal ? 12 : op); // 第 4～7 位和第 13 位（从 1 数）
  if (!need || o.opened < need) return { code: UNMET }; if (o.bits & bit) return { code: TAKEN }; o.bits |= bit;
  return crystal ? give(p, Rule.box.crystal[1], 1, nextCatchTime) : { code: 0, list: [] };
}
/** 一次性兑换：标记记在 field 的第 at 位（从 1 数）。 */
function once(p, field, at, price, id, nextCatchTime) {
  const o = own(p), bit = 1 << at - 1; if (o[field] & bit) return { code: TAKEN }; if (!pay(p, price)) return { code: NO_ITEM }; o[field] |= bit; return give(p, id, 1, nextCatchTime);
}
const pet = (p, n, next) => Rule.pets.list[n - 1] ? once(p, 'bits', 8 + n, Rule.pets.price, Rule.pets.list[n - 1], next) : { code: UNMET };
const boost = (p, n, next) => Rule.boosts.list[n - 6] ? once(p, 'boosts', n, Rule.boosts.price, Rule.boosts.list[n - 6], next) : { code: UNMET };
/** 6～8 圣系刻印，10～19 装饰；1～5 皮肤和 9 基地小屋没有做。 */
function shop(p, n, next) {
  if (Rule.marks.list[n - 6]) return once(p, 'shop', n, Rule.marks.price, Rule.marks.list[n - 6], next);
  const d = Rule.decorations[n - 10]; if (!d) return { code: UNMET }; const [id, price, most] = d;
  if (most === 1) return once(p, 'shop', n, price, id, next);
  const o = own(p); if (o.twice >= most) return { code: LIMIT }; if (!pay(p, price)) return { code: NO_ITEM }; if (++o.twice === most) o.shop |= 1 << n - 1; return give(p, id, 1, next);
}
/** 打赢一场给纪念币，每天有上限；不弹提示。 */
function spoils(p) { const d = today(p); if (d.wins < Rule.custom.winsPerDay) { d.wins++; Rewards.give(p, [[COIN, Rule.custom.win]]); } }
const ACTIONS = { 26: wish, 27: box, 28: pet, 29: boost, 39: shop };
const commands = {
  /** 全服公共计数：哪一组、几个、各个子编号。只有祈愿树的进度（第 220 组）有人管，本地服按自己的祈愿次数算。 */
  41534(s, r) {
    const key = r.u32(), n = Math.min(r.u32(), 100); if (key !== ENERGY_GLOBAL) return s.unknown(41534, key);
    return new Writer().list(Array(n).fill(own(s.player).wishes * Rule.custom.energyPerWish), (w, v) => w.u32(v)).done();
  },
  43310(s, r) {
    const sub = r.u32(), n = r.u32(), act = ACTIONS[sub]; if (!act) return s.unknown(43310, sub);
    const out = s.battle ? { code: UNMET } : act(s.player, n, () => s.store.nextCatchTime(s.player)); if (out.code) return s.error(43310, out.code);
    s.changed(); if (out.pet) s.reply(8004, L.award([], out.pet)); else if (out.list.length) s.reply(8004, L.award(out.list)); return OK;
  },
};
module.exports = { Rule, clock, value, wish, box, pet, boost, shop, spoils, commands, COIN, TICKET, NO_ITEM, LIMIT, UNMET, TAKEN, ENERGY_GLOBAL };
