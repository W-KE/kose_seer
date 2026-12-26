'use strict';
/**
 * 密室逃生：四种可选的强化（开密码锁得防御道具、挖地图找出战名额、打出攻击加成），然后选一条路逃生，赢一场前进一段，被追上或走错路要重选。
 * args：[0] 每天几场（所有对战共用），[2] 每赢一场攻击加几个百分点，[9] 赢一场自己走几格，[10] 追兵每场走几格，[4] 地图里藏几个名额，[8] 逃生路长度，[11] 第几场起追兵开始移动。
 * 对手 bosses：[1] 线索战，[2] 步数战，[3] 攻击战，[4～6] 三条路。
 * 步数战的对手打到 6～9 回合会逃跑（4399 攻略 202011～202104）；逃跑时照已打的回合数给步数是推断的。
 * forever：[0] 位 0 防御道具、第 1 字节攻击加成、位 16～20 找到的名额、位 21 已开局；[1][2] 三次猜过的密码（每位 4 位）、线索（[2] 位 4～9）、正确密码（[2] 位 12～23）、猜了几次（位 24～27）；
 *   [3][4] 五个名额藏在哪一格、当前格、剩余步数；[5][6] 翻开过的格子；[7] 路号、正确的路、打了几场、自己和追兵走到哪。玩家资料 1025 是刚结束那次逃生的结果，面板播动画用。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs'), { escape: Rule } = require('../../data/sactivity.json');
const BUY = 12, INIT = 13, CLUE = 14, GUESS = 16, STEPS = 17, DIG = 18, ATTACK = 19, ROAD = 20, CHASE = 21;
const WIDTH = 10, CELLS = 60, DIGITS = 6, CLUES = 6, ALL_CLUES = 63, TRIES = 3, ROADS = 3, FULL = 100, WRONG = 1, CAUGHT = 2, STREAK = 3, FLEE = 6;
const word = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const shuffle = (n, count, random) => { const all = Array.from({ length: n }, (_, i) => i + 1), out = []; while (out.length < count) out.push(all.splice(Math.floor(random() * all.length), 1)[0]); return out; };
const found = s => [0, 1, 2, 3, 4].filter(i => (s.found || 0) >> i & 1).length;
function deal(c) {
  const { s, random, args } = c; s.code = shuffle(DIGITS, 3, random); s.guess = []; s.clues = 0;
  if (!s.pets) { const cells = shuffle(CELLS, args[4] + 1, random); s.pets = cells.slice(0, args[4]); s.cur = cells.at(-1); s.open = [s.cur]; s.steps = 0; s.right = 1 + Math.floor(random() * ROADS); }
}
const cellsWord = (s, from) => (s.open || []).reduce((v, n) => n > from && n <= from + 32 ? v | 1 << n - from - 1 : v, 0) >>> 0;
function forever({ s }) {
  if (!s.code) return Array(8).fill(0); const flat = s.guess.flat();
  const low = flat.slice(0, 8).reduce((v, d, i) => v | d << i * 4, 0) >>> 0;
  const second = (flat[8] || 0) | s.clues << 4 | s.code[0] << 12 | s.code[1] << 16 | s.code[2] << 20 | s.guess.length << 24;
  return [(s.box ? 1 : 0) | (s.attack || 0) << 8 | (s.found || 0) << 16 | 1 << 21, low, second,
    s.pets.slice(0, 4).reduce((v, n, i) => v | n << i * 8, 0) >>> 0, ((s.pets[4] || 0) | s.cur << 8 | s.steps << 16) >>> 0, cellsWord(s, 0), cellsWord(s, 32),
    ((s.road || 0) | s.right << 4 | (s.fights || 0) << 8 | (s.seer || 0) << 16 | (s.chaser || 0) << 24) >>> 0];
}
const adjacent = (a, b) => Math.abs(a - b) === WIDTH || Math.abs(a - b) === 1 && Math.floor((a - 1) / WIDTH) === Math.floor((b - 1) / WIDTH);
function fight(c, pet, tier, tag, more) { if (c.used() >= c.args[0]) return { code: LIMIT }; return { fight: { pet, tier, tag, started: () => c.use(), ...more } }; }
function op(c, what, arg) {
  const { s, t, p } = c; if (what === INIT) { if (!s.code) deal(c); return; }
  if (!s.code || what === BUY) return { code: UNMET };
  if (what === CLUE) return s.clues === ALL_CLUES ? { code: UNMET } : fight(c, t.bosses[1], 'escape', CLUE);
  if (what === GUESS) {
    const digits = [arg & 15, arg >> 4 & 15, arg >> 8 & 15]; if (s.clues !== ALL_CLUES || s.box || s.guess.length >= TRIES || new Set(digits).size !== 3 || digits.some(d => d < 1 || d > DIGITS)) return { code: UNMET };
    if (digits.every((d, i) => d === s.code[i])) { s.box = true; s.guess.push(digits); return { reply: word(1) }; }
    s.guess.push(digits); if (s.guess.length >= TRIES) deal(c); return { reply: word(0) };
  }
  if (what === STEPS) return fight(c, t.bosses[2], 'escape', STEPS, { limit: FLEE + Math.floor(c.random() * 4) });
  if (what === DIG) {
    if (!s.steps || arg < 1 || arg > CELLS || !adjacent(s.cur, arg)) return { code: UNMET }; s.cur = arg; s.steps--; if (!s.open.includes(arg)) s.open.push(arg);
    const i = s.pets.indexOf(arg); if (i >= 0) s.found = (s.found || 0) | 1 << i; return;
  }
  if (what === ATTACK) return (s.attack || 0) >= FULL ? { code: UNMET } : fight(c, t.bosses[3], 'escape', ATTACK);
  if (what === ROAD) { if (s.road || arg < 1 || arg > ROADS) return { code: UNMET }; Object.assign(s, { road: arg, fights: 0, seer: 0, chaser: 0 }); return; }
  if (what !== CHASE || !s.road) return { code: UNMET };
  const boost = (s.attack || 0) / 100;
  return fight(c, t.bosses[3 + s.road], 'chase', CHASE, { team: p.bag.slice(0, 1 + found(s)), soften: s.box ? 1 - Rule.defense : 1, hooks: boost ? { filter: (b, from, n) => Math.floor(n * (1 + boost)) } : {} });
}
function ended(c, won, battle, what) {
  const { s, args, p } = c;
  if (what === CLUE && won) { s.streak = (s.streak || 0) + 1; const all = [0, 1, 2, 3, 4, 5], fresh = all.filter(i => !(s.clues >> i & 1)), old = all.filter(i => s.clues >> i & 1), pool = old.length && s.streak < STREAK && c.random() >= Rule.fresh ? old : fresh; const pick = pool[Math.floor(c.random() * pool.length)]; s.clues |= 1 << pick % CLUES; s.streak = old.includes(pick) ? s.streak : 0; }
  if (what === CLUE && !won) s.streak = 0;
  if (what === STEPS && (won || battle.late)) s.steps = Math.min(65535, s.steps + battle.round);
  if (what === ATTACK && won) s.attack = Math.min(FULL, (s.attack || 0) + args[2]);
  if (what !== CHASE || !s.road) return;
  if (won) s.seer = Math.min(args[8], (s.seer || 0) + args[9]); s.fights = (s.fights || 0) + 1; if (s.fights >= args[11]) s.chaser = (s.chaser || 0) + args[10];
  const result = s.chaser && s.chaser >= s.seer ? CAUGHT : s.seer >= args[8] && s.road !== s.right ? WRONG : 0;
  p.sactEscape = (result | s.seer << 8 | Math.min(s.chaser, args[8]) << 16 | s.road << 24) >>> 0;
  if (result) Object.assign(s, { road: 0, fights: 0, seer: 0, chaser: 0 }); else if (s.seer >= args[8]) c.pass();
}
module.exports = { cmd: 45778, forever, info: ({ p }) => ({ 1025: p.sactEscape || 0 }), op, ended, adjacent, found };
