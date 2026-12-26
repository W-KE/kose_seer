'use strict';
/** 钻石任务：每日、每周目标攒活跃度，再领活跃度奖励。目标与奖励来自官方配置；玩法还没做的目标如实显示 0，不代为完成。 */
const path = require('node:path'), { generated } = require('./config.cjs'), Tasks = require('./tasks.cjs');
const { goals, gifts } = require(path.join(generated, 'daily.json'));
/** 目标统计的事（官方编号）：登录、通关泰坦矿洞、通关一层经验训练场、学习力战场、勇者之塔、许愿、战胜六界神王殿、战胜精灵王试炼、精灵养成、完成每日任务、获得精灵、打赢精灵、通关精灵因子关卡。 */
const KIND = { LOGIN: 1, TITAN: 2, EXP: 3, STUDY: 4, TOWER: 5, WISH: 6, KING: 7, TRIAL: 9, CARE: 10, DONE: 11, PET: 13, WIN: 14, FACTOR: 16 }, DAY = 1, WEEK = 2;
/** 客户端现成提示：“没有完成任务不能领奖品！”“已经领取过奖励！” */
const UNDONE = 10043, TAKEN = 10061;
/** 以周一作为这一周的编号。 */
const monday = (d = new Date()) => { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7); return `${m.getFullYear()}-${m.getMonth() + 1}-${m.getDate()}`; };
const week = p => p.week?.date === monday() ? p.week : p.week = { date: monday(), count: {}, done: [], gifts: [] };
const book = (p, period) => period === WEEK ? week(p) : Tasks.day(p);
/** 登录每天只算一次，其他每次加 n。 */
function record(p, kind, n = 1) { for (const b of [Tasks.day(p), week(p)]) b.count[kind] = kind === KIND.LOGIN ? 1 : (b.count[kind] || 0) + n; }
const of = period => goals.filter(g => g.period === period), rewards = period => gifts.filter(g => g.period === period);
const points = (p, period) => of(period).reduce((n, g) => n + (book(p, period).done.includes(g.id) ? g.points : 0), 0);
/** 面板数据：活跃度，已领奖励（按位），各目标 [编号, 已做, 要做, 0 去完成 / 1 可交 / 2 已交]。 */
function view(p, period) {
  const b = book(p, period); return { points: points(p, period), gifts: b.gifts.reduce((n, i) => n | 1 << i - 1, 0), goals: of(period).map(g => { const n = Math.min(g.need, b.count[g.kind] || 0); return [g.id, n, g.need, b.done.includes(g.id) ? 2 : n >= g.need ? 1 : 0]; }) };
}
function finish(p, period, id) {
  const b = book(p, period), g = of(period).find(x => x.id === id); if (b.done.includes(id)) return TAKEN; if (!g || (b.count[g.kind] || 0) < g.need) return UNDONE;
  b.done.push(id); if (period === DAY) record(p, KIND.DONE); return 0;
}
function gift(p, period, i) {
  const b = book(p, period), g = rewards(period)[i - 1]; if (!g || points(p, period) < g.need) return { code: UNDONE }; if (b.gifts.includes(i)) return { code: TAKEN }; b.gifts.push(i); p.diamonds += g.diamonds; return { code: 0, prizes: g.prizes };
}
module.exports = { goals, gifts, KIND, DAY, WEEK, UNDONE, TAKEN, monday, record, view, finish, gift };
