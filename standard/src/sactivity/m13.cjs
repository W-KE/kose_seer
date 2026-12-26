'use strict';
/**
 * 藏宝图：先在六个地点里找藏宝图（选一个地点打赢，看有没有图），拿到图后掷骰子走地图，走到终点用金币换道具过关。
 * args：[0] 每天几场（所有对战共用），[1～6] 一堆金币的几种数目，[7][8] 地图上几堆金币、几处精灵，[10][11][12] 终点守卫、普通精灵、规则精灵给的金币，
 *   [13] 规则“最后一击用某系技能”的属性，[14] “暴击不少于几次”，[15] “第几回合击败”，[16] “几回合内击败”，[17][18] 打过终点守卫后的价钱和原价。
 * 对手 bosses：[0～3] 地点上的，[4～7] 路上的，[8] 终点守卫。
 * forever：[0] 第 0 字节选中的地点，第 1 字节那里的对手，位 16～21 找过的地点，位 22 看过前置介绍，位 23 有图，位 24 看过玩法说明；
 *   [1][2] 八堆金币在哪一格（格号加 1，每个一字节），[3][4] 八处精灵；[5] 格号加 1、事件（第 1 字节）、位 16 打过终点守卫；[6] 对手、规则、岔路前剩下的步数；[7] 低 16 位金币，高 16 位本趟金币。
 * 地图：0 走到 29 是终点，15 是岔路口：向左走 16～29，向上走 30、25～29。事件：1 精灵、2 岔路、3 规则精灵、4 金币、5 摔跤退两格、6 终点。
 * 面板和说明没写的是自定的：每个没找过的地点有图的机会均等（最后一个一定有）；地点上和路上的金币、精灵位置开图时随机，另有三个看不见的摔跤格；
 * 精灵格一半是规则精灵，没打成就换一条规则（免得没有能用的技能时卡住）；暴击规则的对手单次受伤有上限、挨打时一半机会是暴击，否则几乎打不成。
 * 付费的跳过、买次数、一键、指定步数不做。
 */
const { LIMIT, UNMET } = require('../sactivity-codes.cjs'), { foes } = require('../../data/sactivity.json');
const INTRO = 25, PICK = 26, SEARCH = 27, TIP = 28, DICE = 29, FIGHT = 30, TURN = 31, GOLD = 32, TRIP = 33, FINISH = 34;
const PLAIN = 1, FORK = 2, RULED = 3, COIN = 4, FALL = 5, GOAL = 6, SPOTS = 6, KINDS = 4, RULES = 4, END = 29, JUNCTION = 15, SHORTCUT = 30, TRAPS = 3;
/** 退两格会跨过岔路口或近道的格子不放摔跤。 */
const NO_TRAP = [1, 16, 17, 25, 26, SHORTCUT];
const word = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const between = (low, high, random) => low + Math.floor(random() * (high - low + 1));
const bits = v => [0, 1, 2, 3, 4, 5].filter(i => v >> i & 1).length;
function draw(pool, n, random) { const out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]); return out; }
function chart(c) {
  const { args, random } = c, pool = [...Array.from({ length: END - 1 }, (_, i) => i + 1).filter(n => n !== JUNCTION), SHORTCUT];
  const coins = draw(pool, Math.min(8, args[7]), random), pets = draw(pool, Math.min(8, args[8]), random), traps = draw(pool.filter(n => !NO_TRAP.includes(n)), TRAPS, random);
  c.s.walk = { coins, pets, traps, pos: 0, event: 0, foe: 0, rule: 0, left: 0, up: false, guard: false, gain: 0 };
}
/** 停下来时这一格发生什么。 */
function land(c) {
  const { random } = c, w = c.s.walk; w.event = w.pos === END ? GOAL : w.coins.includes(w.pos) ? COIN : w.traps.includes(w.pos) ? FALL : 0;
  if (w.pets.includes(w.pos)) { w.event = random() < 0.5 ? PLAIN : RULED; w.foe = between(1, KINDS, random); w.rule = w.event === RULED ? between(1, RULES, random) : 0; }
}
/** 走 n 步；经过岔路口要停下来选方向。 */
function walk(c, n) {
  const w = c.s.walk;
  for (let i = 0; i < n && w.pos !== END; i++) {
    w.pos = w.pos === JUNCTION && w.up ? SHORTCUT : w.pos === SHORTCUT ? 25 : w.pos + 1;
    if (w.pos === JUNCTION) { w.event = FORK; w.left = n - i - 1; return; }
  }
  land(c);
}
const bytes = (list, from) => list.slice(from, from + 4).reduce((v, n, i) => v | n + 1 << i * 8, 0) >>> 0;
function forever({ s }) {
  const w = s.walk, first = ((s.choice || 0) | (s.spot || 0) << 8 | (s.searched || 0) << 16 | (s.intro ? 1 << 22 : 0) | (w ? 1 << 23 : 0) | (s.tip ? 1 << 24 : 0)) >>> 0;
  if (!w) return [first, 0, 0, 0, 0, 0, 0, (s.gold || 0) >>> 0];
  return [first, bytes(w.coins, 0), bytes(w.coins, 4), bytes(w.pets, 0), bytes(w.pets, 4),
    w.pos + 1 | w.event << 8 | (w.guard ? 1 << 16 : 0), w.foe | w.rule << 8 | w.left << 16, ((s.gold || 0) | w.gain << 16) >>> 0];
}
const add = (c, n) => { const { s } = c; s.gold = Math.min(65535, (s.gold || 0) + n); s.walk.gain = Math.min(65535, s.walk.gain + n); };
function fight(c, pet, more) { if (c.used() >= c.args[0]) return { code: LIMIT }; return { fight: { pet, started: () => c.use(), ...more } }; }
/** 路上的精灵。hooks 记下暴击次数和打倒它的那一招，打完按规则判。 */
function meet(c) {
  const { s, t, args, random } = c, w = s.walk, tag = { kind: w.event, rule: w.rule, crits: 0, last: 0 }, more = { tier: w.event === RULED ? 'rounds' : 'escape', tag };
  if (w.event === RULED) {
    const count = info => { if (info.crit) tag.crits++; };
    more.hooks = { hurt: (b, side, other, info) => { count(info); if (w.rule === 2) side.eff.level.openCrit = b.random() < 0.5; }, slain: (b, side, other, info) => { count(info); tag.last = info.m.type; } };
    if (w.rule === 2) Object.assign(more.hooks, { cap: Math.ceil(foes.rounds.hp / (args[14] * 2 + 2)), openCrit: random() < 0.5 });
  }
  return fight(c, t.bosses[3 + w.foe], more);
}
function op(c, what, arg) {
  const { s, t, args, random } = c, w = s.walk;
  if (what === INTRO && arg === 2) { s.intro = true; return; }
  if (what === TIP && arg === 1) { s.tip = true; return; }
  if (what === PICK) { if (w || arg < 1 || arg > SPOTS || s.choice && s.choice !== arg || (s.searched || 0) >> arg - 1 & 1) return { code: UNMET }; if (!s.choice) Object.assign(s, { choice: arg, spot: between(1, KINDS, random) }); return; }
  if (what === SEARCH) return w || !s.choice || arg !== s.choice ? { code: UNMET } : fight(c, t.bosses[s.spot - 1], { tier: 'escape', tag: { kind: 0 } });
  if (!w) return { code: UNMET };
  if (what === DICE && arg === 1 && !w.event) { const n = between(1, 6, random); walk(c, n); return { reply: word(n) }; }
  if (what === FIGHT && arg === 1 && (w.event === PLAIN || w.event === RULED)) return meet(c);
  if (what === TURN && (arg === 1 || arg === 2) && w.event === FORK) { const left = w.left; Object.assign(w, { up: arg === 1, event: 0, left: 0 }); if (left) walk(c, left); return; }
  if (what === GOLD && w.event === COIN) { add(c, args[between(1, 6, random)]); w.coins.splice(w.coins.indexOf(w.pos), 1); w.event = 0; return; }
  if (what === TRIP && w.event === FALL) { w.pos -= 2; w.event = 0; return; }
  if (what !== FINISH || w.event !== GOAL) return { code: UNMET };
  if (arg === 1) return w.guard ? { code: UNMET } : fight(c, t.bosses[8], { tier: 'rounds', tag: { kind: GOAL } });
  if (arg === 2) { const price = args[w.guard ? 17 : 18]; if ((s.gold || 0) < price) return { code: UNMET }; s.gold -= price; c.pass(); return; }
  if (arg === 3) { delete s.walk; delete s.searched; return; }
  return { code: UNMET };
}
const passed = (args, battle, { rule, crits, last }) => [last === args[13], crits >= args[14], battle.round === args[15], battle.round <= args[16]][rule - 1];
function ended(c, won, battle, tag) {
  const { s, args, random } = c, w = s.walk;
  if (tag.kind === 0) {
    if (!won || w || !s.choice) return; const unsearched = SPOTS - bits(s.searched || 0); s.searched = (s.searched || 0) | 1 << s.choice - 1; delete s.choice; delete s.spot;
    if (random() * unsearched < 1) chart(c); return;
  }
  if (!w || w.event !== tag.kind) return;
  if (tag.kind === GOAL) { if (won) { w.guard = true; add(c, args[10]); } return; }
  if (!won || tag.kind === RULED && !passed(args, battle, tag)) { if (tag.kind === RULED) w.rule = between(1, RULES, random); return; }
  add(c, args[tag.kind === RULED ? 12 : 11]); w.pets.splice(w.pets.indexOf(w.pos), 1); Object.assign(w, { event: 0, foe: 0, rule: 0 });
}
module.exports = { cmd: 45764, forever, op, ended };
