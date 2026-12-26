'use strict';
/**
 * 历练之路（SActivityTask2Panel）。17 个格子分五列（1～3、4～7、8～11、12～15、16～17），沿路线一列一列往前打，走到最后一列打赢就过关。
 * 格子先翻开再打，每列只能翻开一个；第一列随便翻，之后只能翻路线上接着的格子，而且要先进阶到那一列。走到断头路算失败，回到第一列（进阶保留）。
 * 进阶靠气力值，在“与本体对战”里按本阶段的规则赢得。四个阶段的规则是面板原文：
 *   一、坚持超过若干回合（无论胜败）；二、战胜且暴击不少于若干次；三、战胜且每回合都先手；四、战胜 3 命的本体。气力值进阶时清空。
 *   二、三的原文没提胜负，按提示“未按规则击败boss”要求打赢。
 * args：[0] 每天几场（两种对战共用：面板两处读的是同一个计数的低字节），[1] 每天能返回第一列几次，[2] 路线组，[5][6] 一次得几点气力值，[8～11] 四次进阶各要几点，[12] 回合数，[13] 暴击次数。
 *   [3]、[4]、[7] 用不上（[4] 与 [0] 相同，[7] 是一键战胜的点数）。
 * 面板的操作：8 返回第一列，9 翻开格子，10 打翻开的格子，11 打本体（参数 1），12 进阶；一键战胜和买次数是花钱的，不做。
 * forever：[0] 当前格子，[1] 翻开过的格子，[2] 打赢过的格子（第 n 格是位 n-1），[3] 位 0～7 进阶了几次、8～15 气力值。
 * daily 两项是同一个编号：低字节今天打了几场，第 1 字节今天返回了几次。
 * 玩家资料 1025：刚打完的格子是断头路时为 1（面板弹“选择了一条错误的道路”），和密室逃生共用同一项。
 * 自定的：对手强度（不带属性技能）；暴击那一阶段本体体力很厚、下手很轻，且一半回合露出破绽（挨打必定暴击），否则凑不够次数；
 * 先手那一阶段本体速度降六级、没有先制；回合那一阶段本体体力加厚。气力值在范围内等概率。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs');
/** 客户端活动配置里的路线组（MouldType 种类 2 的 Routes）。 */
const ROADS = {
  1: ['1 4 8 13 16', '1 6 9 15', '1 7 11 15 17', '2 4 8 15', '2 5 10 15 16', '3 7 8 12', '3 6 11 15 16'],
  2: ['1 7 10 14 16', '1 4 8 12', '2 5 9 13', '2 5 10 14 17', '2 6 8 14', '3 7 8 12', '3 6 11 15 17'],
  3: ['1 4 8 12 16', '1 5 10 13', '2 6 9 13', '2 4 8 13 17', '2 5 8 14', '3 7 8 12', '3 4 8 15 16'],
  4: ['1 6 9 12 16', '1 4 10 13', '2 7 9 12', '2 4 8 13 17', '2 5 10 14', '3 7 8 12', '3 5 11 15 16'],
};
for (const k in ROADS) ROADS[k] = ROADS[k].map(r => r.split(' ').map(Number));
const BACK = 8, FLIP = 9, FIGHT = 10, CHALLENGE = 11, EVOLVE = 12, LAST = 4, STAGES = 4, NODES = 17, BOSS = 17, RETURN = 256, DEAD = 1, BYTE = 255;
const SURVIVE = 0, CRIT = 1, SWIFT = 2, OPEN = 0.5;
const column = n => n >= 16 ? LAST : Math.floor(n / 4), bits = list => list.reduce((v, n) => v | 1 << n - 1, 0);
/** 走过 path 之后能接着走的格子。 */
const next = (args, path) => [...new Set(ROADS[args[2]].filter(r => r.length > path.length && path.every((n, i) => r[i] === n)).map(r => r[path.length]))];
const fights = c => c.used() % RETURN, returns = c => Math.floor(c.used() / RETURN);
const reset = s => Object.assign(s, { pos: 0, open: [], path: [] });
function fight(c, pet, tag, more) { if (fights(c) >= c.args[0]) return { code: LIMIT }; return { fight: { pet, tier: 'escape', hp: 500, soften: 0.6, status: 0, tag, ...more, started: () => { c.p.sactEscape = 0; c.use(); } } }; }
/** 本体对战：各阶段的强度和要记的数。 */
function challenge(c) {
  const stage = c.s.stage || 0;
  const more = [
    { hp: 6000, soften: 0.3, status: 0 },
    { hp: 8000, soften: 0.15, status: 0, hooks: { begin: b => { b.foe.eff.level.openCrit = b.random() < OPEN; }, filter: (b, from, n, { crit }) => { if (crit) b.sactCrits = (b.sactCrits || 0) + 1; return n; } } },
    // 每回合开头看上一回合是谁先出手，最后一回合在打完时看
    { status: 0, rules: { stages: [0, 0, 0, 0, -6, 0] }, hooks: { noPrio: true, begin: b => { if (b.round && !b.me.first) b.sactLate = true; } } },
    { hp: 350, soften: 0.4, status: 0, rules: { lives: 2 } },
  ][stage];
  return fight(c, c.t.bosses[BOSS], { stage }, more);
}
const passed = (args, stage, won, b) => stage === SURVIVE ? b.round > args[12] : won && (stage !== CRIT || (b.sactCrits || 0) >= args[13]) && (stage !== SWIFT || !b.sactLate && !!b.me.first);
module.exports = {
  cmd: 45761,
  forever: ({ s }) => [s.pos || 0, bits(s.open || []), bits(s.path || []), ((s.stage || 0) | (s.power || 0) << 8) >>> 0],
  daily: c => [c.used(), c.used()],
  info: ({ p }) => ({ 1025: p.sactEscape }),
  op(c, what, arg) {
    const { s, t, args } = c, stage = s.stage || 0; if (!s.open) reset(s);
    if (what === BACK) { if (returns(c) >= args[1] || !s.open.length) return { code: returns(c) >= args[1] ? LIMIT : UNMET }; c.use(RETURN); reset(s); return; }
    if (what === FLIP) {
      const col = column(arg), ok = arg >= 1 && arg <= NODES && col <= stage && col === s.path.length && next(args, s.path).includes(arg) && !s.open.some(n => column(n) === col);
      if (!ok) return { code: UNMET }; s.open.push(arg); s.pos = arg; return;
    }
    if (what === FIGHT) return arg && arg === s.pos && !s.path.includes(arg) ? fight(c, t.bosses[arg - 1], { node: arg }) : { code: UNMET };
    if (what === CHALLENGE) return arg === 1 && stage < STAGES && (s.power || 0) < args[8 + stage] ? challenge(c) : { code: UNMET };
    if (what !== EVOLVE || stage >= STAGES || (s.power || 0) < args[8 + stage]) return { code: UNMET };
    s.stage = stage + 1; s.power = 0;
  },
  ended(c, won, battle, tag) {
    const { s, args, random, p } = c;
    if (tag.node) {
      if (!won || s.pos !== tag.node) return; s.path.push(tag.node);
      if (column(tag.node) === LAST) c.pass(); else if (!next(args, s.path).length) { p.sactEscape = DEAD; reset(s); }
      return;
    }
    if ((s.stage || 0) !== tag.stage || !passed(args, tag.stage, won, battle)) return;
    s.power = Math.min(BYTE, (s.power || 0) + args[5] + Math.floor(random() * (args[6] - args[5] + 1)));
  },
};
