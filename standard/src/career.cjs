'use strict';
/**
 * 重建太空站（职业任务）：消防员、急救师、机械师、护卫队四选一，做职业任务和全民任务拿勋章，兑换本职业的套装、精灵和称号。数值都在 data/career.json。
 * 面板读的计数：8505 初始考验打赢过哪几个（4 位），8506 现在的职业（1～4），15843 最近接的任务，15844 全民任务进度，15851～15854 四个职业各自的进度，
 * 8507 兑换过哪些限一次的奖励（每个职业 5 位：精灵、套装、三个称号），8508～8513 公共商店六样各兑换过几次。进度的位从 0 数起。
 * 另一个面板（注入能量）读 8514～8517（四根能量柱各注了几个）和 8518（领过几级奖励）。
 * 位标记 22991（看过前置剧情）、22997（过了初始考验）由客户端自己写。任务进度按 data 里的周期清零。日期按北京时间。
 */
const P = require('./pets.cjs'), L = require('./layouts.cjs'), Daily = require('./daily.cjs'), Rewards = require('./rewards.cjs'), Rule = require('../data/career.json');
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001;
const ALL = 1707527, OK = Buffer.alloc(4), INIT_DONE = 22997, JOBS = 4, ACCEPT = 4, CHOOSE = 7, CHANGE = 3, STONES = 5;
/** 43677 里四个职业各用一个类别：消防员 6、急救师 8、机械师 9、护卫队 10。43678 的类别：1 公共商店，2～5 四个职业的专属奖励。 */
/** 换职业的花费在兑换 7720 里收：一张钻石券和全能勋章，收完置位 17769，43677 换过去时清掉。 */
const CHANGE_EXCHANGE = 7720, TICKET = 1707559, PAID = 17769;
/** 钻石按钮买到的券。快速完成：任务发 43677 类别 1（职业任务第几步）、2（全民任务第几项），前置考验走兑换 7721。 */
const QUICK_JOB = 1, QUICK_COMMON = 2, QUICK_INTRO = 7721, COMMON_TICKET = 1707557, JOB_TICKET = 1707558;
/** 买勋章和能量：兑换编号（2904 带数量）→ [收哪种券, 给什么]。7727 全能勋章，7728～7731 四种职业勋章，7774～7777 按面板里能量柱的顺序。 */
const BUY = { 7727: [1707560, ALL], ...Object.fromEntries(Rule.jobs.map((j, i) => [7728 + i, [1707532 + i, j.medal]])), ...Object.fromEntries([1707568, 1707569, 1707570, 1707567].map((t, i) => [7774 + i, [t, Rule.energy.items[i]]])) };
const STEP = { 6: 1, 8: 2, 9: 3, 10: 4 }, SHOP = 1;
const clock = { now: () => Math.floor(Date.now() / 1000) };
/** 1970-01-01 是周四，加 3 天后按周一起算。 */
const period = () => Math.floor((Math.floor((clock.now() + 8 * 3600) / 86400) + 3) / Rule.periodDays);
const own = p => p.career ??= { job: 0, intro: 0, claimed: 0, shop: [], titles: {} };
const progress = p => own(p).progress?.n === period() ? own(p).progress : own(p).progress = { n: period(), common: 0, jobs: [0, 0, 0, 0], paid: {}, accepted: 0 };
const VALUES = {
  8505: p => own(p).intro, 8506: p => own(p).job, 8507: p => own(p).claimed, 15843: p => progress(p).accepted, 15844: p => progress(p).common,
  ...Object.fromEntries([0, 1, 2, 3].map(i => [15851 + i, p => progress(p).jobs[i]])), ...Object.fromEntries(Rule.shop.map((_, i) => [8508 + i, p => own(p).shop[i] || 0])),
};
const value = (p, id) => VALUES[id]?.(p);
/** 注入能量：能量道具按面板里能量柱的顺序，注一个走一次兑换 7698～7701；四根各满 FULL 个用 43676 领一级奖励。 */
const INJECT = 7698, FULL = 3, energy = p => own(p).energy ??= { poured: [0, 0, 0, 0], level: 0 };
Rule.energy.items.forEach((_, i) => { VALUES[8514 + i] = p => energy(p).poured[i]; });
VALUES[8518] = p => energy(p).level;
const collecting = p => energy(p).level < Rule.energy.rewards.length;
/** 某张地图额外刷的稀有精灵（刷新表的一行），三级领完就不再刷。 */
const rare = (p, map) => Rule.energy.rare[map] && collecting(p) ? [Rule.energy.rare[map]] : [];
/** 打赢野生精灵另给的能量，返回 [[道具, 数量]]。水之精华和电容球是本来就有的物资掉落，不在这里。 */
function spoils(p, foe, random = Math.random) {
  const d = Rule.energy.drops[foe]; if (!d || !collecting(p)) return []; const got = d.filter(([, chance]) => random() < chance).map(([item]) => [item, 1]); return got.length ? Rewards.give(p, got) : [];
}
/** 从第 from 位起的 count 位。 */
const bits = (from, count = 1) => (1 << count) - 1 << from;
/** 各职业三步任务占哪几位；全民任务四项占哪几位。和面板里的表一致。 */
const STEPS = [[[0], [1], [2, 4]], [[0], [1], [2, 4]], [[0], [1, 4], [5]], [[0], [1, 4], [5, 4]]], COMMON = [[6], [7], [8], [9, 4]];
const masks = list => list.map(([from, count]) => bits(from, count));
const careerMask = job => masks(STEPS[job - 1]).reduce((a, b) => a | b);
/** 整项任务做完才发奖（面板写的“完成此项任务”），一个周期一次。返回要弹的 [[道具, 数量]]。 */
function settle(p) {
  const d = progress(p), got = [], pay = (key, done, list) => { if (done && !d.paid[key]) { d.paid[key] = 1; got.push(...list); } };
  for (let job = 1; job <= JOBS; job++) pay(`j${job}`, (d.jobs[job - 1] & careerMask(job)) === careerMask(job), [[Rule.jobs[job - 1].medal, Rule.reward.job.medal], ...Rule.reward.job.more]);
  masks(COMMON).forEach((m, i) => pay(`c${i + 1}`, (d.common & m) === m, Rule.reward.common));
  return got.length ? Rewards.give(p, got) : got;
}
/** 41129 挑战的各场在 data 的 fights 里：编号起点、各场的精灵、要什么职业（不写不限）、记在哪、从第几位起、对手等级。 */
const where = region => Rule.fights.find(f => region >= f.region && region < f.region + f.pets.length);
const get = (p, f) => f.field === 'intro' ? own(p).intro : f.field === 'common' ? progress(p).common : progress(p).jobs[f.job - 1];
/** 41129 挑战：不归这里管的返回 null。 */
function challenge(p, region) {
  const f = where(region); if (!f) return null; const n = region - f.region, bit = f.bit + n;
  if (f.job && own(p).job !== f.job || get(p, f) >> bit & 1) return { code: UNMET }; if (!p.bag.some(x => x.hp > 0)) return { code: NO_PET };
  const pet = f.pets[n], level = f.level, b = P.create(pet, level, 0, { dv: Rule.custom.dv, nature: 0 });
  return { boss: { pet, level, hp: P.statsOf(b)[0], moves: b.moves.map(m => m.id), rules: {}, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * level / 7), career: { region } } };
}
/** 打完一场，返回得到的 [[道具, 数量]]。 */
function ended(p, { career: { region } }, won) {
  if (!won) return []; const f = where(region), bit = 1 << f.bit + region - f.region;
  if (f.field === 'intro') { own(p).intro |= bit; return own(p).intro === bits(0, f.pets.length) && !own(p).introPaid ? (own(p).introPaid = 1, Rewards.give(p, Rule.reward.intro)) : []; }
  if (f.field === 'common') progress(p).common |= bit; else progress(p).jobs[f.job - 1] |= bit; return settle(p);
}
/** 花券直接完成一步职业任务或一项全民任务。做完的不收券。 */
function quick(p, kind, n) {
  const c = own(p), d = progress(p), mine = kind === QUICK_JOB, ticket = mine ? JOB_TICKET : COMMON_TICKET;
  const step = mine ? STEPS[c.job - 1]?.[n - 1] : COMMON[n - 1]; if (!step) return { code: UNMET };
  const mask = mine ? bits(...step) : masks([step])[0]; if (((mine ? d.jobs[c.job - 1] : d.common) & mask) === mask) return { code: TAKEN }; if (!p.items[ticket]) return { code: NO_ITEM };
  p.items[ticket]--; if (mine) d.jobs[c.job - 1] |= mask; else d.common |= mask; return { code: 0, list: settle(p) };
}
/** 43677：类别, 参数。返回 { code, list }。 */
function task(p, kind, n) {
  const c = own(p), d = progress(p);
  if (kind === CHOOSE) { if (c.job || n < 1 || n > JOBS) return { code: UNMET }; c.job = n; return { code: 0 }; }
  if (kind === CHANGE) { if (!c.job || c.job === n || n < 1 || n > JOBS || !p.bits[PAID]) return { code: UNMET }; delete p.bits[PAID]; c.job = n; return { code: 0 }; }
  if (kind === ACCEPT) { d.accepted = n; return { code: 0 }; }
  if (kind === STONES && n === 1) { d.common |= bits(COMMON[0][0]); return { code: 0, list: settle(p) }; }
  if (kind === QUICK_JOB || kind === QUICK_COMMON) return quick(p, kind, n);
  const job = STEP[kind]; if (!job || job !== c.job) return { code: UNMET };
  // 客户端只为对话和点一点的步骤发包：打架的步骤由对战结果记，不能从这里交
  const step = STEPS[job - 1][n - 1]; if (!step || Rule.fights.some(f => f.field === 'job' && f.job === job && f.bit === step[0])) return { code: UNMET };
  d.jobs[job - 1] |= bits(...step); return { code: 0, list: settle(p) };
}
/** 直接过前置考验：和打完四场一样，奖励照发。 */
function skipIntro(p) {
  const all = bits(0, where(Rule.fights[0].region).pets.length); if (own(p).intro === all) return { code: TAKEN }; if (!p.items[COMMON_TICKET]) return { code: NO_ITEM };
  p.items[COMMON_TICKET]--; own(p).intro = all; if (own(p).introPaid) return { items: [] }; own(p).introPaid = 1; return { items: Rewards.give(p, Rule.reward.intro) };
}
/** 2901、2904 里归这个活动的兑换。不归这里管的返回 null，否则返回 { code } 或换到的 { items }。 */
function swap(p, id, n = 1) {
  if (id === CHANGE_EXCHANGE) return { code: pay(p), items: [] }; if (id === QUICK_INTRO) return skipIntro(p);
  if (BUY[id]) { const [ticket, item] = BUY[id]; if (n < 1 || (p.items[ticket] || 0) < n) return { code: NO_ITEM }; p.items[ticket] -= n; return { items: Rewards.give(p, [[item, n]]) }; }
  const i = id - INJECT, item = Rule.energy.items[i]; if (!item) return null; const e = energy(p);
  if (!collecting(p) || e.poured[i] >= FULL) return { code: UNMET }; if (!p.items[item]) return { code: NO_ITEM }; p.items[item]--; e.poured[i]++; return { items: [] };
}
/** 43676：领当前这一级的奖励，能量柱清空重来。 */
function claim(p) {
  const e = energy(p); if (!collecting(p)) return { code: TAKEN }; if (e.poured.some(n => n < FULL)) return { code: UNMET };
  const list = Rewards.give(p, Rule.energy.rewards[e.level]); e.level++; e.poured = [0, 0, 0, 0]; return { code: 0, list };
}
/** 兑换 7720：付换职业的花费，返回结果码。 */
function pay(p) {
  if (!own(p).job || p.bits[PAID]) return UNMET; if (!p.items[TICKET] || (p.items[ALL] || 0) < Rule.change) return NO_ITEM;
  p.items[TICKET]--; p.items[ALL] -= Rule.change; p.bits[PAID] = 1; return 0;
}
/** 43678：类别, 第几样。 */
function exchange(p, kind, n, nextCatchTime) {
  const c = own(p); const need = (item, count) => (p.items[item] || 0) < count;
  if (kind === SHOP) {
    const e = Rule.shop[n - 1]; if (!e) return { code: UNMET }; const [price, most, item, count] = e; if ((c.shop[n - 1] || 0) >= most) return { code: LIMIT }; if (need(ALL, price)) return { code: NO_ITEM };
    p.items[ALL] -= price; c.shop[n - 1] = (c.shop[n - 1] || 0) + 1; return { code: 0, list: Rewards.give(p, [[item, count]]) };
  }
  const job = kind - 1, j = Rule.jobs[job - 1]; if (!j || job !== c.job || n < 1 || n > 5) return { code: UNMET }; const bit = 1 << (job - 1) * 5 + n - 1; if (c.claimed & bit) return { code: TAKEN };
  const what = n === 1 ? 'pet' : n === 2 ? 'suit' : 'title', [kindOf, price] = what === 'title' ? Rule.price.titles[n - 3] : Rule.price[what], item = kindOf === 'medal' ? j.medal : ALL; if (need(item, price)) return { code: NO_ITEM };
  p.items[item] -= price; c.claimed |= bit;
  if (what === 'title') { c.titles[(job - 1) * 3 + n - 2] = 1; return { code: 0, list: [] }; }
  if (what === 'suit') return { code: 0, list: Rewards.give(p, j.suit.map(id => [id, 1])) };
  const pet = P.create(j.pet, 1, nextCatchTime()); p.storage.push(pet); return { code: 0, list: [], pet };
}
function answer(s, cmd, { code, list, pet }) {
  if (code) return s.error(cmd, code); if (pet) Daily.record(s.player, Daily.KIND.PET); s.changed(); s.reply(cmd, OK); if (pet || list?.length) { s.reply(8004, L.award(list, pet)); if (list.some(v => v[0] === 1)) s.coins(); }
}
const commands = {
  43676(s, r) { r.u32(); return answer(s, 43676, s.battle ? { code: UNMET } : claim(s.player)); },
  43677(s, r) { const kind = r.u32(), n = r.u32(); return answer(s, 43677, s.battle ? { code: UNMET } : task(s.player, kind, n)); },
  43678(s, r) { const kind = r.u32(), n = r.u32(), p = s.player; return answer(s, 43678, s.battle ? { code: UNMET } : exchange(p, kind, n, () => s.store.nextCatchTime(p))); },
};
module.exports = { BUY, QUICK_INTRO, COMMON_TICKET, JOB_TICKET, INJECT, FULL, rare, spoils, swap, claim, Rule, CHANGE_EXCHANGE, TICKET, PAID, pay, ALL, NO_ITEM, LIMIT, UNMET, TAKEN, STEPS, COMMON, careerMask, clock, value, challenge, ended, task, exchange, commands };
