'use strict';
/**
 * 圣灵谱尼：圣灵六环六关，全部通关后解绑谱尼的刻印，把谱尼超进化成圣灵谱尼。规则和数值的出处见 data/holy-puni.json。
 * 1 赛尔行囊：奉上四样东西。2 光荣记忆：借一只谱尼击败萨格罗斯、肯扎特、肯迪尔。3 盛夏之风：积累 3000 圣灵之力。
 * 4 圣光联军：按条件击败四个对手。5 光明之愿：用战利品启动，点亮六个光环。6 圣灵主宰：打圣灵谱尼，把七个神圣之环各积累到 7。
 * 面板读的计数：4945 第 1 位有圣灵谱尼、第 6 位免费解绑过；4946 过了几关；4947 第一关奉上了几样；4948、4950 第二、四关的进度位；4949 圣灵之力；
 *   4951、4952 第五关点亮和锁定的光环；121830 启动次数；4957～4963 周五到周四的神圣之环；16649～16652 第二到第五关今天打了几场。
 * 位标记 1000344：今天的第六关已经打输了。日期按北京时间。
 */
const P = require('./pets.cjs'), L = require('./layouts.cjs'), Super = require('./super-evolution.cjs'), Marks = require('./marks.cjs'), Rule = require('../data/holy-puni.json');
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“你没有可出战的精灵” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, NO_PET = 11001;
const LITTER = 300, HOLY = 5000, EVOLVE = 690, WHITE = 1714108, BLESS = 1714109, SPIRIT = 1714140, COINS = 1, EXP = 3, LOST = 1000344, OK = Buffer.alloc(4), DAY = 86400, ALL = 6;
const FIRST = 10556, MEMORY = [10556, 10557, 10558], SUMMER = 10559, ARMY = [10560, 10561, 10562, 10563], LIGHT = [10564, 10565], FINAL = 10566, LEND = 607;
const clock = { now: () => Math.floor(Date.now() / 1000) }, days = () => Math.floor((clock.now() + 8 * 3600) / DAY);
/** 神圣之环从周五起算；1970-01-01 是周四。 */
const today = () => (days() + 6) % 7;
const fresh = () => ({ level: 0, offered: 0, memory: 0, points: 0, army: 0, lamps: 0, locks: 0, record: 0, rings: [0, 0, 0, 0, 0, 0, 0], unbound: 0, day: {} });
const own = p => p.holy ??= fresh(), peek = p => p.holy || fresh(), day = p => own(p).day.n === days() ? own(p).day : own(p).day = { n: days() };
const all = p => [...p.bag, ...(p.reserve || []), ...(p.storage || [])], has = (p, id) => all(p).some(x => x.id === id);
const COUNTS = { 4946: 'level', 4947: 'offered', 4948: 'memory', 4949: 'points', 4950: 'army', 4951: 'lamps', 4952: 'locks', 121830: 'record' }, TRIES = { 16649: 'memory', 16650: 'summer', 16651: 'army', 16652: 'light' };
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  const h = peek(p); if (id === 4945) return (has(p, HOLY) ? 1 : 0) | (h.unbound ? 32 : 0); if (COUNTS[id]) return h[COUNTS[id]];
  if (id >= 4957 && id <= 4963) return h.rings[id - 4957]; if (TRIES[id]) return h.day.n === days() && h.day[TRIES[id]] || 0; return undefined;
}
const flag = (p, id) => id === LOST ? peek(p).day.n === days() && !!peek(p).day.lost : undefined;
/** 过了第几关。只有轮到这一关时才算数。 */
function pass(p, stage) { const h = own(p); if (h.level === stage - 1) h.level = stage; }

/* —— 对战 —— */
/** 对手编号是第几关的；每日次数记在哪。 */
const stageOf = id => MEMORY.includes(id) ? [2, 'memory'] : id === SUMMER ? [3, 'summer'] : ARMY.includes(id) ? [4, 'army'] : LIGHT.includes(id) ? [5, 'light'] : id === FINAL ? [6] : null;
/** 第四关要记下打出过的最大伤害和最后一击是不是致命一击。 */
function boss(id, random = Math.random) {
  const f = Rule.foes[id], pet = Array.isArray(f.pet) ? f.pet[Math.floor(random() * f.pet.length)] : f.pet, holy = { id, best: 0, crit: false };
  const hit = (b, s, o, { value: n, crit }) => { holy.best = Math.max(holy.best, n); holy.crit = !!crit && s.pet.hp <= 0; };
  return { pet, level: 100, hp: f.hp, moves: P.defaultMoves(pet, 100), rules: { noEqualize: true, noPercent: true }, hooks: { boost: f.hit, hurt: hit, slain: hit }, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * 100 / 7), holy };
}
/** 开打前检查并记次数。返回 { code } 或 { code: 0, boss }；不是这个活动的编号返回 null。 */
function challenge(p, id, lent = false) {
  const stage = stageOf(id); if (!stage) return null; const [n, tries] = stage, h = own(p);
  if (h.level < n - 1 || h.level >= n || MEMORY.includes(id) !== lent) return { code: UNMET };
  if (tries && (day(p)[tries] || 0) >= Rule.tries[tries]) return { code: LIMIT }; if (!tries && day(p).lost) return { code: LIMIT };
  if (!lent && !p.bag.some(x => x.hp > 0)) return { code: NO_PET };
  if (tries) day(p)[tries] = (day(p)[tries] || 0) + 1; const b = boss(id); b.holy.lent = lent; return { code: 0, boss: b };
}
/** 第二关借给玩家的谱尼：体力照实录，超出种族值的部分按刻印的办法加上。 */
function lent() {
  const { pet, level, hp, moves } = Rule.lend, mine = P.create(pet, level, 1, { dv: 31, nature: 0, ev: [255, 0, 0, 255, 0, 0], moves: moves.map(id => ({ id, pp: P.moves[id].pp })) });
  mine.mk = { ids: [0, 0, 0], stats: [hp - P.statsOf(mine)[0], 0, 0, 0, 0, 0], skills: [], gems: [] }; P.heal(mine); return mine;
}
const give = (p, id, n) => { p.items[id] = (p.items[id] || 0) + n; return [id, n]; };
/** 第四关各对手的胜利条件。 */
const ARMY_WIN = [(b, f) => f.best > Rule.damage, b => b.me.pet.hp >= b.me.stats[0], b => b.round <= Rule.rounds, (b, f) => f.crit];
/** 打完一场，返回 { items }。battle 是打完的对战。 */
function ended(p, { holy: f }, won, battle, random = Math.random) {
  const h = own(p), id = f.id, out = { items: [] };
  if (!won) { if (id === FINAL) day(p).lost = 1; return out; }
  if (MEMORY.includes(id)) { h.memory |= 1 << id - FIRST; if (h.memory === 7) pass(p, 2); }
  else if (id === SUMMER) { h.points = Math.min(Rule.target, h.points + Rule.points); if (h.points >= Rule.target) pass(p, 3); }
  else if (ARMY.includes(id)) { const i = ARMY.indexOf(id); if (ARMY_WIN[i](battle, f)) h.army |= 1 << i; if (h.army === 15) pass(p, 4); }
  else if (LIGHT.includes(id)) { const [lo, hi] = Rule.drop; out.items.push(give(p, id === LIGHT[0] ? WHITE : BLESS, lo + Math.floor(random() * (hi - lo + 1)))); }
  else { out.items.push(give(p, SPIRIT, 1)); const i = today(); if (!day(p).won) { day(p).won = 1; h.rings[i] = Math.min(Rule.rings, h.rings[i] + 1); } finish(p); }
  return out;
}
/** 七个环都满了就通关。超进化要用的谱尼得玩家自己先有。 */
function finish(p) { const h = own(p); if (h.level === 5 && h.rings.every(n => n >= Rule.rings)) h.level = ALL; }

/* —— 超进化与解绑 —— */
/** 获得页的超进化（编号 690）：六关都过、免费解绑过，把谱尼变成圣灵谱尼，不要材料。别的编号返回 null。 */
function evolve(p, pet, id) {
  if (id !== EVOLVE) return null; const h = peek(p); if (pet.id !== LITTER || h.level < ALL || !h.unbound || has(p, HOLY)) return UNMET;
  Super.transform(p, pet, HOLY); return 0;
}
/** 免费解绑绑在谱尼身上的刻印，最多三个（按获得时间点名，空位是 0）；还装着的顺手卸下来。 */
function unbind(p, times) {
  for (const m of p.marks || []) if (times.includes(m.t) && m.mon === LITTER) { const worn = m.pet; Object.assign(m, { mon: 0, move: 0, pet: 0 }); Marks.refresh(p, worn); } own(p).unbound = 1;
}

/* —— 花钻石 —— */
const Buys = Rule.diamonds, NO_DIAMONDS = 210205, usedUp = (p, key) => key === 'final' ? !!day(p).lost : (day(p)[key] || 0) > 0;
/** 1104：只卖正做到那一关的通关，和今天用过的次数。不归这里管的返回 null。 */
function buy(p, product, n) {
  const at = Buys.passes.findIndex(v => v[0] === product), g = at >= 0 ? Buys.passes[at] : Buys.times.find(v => v[0] === product); if (!g) return null;
  if (n !== 1 || !(at >= 0 ? own(p).level === at : usedUp(p, g[4]))) return { code: UNMET }; const [, item, price] = g; if ((p.diamonds || 0) < price) return { code: NO_DIAMONDS };
  p.diamonds -= price; p.items[item] = (p.items[item] || 0) + 1; return { code: 0, price };
}
const spend = (p, item) => { if (!p.items[item]) return false; p.items[item]--; return true; };
/** 1、k 一键通过第 k 关。 */
function skip(p, k) { const g = Buys.passes[k - 1], h = own(p); if (!g || h.level !== k - 1 || !spend(p, g[1])) return UNMET; h.level = k; return 0; }
/** 兑换 10488～10492：当天用掉的次数少记一次。不归这里管的返回 null。 */
function exchange(p, id) {
  const g = Buys.times.find(v => v[3] === id); if (!g) return null; const key = g[4]; if (!usedUp(p, key) || !spend(p, g[1])) return { code: UNMET };
  if (key === 'final') delete day(p).lost; else day(p)[key]--; return { code: 0, items: [] };
}

/* —— 面板上的操作 —— */
const amount = (p, id) => id === COINS ? p.coins : id === EXP ? p.expPool : p.items[id] || 0;
const take = (p, id, n) => { if (id === COINS) p.coins -= n; else if (id === EXP) p.expPool -= n; else p.items[id] -= n; };
/** 第一关：按顺序奉上，参数是第几样。面板读的是已经奉上几样。 */
function offer(p, i) {
  const h = own(p), [id, n] = Rule.offer[i - 1] || []; if (!id || h.level !== 0 || h.offered !== i - 1) return UNMET; if (amount(p, id) < n) return NO_ITEM;
  take(p, id, n); h.offered = i; if (i === Rule.offer.length) pass(p, 1); return 0;
}
/** 第五关启动：一次点亮或熄灭两个光环，可能挑到已经亮着的；锁住的不会灭。 */
function activate(p, random = Math.random) {
  const h = own(p); if (h.level !== 4) return UNMET; if (!(p.items[WHITE] > 0 && p.items[BLESS] > 0)) return NO_ITEM; p.items[WHITE]--; p.items[BLESS]--;
  const off = [0, 1, 2, 3, 4, 5], two = [0, 1].map(() => off.splice(Math.floor(random() * off.length), 1)[0]).reduce((m, i) => m | 1 << i, 0);
  h.lamps = random() * 100 < Rule.lightOdds ? h.lamps | two : h.lamps & ~(two & ~h.locks); h.record = Math.min(Rule.record, h.record + 1); if (h.lamps === 63) pass(p, 5); return 0;
}
/** 启动满 10 次，可以锁住一个亮着的光环。参数是第几个加 10。 */
function lock(p, arg) {
  const h = own(p), bit = 1 << arg - 11; if (h.level !== 4 || arg < 11 || arg > 16 || h.record < Rule.record || !(h.lamps & bit) || h.locks & bit) return UNMET;
  h.record = 0; h.locks |= bit; return 0;
}
/** 第六关合成：24 个神圣之灵换今天那个环的 1 点进度。 */
function merge(p) {
  const h = own(p), i = today(); if (h.level !== 5 || h.rings[i] >= Rule.rings) return UNMET; if ((p.items[SPIRIT] || 0) < Rule.spirits) return NO_ITEM;
  p.items[SPIRIT] -= Rule.spirits; h.rings[i]++; finish(p); return 0;
}
/** 借精灵开战（第二关）：对手 607～609。别的编号是新手剧情的试用，返回 false。 */
function lend(s, id) {
  if (id < LEND || id >= LEND + MEMORY.length) return false; const f = s.battle ? { code: UNMET } : challenge(s.player, MEMORY[id - LEND], true);
  if (f.code) { s.error(4517, f.code); return true; } s.changed(); s.reply(4517, OK); s.beginBattle(require('./bosses.cjs').create(f.boss), L.LENT, f.boss, [lent()]); return true;
}
const commands = {
  /** 面板操作：种类，参数。1 一键通关，4 第一关奉上，8 锁光环，9 启动，12 合成；其余是没做的花钻石按钮。 */
  46342(s, r) {
    const kind = r.u32(), arg = r.u32(), p = s.player; if (![1, 4, 8, 9, 12].includes(kind)) return s.unknown(46342, kind); if (s.battle) return s.error(46342, UNMET);
    const code = kind === 1 ? skip(p, arg) : kind === 4 ? offer(p, arg) : kind === 8 ? lock(p, arg) : kind === 9 ? activate(p) : merge(p); if (code) return s.error(46342, code);
    s.changed(); s.reply(46342, OK); if (kind === 4) s.coins();
  },
  /** 获得页的免费解绑：谱尼的捕获时间，再是三个刻印的获得时间。 */
  46343(s, r) { if (s.battle) return s.error(46343, UNMET); r.u32(); unbind(s.player, [r.u32(), r.u32(), r.u32()].filter(Boolean)); s.changed(); s.reply(46343, OK); },
};
module.exports = { buy, skip, exchange, Rule, NO_ITEM, LIMIT, UNMET, NO_PET, clock, value, flag, challenge, lent, lend, ended, evolve, unbind, offer, activate, lock, merge, commands };
