'use strict';
/**
 * 泰坦矿洞（104）：三种难度，每种四个阶段。1 打守卫，第一次就赢另有奖励；2 限回合打六只矿工，打一只算一只；3 在格子上采矿，不能走回头路；4 对首领坚持十回合，两次机会。
 * 战利品先攒着，打完第四阶段才发；两次都没坚持住，就失去这趟的刻印和刻印宝石，也不算通关。每天一趟，走完才算用掉；中途更换难度就清空重来，过了零点也清空。
 * 阶段条件、地图大小、奖励取自客户端；对手的等级和强度自定，见 data/titan.json。
 * 面板读的计数：108059 通关到第几种难度，18724 今天几次，18725 难度 | 阶段 << 8，18726 第二阶段用掉几回合 | 打了几只 << 8，201546 第四阶段输了几次，18727 走了几步 | 位置 + 1 << 8，18728、18729 走过的格子（按位），18730～18736 每格是哪种奖励（四位一格），18737 攒的泰坦之灵，18739～18743 攒的其他奖励（八位一个）。
 */
const path = require('node:path'), P = require('./pets.cjs'), L = require('./layouts.cjs'), Marks = require('./marks.cjs'), Rewards = require('./rewards.cjs'), Daily = require('./daily.cjs'), { generated } = require('./config.cjs'), { today } = require('./materials.cjs'), { DOUBLE, SWEEP, NO_ITEM, LIMIT, UNMET } = require('./towers.cjs'), Rule = require('../data/titan.json');
const { modes, rewards } = require(path.join(generated, 'titan.json')), KIND = 104, OK = Buffer.alloc(4), NO_PET = 11001, TITAN = 1400352, ITEM = 1;
const GUARD = 1, MINERS = 2, DIG = 3, LEADER = 4, TIMES = 1, CHANCES = 2, START = 0;
const TOP = 108059, USED = 18724, STATE = 18725, FIGHTS = 18726, STEPS = 18727, SEEN = 18728, CELLS = 18730, SPIRIT = 18737, GOT = 18739, LOST = 201546, DOUBLED = 640, SELECTED = 8830;
const own = p => p.titan ??= { top: 0 }, day = p => own(p).day?.date === today() ? own(p).day : own(p).day = { date: today(), times: 0 }, run = p => day(p).run;
const bytes = (list, from, n, bits) => { let v = 0; for (let i = 0; i < n; i++) v |= (list[from + i] || 0) << i * bits; return v >>> 0; }, isTitan = id => rewards[id][0] === ITEM && rewards[id][1] === TITAN;
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  if (id === TOP) return own(p).top; if (id === USED) return day(p).times; const at = id === LOST ? LOST : id >= STATE && id < GOT + 5 && id !== 18738 ? id : 0; if (!at) return undefined; const r = run(p); if (!r) return 0;
  if (id === LOST) return r.lost; if (id === STATE) return r.mode | r.step << 8; if (id === FIGHTS) return r.rounds | r.kills << 8; if (id === STEPS) return r.walked | r.at + 1 << 8;
  if (id < CELLS) { let v = 0; for (const c of r.seen) if (c >> 5 === id - SEEN) v |= 1 << (c & 31); return v >>> 0; } if (id < SPIRIT) return bytes(r.cells, (id - CELLS) * 8, 8, 4); if (id === SPIRIT) return r.got.filter(isTitan).reduce((n, x) => n + rewards[x][2], 0);
  return bytes(r.got.filter(x => !isTitan(x)), (id - GOT) * 4, 4, 8);
}
const flag = (p, id) => id === DOUBLED ? !!own(p).double : id === SELECTED ? !!own(p).selected : undefined;
const pick = (list, random) => list[Math.floor(random() * list.length)], open = (p, mode) => !modes[mode - 1] || mode > own(p).top + 1 ? UNMET : day(p).times >= TIMES ? LIMIT : 0;
/** 把奖励随机撒到格子上；起点没有。 */
function scatter(map, random) {
  const cells = Array(map.size).fill(0), free = cells.map((_, i) => i).filter(i => i !== START); map.show.forEach(([n], k) => { for (; n > 0; n--) cells[free.splice(Math.floor(random() * free.length), 1)[0]] = k + 1; }); return cells;
}
function begin(p, mode, random = Math.random) { const code = run(p) ? UNMET : open(p, mode); if (!code) day(p).run = { mode, step: GUARD, tries: 0, rounds: 0, kills: 0, lost: 0, walked: 0, at: START, seen: [START], cells: scatter(modes[mode - 1].map, random), got: [] }; return code; }
/** 从这一格能走到哪些没走过的格子。 */
function exits(r) { const { size, cols } = modes[r.mode - 1].map, x = r.at % cols; return [[r.at - 1, x > 0], [r.at + 1, x < cols - 1], [r.at - cols, true], [r.at + cols, true]].filter(([c, ok]) => ok && c >= 0 && c < size && !r.seen.includes(c)).map(v => v[0]); }
/** 走一格。步数用完或四面走不通就进第四阶段。 */
function walk(p, to) {
  const r = run(p); if (r?.step !== DIG || !exits(r).includes(to)) return UNMET; const { map, steps } = modes[r.mode - 1]; r.at = to; r.seen.push(to); r.walked++; if (r.cells[to]) r.got.push(map.show[r.cells[to] - 1][1]);
  if (r.walked >= steps || !exits(r).length) r.step = LEADER; return 0;
}
/** 这一阶段的对手和限制；第二阶段接着上次剩下的矿工和回合数。 */
function battle(p) {
  const r = run(p), m = modes[r.mode - 1], v = Rule.foes[r.step][r.mode - 1], limit = r.step === MINERS ? m.miners.rounds - r.rounds : r.step === LEADER ? m.hold : 0, ids = r.step === GUARD ? m.guards : r.step === MINERS ? Array(m.miners.count - r.kills).fill(m.miners.pet) : [m.leader];
  const team = ids.map((id, i) => P.create(id, v.level, i + 1, { dv: Rule.dv, nature: 0 })), hp = x => Math.floor(x.hp * v.hp);
  return { enemy: team[0], boss: { pet: ids[0], level: v.level, hp: hp(team[0]), team: team.slice(1).map(enemy => ({ enemy, hp: hp(enemy) })), rules: r.step === LEADER ? { noEqualize: true, noPercent: true } : {}, hooks: { boost: v.hit }, limit, hold: r.step === LEADER, coins: 0, exp: ids.reduce((n, id) => n + Math.floor((P.pets[id].exp || 50) * v.level / 7), 0), titan: { mode: r.mode, step: r.step } } };
}
/** 结束这一趟，发战利品。full 为 false 是第四阶段没坚持住：只剩泰坦之灵，不算通关。 */
function finish(p, full) {
  const r = run(p), d = day(p); d.times++; delete d.run; if (full) { own(p).top = Math.max(own(p).top, r.mode); Daily.record(p, Daily.KIND.TITAN); } return pay(p, r.got.filter(x => full || isTitan(x)));
}
function pay(p, ids) {
  const o = own(p); let times = 1; if (o.double && p.items[DOUBLE] > 0) { times = 2; p.items[DOUBLE]--; } if (!(p.items[DOUBLE] > 0)) o.double = false;
  const sum = new Map(); for (const id of ids) { const [kind, real, n] = rewards[id], old = sum.get(real); sum.set(real, { kind, n: (old?.n || 0) + n * times }); }
  return [...sum].map(([id, { kind, n }]) => { if (kind === ITEM) Rewards.give(p, [[id, n]]); else Marks.add(p, id, n); return [id, n]; });
}
/** 打完一场，返回要弹提示的 [[道具或刻印, 数量]]。 */
function ended(p, { titan: { mode, step } }, won, b, random = Math.random) {
  const r = run(p); if (!r || r.mode !== mode || r.step !== step) return []; const m = modes[mode - 1]; // 打到一半过了零点，这一趟已经清掉了
  if (step === GUARD) { r.tries++; if (won) { r.got.push(m.guard[0], ...r.tries === 1 ? [pick(m.guard[1], random)] : []); r.step = MINERS; } return []; }
  if (step === MINERS) {
    const n = b.foe.pets.filter(x => x.hp <= 0).length; r.rounds += b.round; r.kills += n; for (let i = 0; i < n; i++) r.got.push(m.miners.out[0]); const all = r.kills >= m.miners.count; if (all) r.got.push(pick(m.miners.out[1], random)); if (all || r.rounds >= m.miners.rounds) r.step = DIG; return [];
  }
  if (won) { r.got.push(m.last[0], ...b.held ? [] : [pick(m.last[1], random)]); return finish(p, true); } return ++r.lost >= CHANCES ? finish(p, false) : [];
}
/** 扫荡通关过的难度：前三场的奖励全拿，矿脉按步数随机采，首领当作打败。 */
function sweep(p, mode, random = Math.random) {
  const code = run(p) || mode > own(p).top ? UNMET : open(p, mode); if (code) return { code }; const item = SWEEP.find(id => p.items[id] > 0); if (!item) return { code: NO_ITEM }; p.items[item]--; begin(p, mode, random); const r = run(p), m = modes[mode - 1];
  const left = r.cells.map((_, i) => i).filter(i => i !== START); for (let i = 0; i < m.steps; i++) { const c = r.cells[left.splice(Math.floor(random() * left.length), 1)[0]]; if (c) r.got.push(m.map.show[c - 1][1]); }
  r.got.push(m.guard[0], pick(m.guard[1], random), ...Array(m.miners.count).fill(m.miners.out[0]), pick(m.miners.out[1], random), m.last[0], pick(m.last[1], random)); return { code: 0, list: finish(p, true) };
}
/** 42396：开战，难度，阶段。 */
function start(s, mode, step) {
  const p = s.player, r = run(p), code = s.battle || !r || r.mode !== mode || r.step !== step || step === DIG ? UNMET : p.bag.some(x => x.hp > 0) ? 0 : NO_PET; if (code) return s.error(42396, code); s.reply(42396, OK); const { enemy, boss } = battle(p); s.beginBattle(enemy, 3, boss);
}
/** 42395：1 选难度，2 走到第几格，3 更换难度（这一趟作废），4 开关翻倍，6 扫荡第几种难度，7 勾选扫荡道具。5 是领上次没领的，这里总是当场发。 */
function act(s, kind, op, n) {
  const p = s.player, o = own(p), done = (code, list) => { if (code) return s.error(42395, code); s.changed(); s.reply(42395, OK); if (list) s.reply(8004, L.award(list)); }; if (s.battle) return done(UNMET);
  if (op === 1) return done(begin(p, n)); if (op === 2) return done(walk(p, n - 1)); if (op === 3) { delete day(p).run; return done(0); } if (op === 6) { const { code, list } = sweep(p, n); return done(code, list); }
  if (op === 4) { if (n && !(p.items[DOUBLE] > 0)) return done(NO_ITEM); o.double = !!n; return done(0); } if (op === 7) { if (n && !SWEEP.some(id => p.items[id] > 0)) return done(NO_ITEM); o.selected = !!n; return done(0); } return s.unknown(42395, `${kind}/${op}`);
}
module.exports = { KIND, modes, rewards, Rule, GUARD, MINERS, DIG, LEADER, NO_ITEM, LIMIT, UNMET, value, flag, run, begin, exits, walk, battle, ended, sweep, start, act };
