'use strict';
/**
 * 能量平衡（SActivityTask1Panel）。面板原文：战胜左边的精灵游标向左移动 1～5 个刻度，战胜右边的向右移动 1～5 个刻度；
 * 8≤战胜次数≤12 时游标位于区间 9～11 内即可过关。提示“战胜次数超过12，关卡挑战失败！”“某系能量过高！”（游标顶到头时那一边不能打）。
 * args：[0] 每天几场，[1] 刻度总长（起点在正中），[2][3] 左移的最少最多，[4][5] 右移的最少最多，[8][9] 过关要的战胜次数范围，[10][11] 过关要的游标区间。
 * 面板的操作：1 开局，2 打第几只（参数 1 左、2 右）；3 一键战胜和买次数是花钱的，不做。
 * forever：位 0～7 游标，位 8～15 战胜次数，位 16 已开局。开打就算一场；打输不动。第 13 次战胜仍没过关就清零重来（游标回正中）。
 * 移动几格在范围内等概率、用自己的队伍打，是自定的。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const INIT = 1, FIGHT = 2, LEFT = 1, RIGHT = 2, STARTED = 1 << 16;
const reset = c => Object.assign(c.s, { cursor: c.args[1] >> 1, wins: 0 });
module.exports = {
  cmd: 45761,
  forever: ({ s }) => [s.cursor === undefined ? 0 : (s.cursor | s.wins << 8 | STARTED) >>> 0],
  op(c, what, arg) {
    const { s, t, args } = c; if (what === INIT) { if (s.cursor === undefined) reset(c); return; }
    if (what !== FIGHT || s.cursor === undefined || arg !== LEFT && arg !== RIGHT || (arg === LEFT ? s.cursor <= 0 : s.cursor >= args[1])) return { code: UNMET };
    if (c.used() >= args[0]) return { code: LIMIT };
    return { fight: { pet: t.bosses[arg - 1], tier: 'escape', hp: 500, soften: 0.6, status: 0, tag: arg, started: () => c.use() } };
  },
  ended(c, won, battle, side) {
    const { s, args, random } = c; if (!won || s.cursor === undefined) return;
    const [low, high] = args.slice(side === LEFT ? 2 : 4), step = low + Math.floor(random() * (high - low + 1));
    s.cursor = Math.max(0, Math.min(args[1], s.cursor + (side === LEFT ? -step : step))); s.wins++;
    if (s.wins >= args[8] && s.wins <= args[9] && s.cursor >= args[10] && s.cursor <= args[11]) c.pass(); else if (s.wins > args[9]) reset(c);
  },
};
