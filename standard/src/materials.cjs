'use strict';
/** 能源物资：地图上挖矿、采气（每日有次数），以及野生精灵掉落。地点与每日次数取自官方采集表。 */
const path = require('node:path'), { generated } = require('./config.cjs');
/** 采集编号 → { map, item, limit }；drops：精灵 → [道具, 概率]。 */
const mines = require(path.join(generated, 'mines.json')), drops = require('../data/material-drops.json').drops;
/** 客户端现成提示：“已达每日采集上限，明天再来吧！” */
const LIMIT = 11103;
const today = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
/** 今天在这个点采过几次；过了零点重新计。 */
const mined = (p, type) => (p.mined?.day === today() && p.mined.count[type]) || 0;
const give = (p, item, n) => { p.items[item] = (p.items[item] || 0) + n; };
/** 每次采到 1 个（官方产量只在服务端，与怀旧版一致）。成功返回 0。 */
function mine(p, type) {
  const n = mined(p, type); if (n >= mines[type].limit) return LIMIT;
  if (p.mined?.day !== today()) p.mined = { day: today(), count: {} }; p.mined.count[type] = n + 1; give(p, mines[type].item, 1); return 0;
}
/** 打赢野生精灵后的掉落，返回得到的道具编号，没有则为 0。 */
function drop(p, foe, random = Math.random) { const d = drops[foe]; if (!d || random() >= d[1]) return 0; give(p, d[0], 1); return d[0]; }
/** 技能写明的战后奖励：赛尔豆、泰坦之灵每天各 5000；另一种随机给的每天 10 次。返回要弹提示的 [道具, 数量]。 */
const TITAN = 1400352;
function prize(p, got) {
  if (!Object.keys(got).length) return []; if (p.prize?.day !== today()) p.prize = { day: today(), coins: 0, titan: 0, lucky: 0 };
  const cap = (k, top) => { const n = Math.min(got[k] || 0, top - p.prize[k]); p.prize[k] += n; return n; }; p.coins += cap('coins', 5000); let n = cap('titan', 5000); if (got.lucky && p.prize.lucky < 10) { p.prize.lucky++; n += Math.min(got.lucky, 10000); }
  if (n) give(p, TITAN, n); return n ? [[TITAN, n]] : [];
}
module.exports = { prize, today, mines, drops, LIMIT, mined, mine, drop };
