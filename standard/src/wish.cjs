'use strict';
/**
 * 星愿漂流瓶：每周七次签到，按当天在线时间给许愿次数（5、15、30、60、90、120 分钟各得 1、2、3、5、7、10 次），星愿石换精灵、道具、刻印。
 * 许愿五种，每种连着失败几次，成功率就按官方表升几档，第十次必成；成功后从头算。
 * 面板读的计数：20235 本周签到几次，201345 今天签过没有，12231 今天许愿几次，12462 这次登录之前今天在线多少秒，201346 五种各连着失败几次（每种四位）。
 */
const path = require('node:path'), P = require('./pets.cjs'), L = require('./layouts.cjs'), Marks = require('./marks.cjs'), Rewards = require('./rewards.cjs'), Daily = require('./daily.cjs'), { generated } = require('./config.cjs'), { today } = require('./materials.cjs');
const { signs, wishes, goods } = require(path.join(generated, 'wish.json'));
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, OK = Buffer.alloc(4), STONE = 1720852, STEPS = [[120, 10], [90, 7], [60, 5], [30, 3], [15, 2], [5, 1]];
const SIGNS = 20235, SIGNED = 201345, WISHES = 12231, ONLINE = 12462, MISSES = 201346, SHOW = 3993, WEEKLY = 2, limits = Object.fromEntries(Object.entries(goods).map(([id, g]) => [g.count, +id]));
const clock = { now: () => Math.floor(Date.now() / 1000) }, midnight = () => { const d = new Date(clock.now() * 1000); return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()) / 1000); };
/** 签到和限量每周五零点重新开始（面板上写着），以那个周五作这一周的编号。 */
const friday = () => { const d = new Date(clock.now() * 1000); return today(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 2) % 7)); };
const own = p => p.wish ??= { misses: [0, 0, 0, 0, 0], bought: {} }, day = p => own(p).day?.date === today() ? own(p).day : own(p).day = { date: today(), times: 0, signed: 0, online: 0 }, week = p => own(p).week?.date === friday() ? own(p).week : own(p).week = { date: friday(), signs: 0, bought: {} };
/** 正在游戏里的玩家：{ session 哪条连接, login 登录时间, since 在线时间记到了哪一刻 }。不进存档。 */
const inside = new WeakMap();
/** 把上次记到现在的在线时间补进今天的合计，返回今天在线几秒。 */
function online(p) { const o = inside.get(p), d = day(p), now = clock.now(); if (o) { d.online += Math.max(0, now - Math.max(o.since, midnight())); o.since = now; } return d.online; }
/** 登录程序会开几条短连接，换设备登录时旧连接也晚一步才断，所以只有当前这条断开才算离开。返回是不是。 */
const enter = (p, session) => { online(p); inside.set(p, { session, login: clock.now(), since: clock.now() }); }, leave = (p, session) => { if (inside.get(p)?.session !== session) return false; online(p); return inside.delete(p); };
const allowed = p => STEPS.find(([m]) => online(p) >= m * 60)?.[1] || 0, bought = (p, id) => (goods[id].reset === WEEKLY ? week(p) : own(p)).bought;
/** 面板读的计数；不归这里管的返回 undefined。客户端会给 12462 加上这次登录以来的时间。 */
function value(p, id) {
  if (limits[id]) return bought(p, limits[id])[limits[id]] || 0; if (id === SIGNS) return week(p).signs; if (id === SIGNED) return day(p).signed; if (id === WISHES) return day(p).times;
  if (id === ONLINE) return Math.max(0, online(p) - (clock.now() - (inside.get(p)?.login || clock.now()))); return id === MISSES ? own(p).misses.reduce((n, v, i) => n | v << i * 4, 0) : undefined;
}
/** 签到：只能签本周的下一次，每天一次。 */
function sign(p, n) { const w = week(p), d = day(p); if (d.signed) return { code: TAKEN }; if (n !== w.signs + 1 || !signs[n - 1]) return { code: UNMET }; d.signed = 1; w.signs = n; return { code: 0, list: Rewards.give(p, signs[n - 1]) }; }
/** 许愿：第几种。失败没有东西，也算一次许愿。 */
function wish(p, kind, random = Math.random) {
  const w = wishes[kind - 1], d = day(p), misses = own(p).misses; if (!w) return { code: UNMET }; if (d.times >= allowed(p)) return { code: LIMIT }; d.times++; Daily.record(p, Daily.KIND.WISH);
  if (random() * 1000 >= w.odds[misses[kind - 1]]) { misses[kind - 1]++; return { code: 0, list: [] }; } misses[kind - 1] = 0;
  let roll = random() * w.prizes.reduce((n, x) => n + x[2], 0); const [id, n] = w.prizes.find(x => (roll -= x[2]) < 0); return { code: 0, list: give(p, id, n) };
}
const give = (p, id, n) => { if (Marks.isMark(id)) for (let i = 0; i < n; i++) Marks.add(p, id); else Rewards.give(p, [[id, n]]); return [[id, n]]; };
/** 用星愿石换：精灵每种一次，道具和刻印每周限量。 */
function swap(p, id, nextCatchTime) {
  const g = goods[id], got = bought(p, id); if ((got[id] || 0) >= g.limit) return { code: LIMIT }; if ((p.items[STONE] || 0) < g.price) return { code: NO_ITEM }; p.items[STONE] -= g.price; got[id] = (got[id] || 0) + 1;
  if (!g.pet) return { code: 0, list: give(p, g.item, g.n) }; const pet = P.create(g.pet, 1, nextCatchTime()); p.storage.push(pet); Daily.record(p, Daily.KIND.PET); return { code: 0, list: [], pet };
}
/** 42395 的 109：兑换编号。 */
function buy(s, id) { const { code, list, pet } = s.battle ? { code: UNMET } : swap(s.player, id, () => s.store.nextCatchTime(s.player)); if (code) return s.error(42395, code); s.changed(); s.reply(42395, OK); s.reply(8004, L.award(list, pet)); }
const commands = {
  /** 1 签到，第几次；2 许愿，第几种。许愿的奖品带编号 3993，客户端等动画播完再弹。 */
  45801(s, r) {
    const op = r.u32(), n = r.u32(), p = s.player; if (op !== 1 && op !== 2) return s.unknown(45801, op); const { code, list } = s.battle ? { code: UNMET } : op === 1 ? sign(p, n) : wish(p, n); if (code) return s.error(45801, code); s.changed();
    if (list.length) s.reply(8004, L.award(list, null, op === 2 ? SHOW : 0)); s.reply(45801, OK);
  },
};
module.exports = { signs, wishes, goods, STONE, NO_ITEM, LIMIT, UNMET, TAKEN, clock, enter, leave, allowed, value, sign, wish, buy, commands };
