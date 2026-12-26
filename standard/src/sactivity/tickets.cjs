'use strict';
/**
 * 通行证小关卡（SActivityTickets1Panel，配置里的 NotPassMould）：种类 9、21 那些活动每场要用的通行证在这里打。
 * 两只对手都打赢过就随机给几张通行证，然后两只重新算。
 * args：[0] 每天几场，[1][2] 一次给几张（最少、最多）。面板的操作：2 打第几只（参数 1、2）；花钱买次数、买通行证的不做。
 * forever：位 0、1 哪只打赢过；daily：今天打了几场。开打就算一场。几张之间等概率、用自己的队伍打，是自定的。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const FIGHT = 2, COUNT = 2, BOTH = 3;
module.exports = {
  cmd: 45763,
  forever: ({ s }) => [s.beaten || 0],
  op(c, what, arg) {
    if (what !== FIGHT || !(arg >= 1 && arg <= COUNT) || (c.s.beaten || 0) >> arg - 1 & 1) return { code: UNMET }; if (c.used() >= c.args[0]) return { code: LIMIT };
    return { fight: { pet: c.t.bosses[arg - 1], tier: 'escape', hp: 500, soften: 0.6, status: 0, tag: arg, started: () => c.use() } };
  },
  ended(c, won, battle, n) {
    const { s, t, args, random } = c; if (!won) return;
    s.beaten = (s.beaten || 0) | 1 << n - 1; if (s.beaten !== BOTH) return;
    s.beaten = 0; return [[t.item, args[1] + Math.floor(random() * (args[2] - args[1] + 1))]];
  },
};
