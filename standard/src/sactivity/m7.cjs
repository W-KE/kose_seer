'use strict';
/**
 * 挑战模式：依次打五只精灵走到终点。先选模式：稳定模式每只要胜 args[1] 场，打输不清进度；快速模式每只胜一场，打输从头来。用自己的精灵打。
 * args：[0] 每天几场，[1] 稳定模式每只要胜几场。对手 bosses：按顺序的五只。
 * 操作：13 参数 1（稳定）、2（快速）选模式，参数 3 切换模式（进度清掉，回到选模式）；14 打当前这一只。
 * forever：[0] 第 0 字节模式（0 未选），第 1 字节打过几只，第 2 字节当前这只赢了几场。
 * 面板和说明没写的是自定的：次数在开打时扣；快速模式打输后模式保留；直接换选另一个模式也清进度。付费的购买次数、道具、一键、直接通关不做。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const CHOOSE = 13, FIGHT = 14, STEADY = 1, FAST = 2, RESET = 3;
const forever = ({ s }) => [((s.mode || 0) | (s.step || 0) << 8 | (s.wins || 0) << 16) >>> 0];
const clear = s => Object.assign(s, { step: 0, wins: 0 });
function op(c, what, arg) {
  const { s, t, args } = c, finished = (s.step || 0) >= t.bosses.length;
  if (what === CHOOSE) {
    if (finished || arg < STEADY || arg > RESET) return { code: UNMET };
    const mode = arg === RESET ? 0 : arg; if (mode !== s.mode) { clear(s); s.mode = mode; } return;
  }
  if (what !== FIGHT || arg !== 1 || !s.mode || finished) return { code: UNMET }; if (c.used() >= args[0]) return { code: LIMIT };
  return { fight: { pet: t.bosses[s.step || 0], tier: 'chase', tag: { mode: s.mode, step: s.step || 0 }, started: () => c.use() } };
}
function ended(c, won, battle, { mode, step }) {
  const { s, t, args } = c; if (s.mode !== mode || (s.step || 0) !== step) return;
  if (!won) { if (mode === FAST) clear(s); return; }
  s.wins = (s.wins || 0) + 1; if (s.wins < (mode === STEADY ? args[1] : 1)) return;
  s.step = step + 1; s.wins = 0; if (s.step >= t.bosses.length) c.pass();
}
module.exports = { cmd: 45762, forever, op, ended };
