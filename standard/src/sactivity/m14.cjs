'use strict';
/**
 * 三连战：下方三只精灵全部战胜过一次即过关。用自己的精灵打。
 * args：[0] 每天几场。对手 bosses：三只。
 * forever：[0] 位 0～2 第几只打赢过了（面板按 getBit(值, 1～3) 显示）。
 * 面板说明只有“战胜下方三个精灵即可通过”。自定的：次数在开打时扣，打赢过的不能再打。付费的购买次数、一键、直接通关不做。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const FIGHT = 38, BOSSES = 3;
const forever = ({ s }) => [s.won || 0];
function op(c, what, arg) {
  const { s, t, args } = c;
  if (what !== FIGHT || arg < 1 || arg > BOSSES || (s.won || 0) >> arg - 1 & 1) return { code: UNMET }; if (c.used() >= args[0]) return { code: LIMIT };
  return { fight: { pet: t.bosses[arg - 1], tier: 'chase', tag: arg, started: () => c.use() } };
}
function ended(c, won, battle, n) {
  if (!won) return; c.s.won = (c.s.won || 0) | 1 << n - 1; if (c.s.won === (1 << BOSSES) - 1) c.pass();
}
module.exports = { cmd: 45764, forever, op, ended };
