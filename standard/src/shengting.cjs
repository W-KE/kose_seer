'use strict';
/**
 * 圣霆·雷伊（2017 年 6 月的活动）：按顺序过四关，领圣霆雷伊，再用圣霆之兆换专属刻印、第五技能和特性。
 * 1 自我突破：借圣霆雷伊打三种形态的雷伊。2 雷电训练：对三位电系强者各打出足够的累计伤害。3 圣灵考验：打谱尼攒三种道具，提炼成 100 点圣灵之力。
 * 4 终极试炼：打赢圣霆雷伊；打赢四神兽能削弱它的实力，实力越低特效越少。
 * 面板读的计数：101244 第 1 位领过圣霆雷伊、第 2 位三件套换过；101245 过了几关；101246～101248 是当前这一关的进度
 * （第二关三份累计伤害；第三关圣灵之力、三种道具的个数、上一场掉的个数，后两个按字节打包；第四关削弱了百分之几）；18282～18285 今天用掉的次数。
 * 花钻石的“至尊获得”、买挑战次数（兑换 10351～10354）和一键通关照做；买圣灵之力和圣霆之兆不做，客户端买的时候提示“已下架”。
 */
const P = require('./pets.cjs'), L = require('./layouts.cjs'), Marks = require('./marks.cjs'), Daily = require('./daily.cjs'), Bosses = require('./bosses.cjs'), Shop = require('./shop.cjs'), Rule = require('../data/shengting.json');
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001;
const CMD = 42343, STEP = 8, SKIP = 9, DAMAGE = 10, SUPREME = 1, ONE_STEP = 2, REFINE = 11, ALL = 2, EXCHANGE = 13, ONCE = 1, LEND = 587, PHYSICAL = 1, SPECIAL = 2, STATUS = 4, PARALYSIS = 0;
const GOT = 101244, DONE = 101245, SLOTS = [101246, 101247, 101248], USED = { 18282: 'training', 18283: 'refine', 18284: 'final', 18285: 'power' }, OK = Buffer.alloc(4);
const clock = { now: () => Math.floor(Date.now() / 1000) }, days = () => Math.floor((clock.now() + 8 * 3600) / 86400);
const own = p => p.shengting ??= { step: 0, damage: [0, 0, 0], force: 0, stones: [0, 0, 0], last: [0, 0, 0], weak: 0 };
const day = p => own(p).day?.n === days() ? own(p).day : own(p).day = { n: days(), training: 0, refine: 0, final: 0, power: 0 };
const pack = list => list.reduce((n, v, i) => n | v << i * 8, 0);
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  if (USED[id]) return day(p)[USED[id]]; const w = own(p); if (id === GOT) return (w.got ? 1 : 0) | (w.power ? 2 : 0); if (id === DONE) return w.step;
  const slot = SLOTS.indexOf(id); if (slot < 0) return undefined; return [[], w.damage, [w.force, pack(w.stones), pack(w.last)], [w.weak]][w.step]?.[slot] || 0;
}
/** 圣霆雷伊的常驻特效：免疫异常和能力下降；技能必中且次数无限；先制；按档位再加必定先手、伤害倍数、秒杀、封属、免物伤、受到攻击使对方麻痹、每回合固定伤害。 */
function might(v) {
  const hooks = { sureAim: true, boost: v.hit };
  if (v.seal) hooks.seal = () => true; if (v.ward) hooks.filter = (b, s, n, { m }) => m.category === PHYSICAL ? 0 : n; if (v.kill) hooks.used = (b, s, o, c) => { if (c.m.category !== STATUS && c.hit && b.roll(v.kill)) b.lose(o, o.pet.hp); };
  if (v.sting) hooks.hurt = (b, s, o) => { if (!b.resists(o, PARALYSIS)) b.inflict(o, PARALYSIS); }; if (v.chip) hooks.round = (b, s, o) => { if (o.pet.hp > 0) b.direct(o, v.chip); };
  return { rules: { priority: v.first ? 99 : v.priority, immune: true, noDrop: true, freePp: true }, hooks };
}
const movesOf = pet => [...P.pets[pet].moves.map(m => m[0]).slice(-4), ...(P.pets[pet].fifth || []).map(m => m[0])].filter(id => P.moves[id]).slice(-5);
const foe = (pet, hp, more = {}) => ({ pet, level: 100, hp, moves: movesOf(pet), rules: {}, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * 100 / 7), ...more });
const tier = p => Rule.might.find(v => 100 - own(p).weak >= v.above);
/** 这一场的对手；编号不归这里管的返回 null，现在不能打的返回 { code }。 */
function fight(p, id) {
  const w = own(p), d = day(p), at = (step, count, make) => w.step !== step ? { code: UNMET } : count && d[count] >= Rule.limits[count] ? { code: LIMIT } : { count, boss: make() };
  const k = Rule.training.findIndex(v => v.id === id); if (k >= 0) { const v = Rule.training[k]; return w.damage[k] >= v.goal ? { code: TAKEN } : at(1, 'training', () => foe(v.pet, v.hp, { shengting: { training: k } })); }
  if (id === Rule.spirit.id) return at(2, null, () => foe(Rule.spirit.pet, Rule.spirit.hp, { shengting: { spirit: true } }));
  const beast = Rule.beasts.find(v => v.id === id); if (beast) return at(3, 'final', () => foe(beast.pet, beast.hp, { shengting: { beast: beast.how }, rules: { immune: true, noDrop: true, freePp: true }, hooks: { sureAim: true, slain: (b, s, o, info) => { b.fatal = info; } } }));
  if (Rule.might.some(v => v.id === id)) return at(3, 'final', () => { const v = tier(p); return foe(Rule.power.pet, v.hp, { ...might(v), shengting: { final: true } }); });
  if (id === Rule.power.id) return !w.got || w.power ? { code: UNMET } : d.power >= Rule.limits.power ? { code: LIMIT } : { count: 'power', boss: foe(Rule.power.pet, Rule.power.hp, { ...might(Rule.power), shengting: { power: true } }) };
  return null;
}
/** 41129 开战。不归这里管的返回 false。 */
function start(s, id) {
  const p = s.player, f = fight(p, id); if (!f) return false; const code = f.code || (s.battle ? UNMET : p.bag.some(x => x.hp > 0) ? 0 : NO_PET); if (code) { s.error(41129, code); return true; }
  if (f.count) day(p)[f.count]++; own(p).last = [0, 0, 0]; s.changed(); s.beginBattle(Bosses.create(f.boss), 3, f.boss); return true;
}
/** 第一关：借来的圣霆雷伊，和依次登场的三种雷伊。 */
function borrowed() {
  const { pet, hp, moves } = Rule.lend, mine = P.create(pet, 100, 1, { dv: 31, nature: 0, moves: moves.map(id => ({ id, pp: P.moves[id].pp })) }); P.heal(mine);
  const [first, ...rest] = Rule.forms.map(v => ({ ...foe(v.pet, v.hp), moves: v.moves })); return { bag: [mine], boss: { ...first, lendHp: hp, team: rest.map(v => ({ hp: v.hp, enemy: Bosses.create(v) })), shengting: { breakthrough: true } } };
}
/** 4517 借精灵开战。不归这里管的返回 false。 */
function lend(s, id) {
  if (id !== LEND) return false; if (s.battle || own(s.player).step) { s.error(4517, UNMET); return true; }
  const { bag, boss } = borrowed(); s.reply(4517, OK); s.beginBattle(Bosses.create(boss), L.LENT, boss, bag); return true;
}
const condition = { crit: (b, fatal) => !!fatal?.crit, special: (b, fatal) => fatal?.m.category === SPECIAL, full: b => b.me.pet.hp >= b.me.stats[0], status: (b, fatal) => !fatal && P.moves[b.me.slot?.id]?.category === STATUS };
const pass = (p, step) => { if (own(p).step === step - 1) own(p).step = step; };
/** 打完一场。返回得到的 [[道具, 数量]]。 */
function ended(p, { shengting: what }, won, battle, random = Math.random) {
  const w = own(p);
  if (what.breakthrough) { if (won) pass(p, 1); return []; }
  if (what.training !== undefined) { const k = what.training; w.damage[k] = Math.min(Rule.training[k].goal, w.damage[k] + (won ? battle.foe.stats[0] : battle.foe.stats[0] - battle.foe.pet.hp)); if (Rule.training.every((v, i) => w.damage[i] >= v.goal)) pass(p, 2); return []; }
  if (!won) return [];
  if (what.spirit) { const [low, high] = Rule.spirit.drop; w.last = w.stones.map(() => low + Math.floor(random() * (high - low + 1))); w.stones = w.stones.map((n, i) => n + w.last[i] > Rule.spirit.store ? 0 : n + w.last[i]); }
  if (what.beast) w.weak = Math.min(100, w.weak + (condition[what.beast](battle, battle.fatal) ? 2 : 1));
  if (what.final) pass(p, 4);
  if (what.power) { const { item } = Rule.power; p.items[item] = (p.items[item] || 0) + 1; return [[item, 1]]; }
  return [];
}
/** 领圣霆雷伊：1 级，特性和第五技能锁着。 */
function claim(p, nextCatchTime) {
  const w = own(p); if (w.got) return { code: TAKEN }; if (w.step < 4) return { code: UNMET };
  w.got = 1; const pet = P.create(Rule.power.pet, 1, nextCatchTime()); pet.locked = { trait: 1, fifth: 1 }; P.learnFifth(pet); p.storage.push(pet); return { code: 0, pet };
}
/** 用 30 个圣霆之兆换三件套，圣霆雷伊要在首发。 */
function empower(p) {
  const w = own(p), { item, need, mark, pet: id } = Rule.power, lead = p.bag[0]; if (w.power) return { code: TAKEN }; if (!w.got || lead?.id !== id) return { code: UNMET }; if ((p.items[item] || 0) < need) return { code: NO_ITEM };
  p.items[item] -= need; w.power = 1; delete lead.locked; P.learnFifth(lead); Marks.add(p, mark); return { code: 0, mark };
}
function refine(p) {
  const w = own(p), d = day(p), sum = w.stones.reduce((a, b) => a + b, 0); if (w.step !== 2 || !sum) return { code: UNMET }; if (d.refine >= Rule.limits.refine) return { code: LIMIT };
  d.refine++; w.force = Math.min(Rule.spirit.goal, w.force + sum); w.stones = [0, 0, 0]; w.last = [0, 0, 0]; if (w.force >= Rule.spirit.goal) pass(p, 3); return { code: 0 };
}
/** 1104 花钻石买挑战次数用的中间道具。不归这里管的返回 null。 */
function buy(p, product, n) {
  const at = product - Rule.supreme.product; if (at >= 0 && at < Rule.supreme.prices.length) return buySupreme(p, at, n);
  const skip = Rule.skip[product]; if (skip) return buySkip(p, skip, n);
  const g = Rule.buy[product]; if (!g) return null; if (n !== 1 || day(p)[g.count] <= 0) return { code: UNMET }; if ((p.diamonds || 0) < g.price) return { code: Shop.NO_DIAMONDS };
  p.diamonds -= g.price; p.items[g.item] = (p.items[g.item] || 0) + 1; return { code: 0, price: g.price };
}
/** 至尊获得按过了几关分四档商品，只能买当前这一档。 */
function buySupreme(p, at, n) {
  const w = own(p), price = Rule.supreme.prices[at], item = Rule.supreme.item + at; if (n !== 1 || w.got || w.step !== at) return { code: w.got ? TAKEN : UNMET };
  if ((p.diamonds || 0) < price) return { code: Shop.NO_DIAMONDS }; p.diamonds -= price; p.items[item] = 1; return { code: 0, price };
}
/** 8、1：用掉买到的商品直接领圣霆雷伊，三件套一起开（推断：官方页面和攻略都没写这一档给什么）。 */
function supreme(p, nextCatchTime) {
  const w = own(p); if (w.got) return { code: TAKEN }; const item = Rule.supreme.item + w.step; if (!p.items[item]) return { code: UNMET };
  p.items[item]--; w.got = 1; w.power = 1; const pet = P.create(Rule.power.pet, 1, nextCatchTime()); P.learnFifth(pet); p.storage.push(pet); Marks.add(p, Rule.power.mark); return { code: 0, pet, mark: Rule.power.mark };
}
/** 一键通关、一键完成累计伤害、一键击败谱尼：只在正做到那一关时卖。 */
function buySkip(p, g, n) {
  const w = own(p); if (n !== 1 || w.got || w.step !== g.step) return { code: UNMET }; if ((p.diamonds || 0) < g.price) return { code: Shop.NO_DIAMONDS };
  p.diamonds -= g.price; p.items[g.item] = (p.items[g.item] || 0) + 1; return { code: 0, price: g.price };
}
const spend = (p, product) => { const { item } = Rule.skip[product]; if (!p.items[item]) return false; p.items[item]--; return true; };
/** 9、k 一键通过第 k 关。 */
function skipStage(p, k) { if (own(p).step !== k - 1 || !spend(p, [250846, 250847, 250848, 250849][k - 1])) return { code: UNMET }; own(p).step = k; return { code: 0 }; }
/** 10、k 一键打满第 k 个累计伤害。 */
function skipTraining(p, k) {
  const w = own(p), v = Rule.training[k - 1]; if (!v || w.step !== 1 || w.damage[k - 1] >= v.goal || !spend(p, 250851)) return { code: UNMET };
  w.damage[k - 1] = v.goal; if (Rule.training.every((t, i) => w.damage[i] >= t.goal)) pass(p, 2); return { code: 0 };
}
/** 11、1 一键击败谱尼：和打赢一场一样掉道具。 */
function skipSpirit(p, random) { if (own(p).step !== 2 || !spend(p, 250853)) return { code: UNMET }; ended(p, { shengting: { spirit: true } }, true, null, random); return { code: 0 }; }
/** 兑换 10351～10354：用掉中间道具，今天用掉的次数减一。不归这里管的返回 null。 */
function exchange(p, id) {
  const g = Object.values(Rule.buy).find(v => v.exchange === id); if (!g) return null; if (!p.items[g.item]) return { code: NO_ITEM }; if (day(p)[g.count] <= 0) return { code: UNMET };
  p.items[g.item]--; day(p)[g.count]--; return { code: 0 };
}
const commands = {
  /** 8、2 领圣霆雷伊；8、1 至尊获得；9～10 和 11、1 一键；11、2 全部提炼；13、1 换三件套。其余不做。 */
  [CMD](s, r) {
    const kind = r.u32(), op = r.u32(), p = s.player; if (s.battle) return s.error(CMD, UNMET);
    const next = () => s.store.nextCatchTime(p);
    const done = kind === SKIP ? skipStage(p, op) : kind === DAMAGE ? skipTraining(p, op) : kind === REFINE && op === ONCE ? skipSpirit(p) : kind === STEP && op === SUPREME ? supreme(p, next) : kind === STEP && op === ONE_STEP ? claim(p, next) : kind === REFINE && op === ALL ? refine(p) : kind === EXCHANGE && op === ONCE ? empower(p) : null;
    if (!done) return s.unknown(CMD, `${kind}/${op}`); if (done.code) return s.error(CMD, done.code); if (done.pet) Daily.record(p, Daily.KIND.PET); s.changed(); s.reply(CMD, OK); if (done.pet || done.mark) s.reply(8004, L.award(done.mark ? [[done.mark, 1]] : [], done.pet));
  },
};
module.exports = { Rule, NO_ITEM, LIMIT, UNMET, TAKEN, clock, value, fight, start, lend, borrowed, ended, claim, supreme, skipStage, skipTraining, skipSpirit, empower, refine, buy, exchange, commands };
