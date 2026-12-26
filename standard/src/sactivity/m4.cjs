'use strict';
/**
 * 用活动精灵连胜三场：借给玩家对手名单里的第一只（就是面板左边那只，规则文字写的“使用某某战胜三个精灵”），右边三只各打赢一次过关，顺序不限。args：每天几场。
 * forever：第 0～2 位是右边哪几只打赢过。面板的操作：23 打第几只（参数 1～3）；21、22 和 23 的参数 4～6 是付钱的，不做。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const FIGHT = 23, COUNT = 3, ALL = 7;
module.exports = {
  cmd: 45761,
  forever: ({ s }) => [s.won || 0],
  op(c, op, n) {
    const { s, t } = c; if (op !== FIGHT || !(n >= 1 && n <= COUNT) || (s.won || 0) >> n - 1 & 1) return { code: UNMET }; if (c.used() >= c.args[0]) return { code: LIMIT };
    return { fight: { pet: t.bosses[n], lent: [t.bosses[0]], tier: 'solo', tag: n, started: () => c.use() } };
  },
  ended(c, won, battle, n) {
    const { s } = c; if (!won) return; s.won = (s.won || 0) | 1 << n - 1; if (s.won === ALL) c.pass();
  },
};
