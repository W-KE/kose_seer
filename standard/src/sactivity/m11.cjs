'use strict';
/**
 * 点火（疾风、灵草是同一套，只换了图和说法）：打赢右侧精灵随机点亮五个里的一个，五个全亮过关。
 * 面板文字的规则：点到已经亮着的，当前没锁定的全部熄灭；锁定的不会再被点到、也不会熄灭；一个累计被点亮 args[1] 次后锁定。
 * args：[0] 每天几场，[1] 累计几次后锁定。
 * forever：第 0～19 位是五个各累计点亮几次（各 4 位），第 25～29 位是哪几个亮着。20～24 位是付钱锁定的，不做。
 * 操作：21 参数 1 挑战。21 参数 2（一键）、22（付钱锁定）、19（直接过关）不做。
 * 对手强度是自定的；随机是在没锁定的里面等概率抽。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const FIGHT = 21, KINDS = 5, ALL = 31, LIT = 25;
const counts = s => s.count || Array(KINDS).fill(0);
module.exports = {
  cmd: 45764,
  forever: ({ s }) => [counts(s).reduce((word, n, i) => word | n << 4 * i, (s.lit || 0) << LIT) >>> 0],
  op(c, what, arg) {
    if (what !== FIGHT || arg !== 1 || c.s.lit === ALL) return { code: UNMET }; if (c.used() >= c.args[0]) return { code: LIMIT };
    return { fight: { pet: c.t.bosses[0], tier: 'escape', started: () => c.use() } };
  },
  ended(c, won) {
    const { s, args, random } = c; if (!won) return;
    const n = s.count = [...counts(s)], locked = n.reduce((mask, v, i) => v >= args[1] ? mask | 1 << i : mask, 0), open = [...n.keys()].filter(i => !(locked >> i & 1)), i = open[Math.floor(random() * open.length)];
    if ((s.lit || 0) >> i & 1) s.lit &= locked; else { s.lit = (s.lit || 0) | 1 << i; n[i]++; }
    if (s.lit === ALL) c.pass();
  },
};
