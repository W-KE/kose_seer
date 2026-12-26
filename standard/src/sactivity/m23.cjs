'use strict';
/**
 * 抽签对决：左边三只是借给玩家的精灵，右边三只是对手。两边各抽一次，用抽到的打抽到的；右边三只都打赢过就过关。args：每天几场。
 * forever：第 0 个字节抽到的左边第几只，第 1 个字节右边第几只，第 16～18 位是右边哪几只打赢过。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const DRAW = 2, FIGHT = 3, COUNT = 3, ALL = 7, pick = (list, random) => list[Math.floor(random() * list.length)];
module.exports = {
  cmd: 45772,
  forever: ({ s }) => [(s.left || 0) | (s.right || 0) << 8 | (s.won || 0) << 16],
  op(c, op, side) {
    const { s, t, random } = c, key = side === 1 ? 'left' : 'right';
    if (op === DRAW) {
      if (side !== 1 && side !== 2) return { code: UNMET }; const pool = [1, 2, 3].filter(i => side === 1 || !((s.won || 0) >> i - 1 & 1)); if (!pool.length) return { code: UNMET };
      s[key] ||= pick(pool, random); const out = Buffer.alloc(4); out.writeUInt32BE(s[key]); return { reply: out };
    }
    if (op !== FIGHT || !s.left || !s.right) return { code: UNMET }; if (c.used() >= c.args[0]) return { code: LIMIT };
    return { fight: { pet: t.bosses[COUNT + s.right - 1], lent: [t.bosses[s.left - 1]], tier: 'duel', tag: s.right, started: () => c.use() } };
  },
  ended(c, won, battle, right) {
    const { s } = c; delete s.left; delete s.right; if (!won) return; s.won = (s.won || 0) | 1 << right - 1; if (s.won === ALL) c.pass();
  },
};
