'use strict';
/**
 * 领地争夺。16 块领地，第一轮把空白的都占下来（可以雇精灵派驻），第二轮连胜敌方首领，然后按士气值判定有没有领地叛变；没有就过关。用自己的精灵打。
 * args：[0][1] 每天几场（两个面板读同一个编号，合着算），[2] 我方领地的颜色（格子值），[3～10] 雇 1～8 号精灵各几个金币，[11～18] 派驻它们各加多少士气，
 *   [19] 一键算几回合（付费，不做），[20] 第二轮要连胜几场，[21][22] 总回合数的两个分界，[23～25] 三档各加多少士气，[29][30] 打赢两只金币精灵得几到几个，[31] 基础士气。
 * 对手 bosses：[0～7] 可雇的八只（只当头像），[8] 敌方首领，[9～11] 领地守卫，[12][13] 金币精灵。
 * 操作：3 参数 1 铺地图、2 看过规则；4 打某块领地；5 雇精灵；6 派驻（参数 = 格号 << 8 | 精灵号）；7 开始第二轮；8 打金币精灵 1、2；10 打首领。
 * forever：[0] 第 0 字节轮次（0、1），位 8 地图铺好了，位 9 看过规则；[1][2] 每格 4 位：0 空白、1／2 蓝／红、3～10 派驻着 1～8 号精灵；
 *   [3][4] 每格 4 位守卫（0～2）；[5] 每只精灵 4 位：0 没雇、1 雇了、2 派出去了；[6] 低 16 位连胜场数，高 16 位总回合数；[7～10] 每格一字节士气；[11] 位 0、1 两只金币精灵打过了。
 * 玩家资料 1025：第 0 字节叛变了几块（第 1 字节“渎职”不做，恒为 0）。
 * 规则说明：round1 占据所有空白领地；round2 连胜首领（15、33 号活动要单精灵，只让首发出战），中途失败重新连胜；回合越少士气涨得越多；失败重置时士气不清空。
 * 说明没写的是自定的：有敌方领地的活动（5、6）开局我方 4、敌方 4、空白 8，别的开局我方、空白各 8，敌方领地可以打也可以不打；士气上限 100，
 *   每块我方领地以（100 − 士气）% 的概率叛变；有叛变就重铺地图、雇佣清空，金币和攒下的士气留着；次数在开打时扣。付费的购买、一键、直接通关不做。
 */
const { NO_ITEM, LIMIT, UNMET } = require('../sactivity-codes.cjs');
const INIT = 3, TAKE = 4, HIRE = 5, DISPATCH = 6, ASSAULT = 7, COINS = 8, CHIEF = 10, REBEL = 1025;
const CELLS = 16, SPRITES = 8, GUARDS = 3, SENT = 2, FULL = 100;
const ITEMS = { 5: 1720939, 6: 1720941, 15: 1721205, 33: 1721995 }, SINGLE = new Set([15, 33]), ENEMIES = new Set([5, 6]);
const between = (low, high, random) => low + Math.floor(random() * (high - low + 1));
const ours = (args, v) => v === args[2] || v > SENT;
/** 铺地图。 */
function deal(c) {
  const { s, id, args, random } = c, mine = args[2], cells = ENEMIES.has(id) ? [...Array(4).fill(mine), ...Array(4).fill(3 - mine), ...Array(8).fill(0)] : [...Array(8).fill(mine), ...Array(8).fill(0)];
  for (let i = CELLS - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  Object.assign(s, { round: 0, cells, guards: cells.map(() => between(0, GUARDS - 1, random)), hired: Array(SPRITES).fill(0), wins: 0, turns: 0 });
}
/** 这一格现在的士气。 */
function morale({ s, args }, i) {
  const v = s.cells[i]; return ours(args, v) ? Math.min(FULL, args[31] + (s.morale?.[i] || 0) + (v > SENT ? args[11 + v - 3] : 0)) : 0;
}
function forever(c) {
  const { s } = c, out = Array(12).fill(0); if (!s.cells) return out;
  out[0] = s.round | 1 << 8 | (s.seen ? 1 << 9 : 0);
  for (let i = 0; i < CELLS; i++) { out[1 + (i >> 3)] |= s.cells[i] << i % 8 * 4; out[3 + (i >> 3)] |= s.guards[i] << i % 8 * 4; out[7 + (i >> 2)] |= morale(c, i) << i % 4 * 8; }
  s.hired.forEach((v, i) => { out[5] |= v << i * 4; }); out[6] = s.wins | s.turns << 16; out[11] = s.coins || 0;
  return out.map(v => v >>> 0);
}
const daily = c => [c.used(), c.used()];
const info = ({ s }) => s.rebels ? { [REBEL]: s.rebels } : {};
function fight(c, pet, tag, more) {
  if (c.used() >= c.args[0]) return { code: LIMIT };
  return { fight: { pet, tag, started: () => { c.use(); delete c.s.rebels; }, ...more } };
}
function op(c, what, arg) {
  const { s, t, id, args, p } = c;
  if (what === INIT && (arg === 1 || arg === 2)) { if (!s.cells) deal(c); if (arg === 2) s.seen = true; return; }
  if (!s.cells || s.passed) return { code: UNMET };
  if (what === COINS && (arg === 1 || arg === 2)) return (s.coins || 0) >> arg - 1 & 1 ? { code: UNMET } : fight(c, t.bosses[11 + arg], { coin: arg }, { tier: 'chase' });
  if (what === CHIEF && arg === 1 && s.round === 1) return fight(c, t.bosses[8], { chief: true }, { tier: 'chase', ...SINGLE.has(id) && { team: p.bag.slice(0, 1) } });
  if (s.round !== 0) return { code: UNMET };
  if (what === TAKE) { const i = arg - 1; if (!(i >= 0 && i < CELLS) || ours(args, s.cells[i])) return { code: UNMET }; return fight(c, t.bosses[9 + s.guards[i]], { cell: i }, { tier: 'chase' }); }
  if (what === HIRE) {
    if (arg < 1 || arg > SPRITES || s.hired[arg - 1]) return { code: UNMET }; const price = args[2 + arg], item = ITEMS[id];
    if ((p.items[item] || 0) < price) return { code: NO_ITEM }; p.items[item] -= price; s.hired[arg - 1] = 1; return;
  }
  if (what === DISPATCH) {
    const i = (arg >>> 8) - 1, n = arg & 255; if (!(i >= 0 && i < CELLS) || n < 1 || n > SPRITES || s.cells[i] !== args[2] || s.hired[n - 1] !== 1) return { code: UNMET };
    s.cells[i] = SENT + n; s.hired[n - 1] = SENT; return;
  }
  if (what !== ASSAULT || arg !== 1 || s.cells.includes(0)) return { code: UNMET };
  s.round = 1; s.wins = 0; s.turns = 0;
}
/** 第二轮打够了：士气按总回合数上涨，再逐块判定叛变。 */
function settle(c) {
  const { s, args, random } = c, bonus = args[s.turns <= args[21] ? 23 : s.turns <= args[22] ? 24 : 25];
  s.morale = Array.from({ length: CELLS }, (_, i) => Math.min(FULL, (s.morale?.[i] || 0) + bonus));
  const rebels = s.cells.filter((v, i) => ours(args, v) && random() * FULL >= morale(c, i)).length;
  if (!rebels) { s.passed = true; c.pass(); return; }
  deal(c); s.rebels = rebels;
  for (const [other, v] of Object.entries(c.p.sact || {})) if (+other !== c.id && ITEMS[other]) for (const state of Object.values(v.tasks)) delete state.rebels;
}
function ended(c, won, battle, { cell, coin, chief }) {
  const { s, args, random } = c; if (!s.cells) return;
  if (chief) { if (s.round !== 1) return; if (!won) { s.wins = 0; s.turns = 0; return; } s.wins++; s.turns = Math.min(65535, s.turns + battle.round); if (s.wins >= args[20]) settle(c); return; }
  if (!won) return;
  if (cell !== undefined) { if (s.round === 0 && !ours(args, s.cells[cell])) s.cells[cell] = args[2]; return; }
  s.coins = (s.coins || 0) | 1 << coin - 1; if (s.coins !== 3) return; s.coins = 0; return [[ITEMS[c.id], between(args[29], args[30], random)]];
}
module.exports = { cmd: 45762, forever, daily, info, op, ended };
