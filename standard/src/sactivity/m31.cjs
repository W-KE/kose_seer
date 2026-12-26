'use strict';
/**
 * 限定回合：抽一个对手和一个回合数，正好在那个回合打赢记一胜，胜够场数过关。args：每天几场、要胜几场、回合数的下限和上限。
 * forever：第 0 个字节抽到第几个对手，第 1 个字节回合数，第 2 个字节胜场。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs'), { rounds: Rule } = require('../../data/sactivity.json');
const GO = 11, DRAW = 1, FIGHT = 2, between = (low, high, random) => low + Math.floor(random() * (high - low + 1));
module.exports = {
  cmd: 45778,
  forever: ({ s }) => [(s.boss || 0) | (s.need || 0) << 8 | (s.wins || 0) << 16],
  op(c, op, arg) {
    const { s, t, random, args } = c; if (op !== GO) return { code: UNMET };
    if (arg === DRAW) { if (!s.boss) { s.boss = between(1, t.bosses.length, random); s.need = between(Math.max(Rule.low, args[2]), Math.min(Rule.high, args[3]), random); } return; }
    if (arg !== FIGHT || !s.boss) return { code: UNMET }; if (c.used() >= args[0]) return { code: LIMIT };
    return { fight: { pet: t.bosses[s.boss - 1], tier: 'rounds', limit: s.need, tag: s.need, started: () => c.use() } };
  },
  ended(c, won, battle, need) {
    const { s, args } = c; delete s.boss; delete s.need; if (!won || battle.round !== need) return; s.wins = (s.wins || 0) + 1; if (s.wins >= args[1]) c.pass();
  },
};
