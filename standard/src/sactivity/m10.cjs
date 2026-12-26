'use strict';
/**
 * 寻物答题：点场景里的位置，出来一只精灵和一道选择题；答对了它变弱，答错变强，打赢掉几个通关道具，攒够过关。用自己的精灵打。
 * args：[0] 每天几场，[1] 通关要几个，[2][3] 打赢掉几到几个，[4] 题目数，[5 起] 每题的正确选项（1～3，题目文字在客户端）。
 * 对手 bosses：四只。
 * 操作：17 参数 0 出题，参数 1～3 答题；18 开打。面板先读玩家资料（编号见 INFO，客户端配置的 PlayerInfo）：第 0 字节题号，第 2 字节第几只对手。
 * forever：[0] 通关道具数。
 * 答错时对手体力加倍（4399 攻略 202110 沃卡奥拉：2000 变 4000，另带 220 固伤，固伤没有做）。
 * 面板和说明没写的是自定的：题目和对手随机；出了题没打完前不换；只认第一次答案；次数在开打时扣。
 * 付费的购买次数、道具、一键不做。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs'), { foes: Foes } = require('../../data/sactivity.json');
const ASK = 17, FIGHT = 18, WRONG = 2, OPTIONS = 3;
/** 各活动出题用的玩家资料编号。几个活动共用一个，出题时清掉别的活动没打完的题。 */
const INFO = { 10: 1144, 13: 1145, 15: 1146, 17: 1154, 26: 1163, 37: 1193, 88: 1193, 99: 1193 };
const between = (low, high, random) => low + Math.floor(random() * (high - low + 1));
const forever = ({ s }) => [s.items || 0];
const info = ({ s, id }) => s.quiz ? { [INFO[id]]: (s.quiz.q | s.quiz.boss << 16) >>> 0 } : {};
function op(c, what, arg) {
  const { s, t, args, random } = c, quiz = s.quiz;
  if ((s.items || 0) >= args[1]) return { code: UNMET };
  if (what === ASK && arg === 0) {
    if (c.used() >= args[0]) return { code: LIMIT };
    for (const [other, v] of Object.entries(c.p.sact || {})) if (+other !== c.id && INFO[other] === INFO[c.id]) for (const state of Object.values(v.tasks)) delete state.quiz;
    s.quiz ??= { q: between(1, args[4], random), boss: between(1, t.bosses.length, random) }; return;
  }
  if (what === ASK) { if (!quiz || arg > OPTIONS) return { code: UNMET }; quiz.answer ??= arg; return; }
  if (what !== FIGHT || arg !== 1 || !quiz?.answer) return { code: UNMET }; if (c.used() >= args[0]) return { code: LIMIT };
  return { fight: { pet: t.bosses[quiz.boss - 1], tier: 'chase', ...quiz.answer !== args[4 + quiz.q] && { hp: Foes.chase.hp * WRONG }, tag: {}, started: () => c.use() } };
}
function ended(c, won) {
  const { s, args, random } = c; delete s.quiz; if (!won) return;
  s.items = Math.min(args[1], (s.items || 0) + between(args[2], args[3], random)); if (s.items >= args[1]) c.pass();
}
module.exports = { cmd: 45764, forever, info, op, ended };
