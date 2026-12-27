'use strict';
/**
 * 手写魂印段落用的小工具。一段 = { time, ok, run }，time 与 soul-text.cjs 的时机相同，另有 hurt（受到攻击伤害后）。
 * run(b 对战, s 自己, o 对手, x 这一下的信息)。这些段落只装在玩家一方。
 */
const P = require('../pets.cjs'), { text } = require('../effects.cjs');
const { CONTROL } = require('../effects.cjs');
const { clear, dispel, steal, slay, plague, fillPp, drainPp, shield, raised, lowered, illness, pick, SIX, WEAK } = require('../effects-more.cjs')({ P, S: require('../effects.cjs').S, CONTROL: require('../effects.cjs').CONTROL, WEAKEN: require('../effects.cjs').WEAKEN, LESSER: require('../effects.cjs').LESSER, ATTACHED: require('../effects.cjs').ATTACHED }).kit;
const ST = { 麻痹: 0, 中毒: 1, 烧伤: 2, 寄生: 4, 冻伤: 5, 害怕: 6, 疲惫: 7, 睡眠: 8, 石化: 9, 混乱: 10, 狂暴: 14, 冰封: 15, 流血: 16, 瘫痪: 19, 失明: 20, 焚烬: 22, 诅咒: 23, 感染: 27, 束缚: 28, 失神: 29, 沉默: 30, 凝滞: 32 };
const ALL = [0, 1, 2, 3, 4, 5], attack = m => !!m && m.category !== 4;
const max = s => s.stats[0], lost = s => Math.max(0, max(s) - s.pet.hp), moves = s => P.movesOf(s.pet), moveOf = slot => slot && P.moves[slot.id];
/** 这回合选的技能（回合开始时就能看到自己的）；上回合用的技能。 */
const chosen = s => P.moves[s.wants], previous = s => P.moves[s.last?.move];
const bench = s => s.pets.filter(p => p !== s.pet && p.hp > 0), fallen = s => s.pets.filter(p => p.hp <= 0), inBag = (s, id) => s.pets.some(p => p.id === id && p !== s.pet && p.hp > 0);
const timed = s => Object.values(s.eff).some(e => e.turns !== undefined && !e.bad), sex = s => P.pets[s.pet.id].gender % 3;
/** 每只精灵在本场战斗里自己记的东西，下场不丢。 */
const mem = s => { const all = s.mem ??= new Map(); if (!all.has(s.pet)) all.set(s.pet, {}); return all.get(s.pet); };
let serial = 0; const key = () => 'h' + ++serial;
/** 同名的常驻效果（免异常、护级等）比临时的强，不能顶掉。 */
const lasting = (side, k) => !!side.eff[k] && side.eff[k].turns === undefined && side.eff[k].uses === undefined;
/** 只管当回合的数值。 */
const now = (side, k, e, turns = 1) => { if (!lasting(side, k)) side.eff[k] = { turns, ...e }; };
/** 从下回合起生效；期间换过精灵就作废。 */
const later = (b, s, f) => { const pet = s.pet; b.deferred.push(() => { if (s.pet === pet) f(); }); };
const next = (b, s, k, e, turns = 1) => later(b, s, () => now(s, k, e, turns));
/** 给对手挂的不利效果。 */
const curse = (o, k, e, turns = 1) => { if (!lasting(o, k)) o.eff[k] = { bad: true, ...(turns && { turns }), ...e }; };
const absorb = (b, s, o, n, percent = false) => { const got = b.direct(o, Math.floor(n), percent); if (got > 0) b.heal(s, got); return got; };
const addMax = (s, n) => { s.stats[0] += n; if (s.pet.hp > 0) s.pet.hp += n; };
const heirs = (s, f) => { (s.heirs ??= []).push(f); };
const at = time => (run, extra) => ({ time, run, ...extra });
const only = time => (run, extra) => ({ time, run, ok: x => attack(x.m), ...extra });
const T = Object.fromEntries(['enter', 'first', 'begin', 'round', 'used', 'before', 'struck', 'hurt', 'foeUsed', 'foeBefore', 'dead', 'kill', 'dud', 'missed', 'leave', 'broken', 'slain', 'picked'].map(n => [n, at(n)]));
Object.assign(T, { attacked: only('used'), attacking: only('before'), hit: only('foeUsed'), incoming: only('foeBefore') });
/** 属性技能的版本。 */
T.cast = (run, extra) => ({ time: 'used', run, ok: x => !attack(x.m), ...extra });
module.exports = { P, T, ST, ALL, attack, max, lost, moves, moveOf, chosen, previous, bench, fallen, inBag, timed, sex, mem, key, now, later, next, curse, absorb, addMax, heirs, clear, dispel, steal, slay, plague, fillPp, drainPp, shield, raised, lowered, illness, pick, SIX, WEAK, CONTROL, text };
