'use strict';
/**
 * 能量：三只精灵任选，打赢攒能量，满 100 过关。args：[0] 每天几场，[1～3] 三只各给多少能量（面板写明越往右越难、给得越多）。
 * forever：当前能量（0～100）。操作 24，参数 1～3 是打第几只。
 * 对手强度是自定的，从左到右递增；输了不扣能量，但算一场。付费的买次数、一键（参数 4～6）不做。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const FIGHT = 24, FULL = 100, FOES = [{ tier: 'escape', soften: 0.7 }, { tier: 'escape' }, { tier: 'rounds', soften: 1.4 }];
module.exports = {
  cmd: 45764,
  forever: ({ s }) => [s.energy || 0],
  op(c, what, n) {
    if (what !== FIGHT || n < 1 || n > FOES.length || (c.s.energy || 0) >= FULL) return { code: UNMET }; if (c.used() >= c.args[0]) return { code: LIMIT };
    return { fight: { pet: c.t.bosses[n - 1], ...FOES[n - 1], tag: n, started: () => c.use() } };
  },
  ended(c, won, battle, n) {
    if (!won) return; c.s.energy = Math.min(FULL, (c.s.energy || 0) + c.args[n]); if (c.s.energy >= FULL) c.pass();
  },
};
