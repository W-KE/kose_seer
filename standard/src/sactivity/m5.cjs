'use strict';
/**
 * 翻格子：40 个格子，翻开要花道具，翻出的精灵打赢了才拿到格子里的东西，攒够通关道具过关。道具在另一个面板打三只精灵赚（goGet）。
 * args：[0] 每天打道具精灵几场，[1] 通关要几个，[2] 翻一格、[3] 打翻出的精灵各花几个道具，[4][5] 星星格给几个通关道具，[6][7] 道具格给几个道具，
 *   [8]～[11] 星星格、道具格、空格、视野全开格的比重，[13] 重置后通关道具保留百分之几，[14]～[19] 三只道具精灵各掉几到几个。
 * 对手 bosses：[0～3] 格子里翻出的，[4～6] 道具精灵。
 * forever：[0] 第 0 字节最后翻的格子，第 1 字节待打的对手（1～4）；[2] 低 16 位道具数，高 16 位通关道具数；[3～10] 每个数 5 格，每格 4 位是类型，位 24～28 是这一格做完了。
 * 格子类型按面板的画面和提示：1 视野全开（打赢后看得到所有格子），2 星星，3 空（翻开就算做完），4 道具。40 格全做完还没攒够就换一盘。
 * 面板和说明没写的是自定的：[8]～[11] 当比重用、每盘按比例分格子，空格之外都要打一只随机的精灵（打输了留着，再打要再花道具），翻已经看得到的格子一样收费，开局没有道具。付费的购买、跳过、一键不做。
 */
const { NO_ITEM, LIMIT, UNMET } = require('../sactivity-codes.cjs');
const OPEN = 26, FIGHT = 27, FARM = 30, SIZE = 40, FOES = 4, VISION = 1, STAR = 2, EMPTY = 3, ITEM = 4;
const between = (low, high, random) => low + Math.floor(random() * (high - low + 1));
/** 一盘的格子：按比重分，除不尽的算星星格，再打乱。 */
function deal(c) {
  const { s, args, random } = c, weights = [[ITEM, args[9]], [EMPTY, args[10]], [VISION, args[11]]], total = args[8] + args[9] + args[10] + args[11], cells = [];
  for (const [type, w] of weights) cells.push(...Array(Math.max(1, Math.floor(SIZE * w / total))).fill(type));
  while (cells.length < SIZE) cells.push(STAR); for (let i = SIZE - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  Object.assign(s, { cells, open: [], done: [], seen: false });
}
/** 这一格做完了；整盘做完还没过关就重置。 */
function finish(c, n) {
  const { s, args } = c; s.done.push(n); if (s.done.length < SIZE || (s.goal || 0) >= args[1]) return;
  s.goal = Math.floor((s.goal || 0) * args[13] / 100); deal(c);
}
function forever({ s }) {
  const out = Array(11).fill(0); out[0] = (s.cur || 0) | (s.boss || 0) << 8; out[2] = ((s.items || 0) | (s.goal || 0) << 16) >>> 0;
  for (let n = 1; s.cells && n <= SIZE; n++) { const word = 3 + Math.floor((n - 1) / 5), at = (n - 1) % 5; if (s.seen || s.open.includes(n)) out[word] |= s.cells[n - 1] << at * 4; if (s.done.includes(n)) out[word] |= 1 << 24 + at; }
  return out;
}
function op(c, what, arg) {
  const { s, t, args, random } = c;
  if (what === FARM) {
    if (arg < 1 || arg > 3) return { code: UNMET }; if (c.used() >= args[0]) return { code: LIMIT };
    return { fight: { pet: t.bosses[FOES - 1 + arg], tier: 'escape', soften: [0.7, 1, 1.3][arg - 1], tag: { farm: arg }, started: () => c.use() } };
  }
  if (!s.cells) deal(c);
  if (what === OPEN) {
    if (s.boss || arg < 1 || arg > SIZE || s.done.includes(arg)) return { code: UNMET }; if ((s.items || 0) < args[2]) return { code: NO_ITEM };
    s.items -= args[2]; s.cur = arg; if (!s.open.includes(arg)) s.open.push(arg);
    if (s.cells[arg - 1] === EMPTY) finish(c, arg); else s.boss = between(1, FOES, random); return;
  }
  if (what !== FIGHT || arg !== 1 || !s.boss) return { code: UNMET }; if ((s.items || 0) < args[3]) return { code: NO_ITEM };
  return { fight: { pet: t.bosses[s.boss - 1], tier: 'escape', tag: {}, started: () => { s.items -= args[3]; } } };
}
function ended(c, won, battle, { farm }) {
  const { s, args, random } = c; if (!won) return;
  if (farm) { s.items = Math.min(65535, (s.items || 0) + between(args[12 + 2 * farm], args[13 + 2 * farm], random)); return; }
  if (!s.boss) return; const n = s.cur, type = s.cells[n - 1]; delete s.boss;
  if (type === VISION) s.seen = true; if (type === ITEM) s.items = Math.min(65535, s.items + between(args[6], args[7], random));
  if (type === STAR) s.goal = Math.min(65535, (s.goal || 0) + between(args[4], args[5], random));
  if ((s.goal || 0) >= args[1]) c.pass(); finish(c, n);
}
module.exports = { cmd: 45761, forever, op, ended };
