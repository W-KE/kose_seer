'use strict';
/**
 * 轮盘挑战（SActivityTask26Panel）。面板原文：“当前精灵的战胜回合数，决定了你下一次挑战的精灵。战胜所有精灵，即可通过此关卡。”
 * 十只精灵排成一圈，只能打光标所在的那只；打赢记下战胜，光标向后走这场的回合数那么多格（面板按结算里的回合数播动画，必须一致）。
 * 走到打过的精灵上可以再打一次，为的是继续走。打输不动。
 * args：[0] 每天几场。面板的操作：12 参数 1 进场定位、3 挑战；参数 2 一键战胜和 13 是花钱的，不做。
 * forever：位 0～9 战胜过哪几只，位 16～23 光标在第几只（1～10，0 是还没进场），位 24～31 上一场赢了用的回合数。
 * 起点固定在第一只、用自己的队伍打，是自定的。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
const MOVE = 12, ENTER = 1, FIGHT = 3, COUNT = 10, ALL = (1 << COUNT) - 1, BYTE = 255;
module.exports = {
  cmd: 45772,
  forever: ({ s }) => [((s.beaten || 0) | (s.pos || 0) << 16 | (s.rounds || 0) << 24) >>> 0],
  op(c, what, arg) {
    const { s, t } = c; if (what !== MOVE) return { code: UNMET }; if (arg === ENTER) { s.pos ||= 1; return; }
    if (arg !== FIGHT || !s.pos) return { code: UNMET }; if (c.used() >= c.args[0]) return { code: LIMIT };
    return { fight: { pet: t.bosses[s.pos - 1], tier: 'escape', hp: 500, soften: 0.6, status: 0, tag: s.pos, started: () => c.use() } };
  },
  ended(c, won, battle, at) {
    const { s } = c; if (!won || s.pos !== at) return;
    s.beaten = (s.beaten || 0) | 1 << at - 1; s.rounds = Math.min(BYTE, battle.round); s.pos = (at - 1 + battle.round) % COUNT + 1; if (s.beaten === ALL) c.pass();
  },
};
