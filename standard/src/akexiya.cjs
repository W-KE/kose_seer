'use strict';
/**
 * 冰之契约·阿克希亚（面板 AkexiyaEvoMainPanel）。四关按顺序打：混沌之袭（借女皇·阿克希亚打混沌地王）、陨星之锋（对扫荡之锋累积伤害）、冰雪之殇（借扫荡之锋连过十人）、
 * 天心之契（挑战女皇攒融合进度，最后击败幻象）。过完客户端自动兑换 11770 领精灵；能力提升打三档挑战攒冰雪之心，换第五技能、特性和刻印。
 * 面板读的计数：101669 状态（位 1 得到精灵，位 2~4 三项提升做过没有），101670 过了几关，18661、18662、18664、18665 四关今天打过几次，
 * 101671 低 16 位是累积伤害、高位是扫荡之锋的形态，18663 形态开始的时刻，101672 冰雪之殇过了几轮，101673 融合进度几步，18666 能力提升今天打过几次。
 * 次数一律按北京时间每天重置。花钻石的至尊获得、一键通过、买次数和买冰雪之心照做：先买到中间物品，客户端再发兑换或命令用掉它。
 */
const P = require('./pets.cjs'), L = require('./layouts.cjs'), Marks = require('./marks.cjs'), Daily = require('./daily.cjs'), Rule = require('../data/akexiya.json');
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵”；付费项目回“该商品已下架”。 */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001, GONE = 1965054;
const DAY = 86400, OK = Buffer.alloc(4), ICE = 15, EXCHANGE = { onekey: 11769, reward: 11770 };
/** 挑战编号：S1、S3 借精灵（4517），其余带自己的队伍（41129）。 */
const S1 = 822, S3 = 823, S2 = 13661, S4 = 13664, LAST = 13668, UP = 13669;
const STATE = 101669, STEP = 101670, STATES2 = 101671, ROUND = 101672, FUSION = 101673, FORM_AT = 18663;
const USED = { 18661: 's1', 18662: 's2', 18664: 's3', 18665: 's4', 18666: 'up' };
const clock = { now: () => Math.floor(Date.now() / 1000) }, days = () => Math.floor((clock.now() + 8 * 3600) / DAY);
const own = p => p.akexiya ??= { step: 0, damage: 0, form: 0, at: 0, round: 0, fusion: 0 };
const today = p => own(p).day?.n === days() ? own(p).day : own(p).day = { n: days() };
const used = (p, key) => today(p)[key] || 0, all = p => [...p.bag, ...p.reserve || [], ...p.storage, ...p.elite || []], mine = p => all(p).filter(x => x.id === Rule.pet);
/** 三项提升按面板 [19, 1~3] 的顺序。 */
const UPGRADES = ['mark', 'trait', 'fifth'];
const upgraded = (p, what) => what === 'mark' ? !!own(p).mark : mine(p).length > 0 && mine(p).every(x => !x.locked?.[what]);
const state = p => (own(p).got ? 1 : 0) | UPGRADES.reduce((bits, what, i) => bits | (upgraded(p, what) ? 2 << i : 0), 0);
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  if (id === STATE) return state(p); if (id === STEP) return own(p).step; if (USED[id]) return used(p, USED[id]); if (id === STATES2) return own(p).damage + own(p).form * 0x10000;
  return id === FORM_AT ? own(p).at : id === ROUND ? own(p).round : id === FUSION ? own(p).fusion : undefined;
}
/** 扫荡之锋三种形态，规则照面板上的说明。 */
const FORMS = [
  { hooks: { boost: 2, sure: true } },
  { hooks: { filter: (b, s, n) => Math.floor(n / 2), hurt: (b, s) => { b.shift(s, 1, 1); b.shift(s, 3, 1); } } },
  { rules: { priority: 99 }, hooks: { used: (b, s, o, { m }) => { if (m.category !== 4 && b.roll(10)) b.lose(o, o.pet.hp); } } },
];
const ALL = [0, 1, 2, 3, 4, 5];
/** 冰雪之殇十个对手的特殊能力，顺序与 stage3.rounds 一致。 */
const ABILITIES = [
  {}, { hooks: { critPlus: 8 } }, { rules: { priority: 2 } },
  { hooks: { round: (b, s, o) => { b.shift(o, 4, -2); b.shift(o, 5, -2); } } },
  { hooks: { used: (b, s, o, { m }) => { if (m.category !== 4) o.stages.forEach((n, i) => { if (n > 0) { b.shift(s, i, n); b.shift(o, i, -n); } }); } } },
  { rules: { regen: 250 } }, { hooks: { sure: true } },
  { hooks: { round: (b, s, o) => { if (b.roll(50)) b.inflict(o, ICE); } } },
  { hooks: { round: (b, s, o) => { b.direct(o, 220); } } },
  { hooks: { round: (b, s) => { for (const i of ALL) b.shift(s, i, 1); } } },
];
/** 一个对手。hit 是攻击伤害的倍数；kind 记下是哪一关，打完按它结算。 */
function boss(foe, hp, kind, { rules = {}, hooks = {} } = {}) {
  return { pet: foe.pet, level: 100, hp, moves: foe.moves || P.create(foe.pet, 100, 0).moves.map(m => m.id), rules: { noEqualize: true, noPercent: true, ...rules }, hooks: { ...hooks, boost: (hooks.boost || 1) * foe.hit }, coins: 0, exp: Math.floor((P.pets[foe.pet].exp || 50) * 100 / 7), akexiya: kind };
}
const usable = p => p.bag.some(x => x.hp > 0);
/** 借出的精灵，只在这一场里存在：固定性格、个体 31，体力补到指定数值。 */
function lend({ pet, moves, fifth }, hp) {
  const x = P.create(pet, 100, 1, { dv: 31, nature: 0, moves: [...moves, fifth].map(id => ({ id, pp: P.moves[id].pp })) });
  x.hpUp = hp - P.statsOf(x)[0]; x.hp = hp; return x;
}
/** 今天还能打就记一次。 */
function spend(p, key) { if (used(p, key) >= Rule.daily[key]) return false; today(p)[key] = used(p, key) + 1; return true; }
/** 这一关现在能不能打。 */
const open = (p, step) => !own(p).got && own(p).step === step;
/** 借精灵的两关。返回 null（编号不归这里）、{ code } 或 { boss, bag }。 */
function lent(p, id) {
  const stage = id === S1 ? 1 : id >= S3 && id < S3 + Rule.stage3.rounds.length ? 3 : 0; if (!stage) return null;
  if (stage === 1) { if (!open(p, 0)) return { code: UNMET }; if (!spend(p, 's1')) return { code: LIMIT }; const { lent: l, foe } = Rule.stage1; return { boss: boss(foe, foe.hp, { s1: 1, lent: 1 }), bag: [lend(l, l.hp)] }; }
  const n = own(p).round; if (!open(p, 2) || id !== S3 + n) return { code: UNMET }; if (!spend(p, 's3')) return { code: LIMIT };
  const { lent: l, rounds, hit } = Rule.stage3, r = rounds[n]; return { boss: boss({ pet: r.pet, moves: r.moves, hit }, r.hp, { s3: n, lent: 1 }, ABILITIES[n]), bag: [lend(l, r.lent)] };
}
const expired = p => !own(p).form || clock.now() - own(p).at >= Rule.stage2.period;
function reroll(p, random = Math.random) { own(p).form = 1 + Math.floor(random() * FORMS.length); own(p).at = clock.now(); }
/** 扫荡之锋会回血，通关看的是累计打出的伤害，不是它掉了多少体力：受到攻击伤害和固定伤害时记下来。 */
function counted(b) {
  const h = b.hooks, hurt = h.hurt, add = ({ value }) => { b.akexiya.dealt += value; };
  h.hurt = (bt, s, o, x) => { add(x); hurt?.(bt, s, o, x); }; h.slain = (bt, s, o, x) => add(x); h.soaked = (bt, s, o, x) => add(x); return b;
}
/** 带自己队伍的挑战。返回 null（编号不归这里）、{ code } 或 { boss }。 */
function challenge(p, id) {
  if (id < S2 || id >= UP + Rule.up.length) return null; if (!usable(p)) return { code: NO_PET };
  if (id >= UP) {
    const tier = id - UP, f = Rule.up[tier]; if (!own(p).got || p.bag[0]?.id !== Rule.pet) return { code: UNMET }; if (!spend(p, 'up')) return { code: LIMIT };
    return { boss: boss(f, f.hp, { up: tier }) };
  }
  if (id < S4) {
    const form = id - S2; if (!open(p, 1) || own(p).form !== form + 1) return { code: UNMET }; if (!spend(p, 's2')) return { code: LIMIT };
    const f = Rule.stage2, hp = f.damage - own(p).damage; return { boss: counted(boss(f, hp, { s2: 1, dealt: 0 }, FORMS[form])) };
  }
  const { foe, last } = Rule.stage4, n = own(p).fusion; if (!open(p, 3) || id !== (n < foe.hp.length ? S4 + n : LAST)) return { code: UNMET }; if (!spend(p, 's4')) return { code: LIMIT };
  return { boss: id === LAST ? boss(last, last.hp, { last: 1 }) : boss(foe, foe.hp[n], { s4: n }) };
}
/** 打完一场，返回得到的 [[道具, 数量]]。 */
function ended(p, { akexiya: kind }, won, random = Math.random) {
  const a = own(p);
  if ('up' in kind) {
    if (!won) return []; const [low, high] = Rule.up[kind.up].hearts, n = low + Math.floor(random() * (high - low + 1));
    p.items[Rule.item] = (p.items[Rule.item] || 0) + n; return [[Rule.item, n]];
  }
  if ('s2' in kind) { if (a.step === 1) { a.damage = won ? Rule.stage2.damage : Math.min(Rule.stage2.damage, a.damage + kind.dealt); if (a.damage >= Rule.stage2.damage) a.step = 2; } return []; }
  if ('s4' in kind || kind.last) { if (a.step === 3) { if (!won) a.fusion = 0; else if (kind.last) a.step = 4; else a.fusion = kind.s4 + 1; } return []; }
  if (!won) return [];
  if (kind.s1 && a.step === 0) a.step = 1;
  if ('s3' in kind && a.step === 2 && a.round === kind.s3) { a.round++; if (a.round === Rule.stage3.rounds.length) a.step = 3; }
  return [];
}
/* —— 花钻石 —— */
const Buys = Rule.diamonds, NO_DIAMONDS = 210205, fusionAt = k => k < 3 ? k : Rule.stage4.foe.hp.length;
/** 商品 → { item 中间物品, price, ok 现在能不能买 }。 */
const products = {}, sell = ([product, item, price], ok) => { products[product] = { item, price, ok }; };
sell(Buys.all, p => !own(p).got);
Buys.stages.forEach((g, k) => sell(g, p => open(p, k)));
Buys.rounds.forEach((g, k) => sell(g, p => open(p, 2) && own(p).round === k));
Buys.fusions.forEach((g, k) => sell(g, p => open(p, 3) && own(p).fusion === fusionAt(k)));
for (const g of Buys.times) sell(g, p => used(p, g[3]) > 0);
sell(Buys.heart, p => !!own(p).got);
/** 1104。不归这里管的返回 null。 */
function buy(p, product, n) {
  const g = products[product]; if (!g) return null; if (n !== 1 || !g.ok(p)) return { code: UNMET }; if ((p.diamonds || 0) < g.price) return { code: NO_DIAMONDS };
  p.diamonds -= g.price; p.items[g.item] = (p.items[g.item] || 0) + 1; return { code: 0, price: g.price };
}
const take = (p, [, item]) => { if (!p.items[item]) return false; p.items[item]--; return true; };
/** 15、k 一键通过第 k 关；17、k 冰雪之殇第 k 阶段；18、k 天心之契第 k 场。返回结果码。 */
function skip(p, kind, k) {
  const i = k - 1, a = own(p), g = kind === 15 ? Buys.stages[i] : kind === 17 ? Buys.rounds[i] : Buys.fusions[i]; if (!g || !products[g[0]].ok(p) || !take(p, g)) return UNMET;
  if (kind === 15) a.step = k; else if (kind === 17) { if (++a.round === Rule.stage3.rounds.length) a.step = 3; } else if (k === Buys.fusions.length) a.step = 4; else a.fusion++;
  return 0;
}
/** 至尊获得：直接领女皇，三项提升一起开（给什么是推断的，和圣霆雷伊一样）。 */
function direct(p, nextCatchTime) {
  if (own(p).got || !take(p, Buys.all)) return { code: UNMET }; const pet = P.create(Rule.pet, 1, nextCatchTime()); Object.assign(own(p), { got: 1, step: 4, mark: 1 }); P.learnFifth(pet);
  (p.bag.length < 6 ? p.bag : p.storage).push(pet); Marks.add(p, Rule.mark); Daily.record(p, Daily.KIND.PET); return { code: 0, pet, items: [[Rule.mark, 1]] };
}
/** 兑换：11770 四关打完领精灵，11769 至尊获得，11771～11775 当天次数，11776 冰雪之心。返回 null 表示编号不归这里。 */
function exchange(p, id, nextCatchTime) {
  if (id === EXCHANGE.onekey) return direct(p, nextCatchTime);
  const times = Buys.times.find(v => v[4] === id); if (times) { const key = times[3]; if (!used(p, key) || !take(p, times)) return { code: UNMET }; today(p)[key]--; return { code: 0, items: [] }; }
  if (id === Buys.heart[3]) { if (!take(p, Buys.heart)) return { code: NO_ITEM }; p.items[Rule.item] = (p.items[Rule.item] || 0) + 1; return { code: 0, items: [[Rule.item, 1]] }; }
  if (id !== EXCHANGE.reward) return null;
  if (own(p).got) return { code: TAKEN }; if (own(p).step < 4) return { code: UNMET };
  const pet = P.create(Rule.pet, 1, nextCatchTime()); pet.locked = { trait: 1, fifth: 1 }; own(p).got = 1;
  (p.bag.length < 6 ? p.bag : p.storage).push(pet); Daily.record(p, Daily.KIND.PET); return { code: 0, pet };
}
/** 用冰雪之心换一项提升。返回 { code, mark }。 */
function upgrade(p, what) {
  if (!what || !own(p).got) return { code: UNMET }; if (upgraded(p, what)) return { code: TAKEN };
  if (what !== 'mark' && !mine(p).length) return { code: NO_PET }; if ((p.items[Rule.item] || 0) < Rule.need) return { code: NO_ITEM };
  p.items[Rule.item] -= Rule.need; if (what === 'mark') { Marks.add(p, Rule.mark); own(p).mark = 1; return { code: 0, mark: Rule.mark }; }
  for (const pet of mine(p)) { if (!pet.locked) continue; delete pet.locked[what]; if (!Object.keys(pet.locked).length) delete pet.locked; P.learnFifth(pet); }
  return { code: 0 };
}
const commands = {
  /** 16 抽扫荡之锋的形态，19 能力提升；15、17、18 是买了一键以后发来的。 */
  42375(s, r) {
    const kind = r.u32(), n = r.u32(), p = s.player; if (kind < 15 || kind > 19) return s.unknown(42375, kind); if (s.battle) return s.error(42375, UNMET); if (kind !== 16 && kind !== 19) { const code = skip(p, kind, n); if (code) return s.error(42375, code); s.changed(); return s.reply(42375, OK); }
    if (kind === 16) { if (!open(p, 1)) return s.error(42375, UNMET); if (expired(p)) reroll(p); s.changed(); return s.reply(42375, OK); }
    const { code, mark } = upgrade(p, UPGRADES[n - 1]); if (code) return s.error(42375, code); s.changed(); s.reply(42375, OK); if (mark) s.reply(8004, L.award([[mark, 1]]));
  },
};
module.exports = { buy, skip, direct, Rule, FORMS, ABILITIES, UPGRADES, NO_ITEM, LIMIT, UNMET, TAKEN, NO_PET, GONE, EXCHANGE, clock, value, state, lent, challenge, ended, exchange, upgrade, commands };
