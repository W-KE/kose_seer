'use strict';
/**
 * 精灵王的试炼：18 位精灵王各三档，每天共 6 次。赢了得对应的王者晶石，已经有这位精灵王时另得王者精魄；晶石换精灵王，精魄换精灵王系列刻印。
 * 面板读的计数：108105、108106 是各档赢过没有（前九位、后九位精灵王，每位三位二进制），18745 今天用掉几次，20134 这一周打了几次。
 * 位标记：2000037 本周宝箱领过没有，2000038 本期特惠刻印换过没有。
 * 日期一律按北京时间，与客户端显示的“周几提升”一致。
 */
const path = require('node:path'), P = require('./pets.cjs'), L = require('./layouts.cjs'), Marks = require('./marks.cjs'), Daily = require('./daily.cjs'), { Writer } = require('./bytes.cjs'), { generated } = require('./config.cjs'), Rule = require('../data/trial.json');
const { kings, swaps } = require(path.join(generated, 'trial.json'));
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001;
const FIGHT = 106, SWAP = 109, BOX = 3, DAILY = 6, WEEKLY = 30, UP = 15, SATURDAY = 6, HALF = 9, SPIRIT = 1721761, OFF = 0.625, DAY = 86400, OK = Buffer.alloc(4);
const WON = [108105, 108106], TIMES = 18745, WEEK_TIMES = 20134, BOXED = 2000037, SOLD = 2000038, marks = Object.keys(swaps).filter(id => !swaps[id].pet).map(Number);
const clock = { now: () => Math.floor(Date.now() / 1000) }, days = () => Math.floor((clock.now() + 8 * 3600) / DAY);
/** 1970-01-01 是周四：weekday 0 是周日；week 从周一起算；term 是特惠的期数，客户端从周五零点起算。 */
const weekday = () => (days() + 4) % 7, week = () => Math.floor((days() + 3) / 7), term = () => Math.floor((clock.now() - 57600) / (7 * DAY));
const own = p => p.trial ??= { won: {} }, day = p => own(p).day?.n === days() ? own(p).day : own(p).day = { n: days(), times: 0 }, weekly = p => own(p).week?.n === week() ? own(p).week : own(p).week = { n: week(), times: 0 };
const wins = (p, king) => own(p).won[king] || 0, raised = king => [SATURDAY, kings[king].day].includes(weekday()), offer = () => marks[term() % marks.length], onSale = (p, id) => id === offer() && own(p).sold !== term();
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  if (id === TIMES) return day(p).times; if (id === WEEK_TIMES) return weekly(p).times; const half = WON.indexOf(id); if (half < 0) return undefined;
  let bits = 0; for (let i = 0; i < HALF; i++) bits |= wins(p, half * HALF + i + 1) << i * 3; return bits;
}
const flag = (p, id) => id === BOXED ? !!weekly(p).box : id === SOLD ? own(p).sold === term() : undefined;
function check(p, king, lv) {
  if (!kings[king]?.levels[lv - 1] || lv > 1 && !(wins(p, king) >> lv - 2 & 1)) return UNMET; if (day(p).times >= DAILY) return LIMIT; return p.bag.some(x => x.hp > 0) ? 0 : NO_PET;
}
/** 对手的四个技能：最晚学会的 n 个属性技能，其余是最晚学会的攻击技能。属性技能多是强化和回血，越多越难缠。 */
function movesOf(pet, n) { const all = P.pets[pet].moves.map(m => m[0]).filter(id => P.moves[id]), status = all.filter(id => P.moves[id].category === 4), hits = all.filter(id => P.moves[id].category !== 4); return [...n ? status.slice(-n) : [], ...hits.slice(n - 4)]; }
function boss(king, lv) {
  const { pet } = kings[king], v = Rule.foes[lv - 1];
  return { pet, level: 100, hp: v.hp, moves: movesOf(pet, v.status), rules: { noEqualize: true, noPercent: true }, hooks: { boost: v.hit }, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * 100 / 7), trial: { king, lv } };
}
const give = (p, item, n) => { p.items[item] = (p.items[item] || 0) + n; return [item, n]; }, draw = (list, roll) => list.find(e => (roll -= e[2]) < 0) || list[0];
/** 打完一场，返回得到的 [[道具, 数量]]。 */
function ended(p, { trial: { king, lv } }, won, has, random = Math.random) {
  if (!won) return []; own(p).won[king] = wins(p, king) | 1 << lv - 1; const { base: [item, n], extra } = kings[king].levels[lv - 1], got = [give(p, item, n + (raised(king) ? UP : 0))];
  if (has) { const [id, count] = draw(extra, random() * 100); got.push(give(p, id, count)); } return got;
}
/** 换一次。返回 { code, pet, mark }。 */
function swap(p, id, nextCatchTime) {
  const s = swaps[id]; if (!s) return { code: UNMET }; const sale = !s.pet && onSale(p, id), price = sale ? s.price * OFF : s.price; if ((p.items[s.item] || 0) < price) return { code: NO_ITEM };
  p.items[s.item] -= price; if (sale) own(p).sold = term(); let pet; if (s.pet) { pet = P.create(s.pet, 1, nextCatchTime()); P.learnFifth(pet); p.storage.push(pet); } Marks.add(p, s.mark); return { code: 0, pet, mark: s.mark };
}
function box(p) { const w = weekly(p); if (w.box) return { code: TAKEN }; if (w.times < WEEKLY) return { code: UNMET }; w.box = 1; return { code: 0, list: [give(p, SPIRIT, Rule.box)] }; }
const commands = {
  /** 开战：106，第几位精灵王，第几档。 */
  42396(s, r) {
    const kind = r.u32(); if (kind !== FIGHT) return s.unknown(42396, kind); const king = r.u32(), lv = r.u32(), p = s.player, code = s.battle ? UNMET : check(p, king, lv); if (code) return s.error(42396, code);
    day(p).times++; weekly(p).times++; s.changed(); s.reply(42396, OK); const b = boss(king, lv); s.beginBattle(require('./bosses.cjs').create(b), 3, b);
  },
  /** 106、3 领本周宝箱；109、兑换编号 换精灵王或刻印。 */
  42395(s, r) {
    const kind = r.u32(), id = r.u32(), p = s.player; if (kind !== SWAP && !(kind === FIGHT && id === BOX)) return s.unknown(42395, `${kind}/${id}`); if (s.battle) return s.error(42395, UNMET);
    const { code, pet, mark, list = [] } = kind === SWAP ? swap(p, id, () => s.store.nextCatchTime(p)) : box(p); if (code) return s.error(42395, code); if (pet) Daily.record(p, Daily.KIND.PET); s.changed(); s.reply(42395, OK); s.reply(8004, L.award(mark ? [[mark, 1]] : list, pet));
  },
};
module.exports = { kings, swaps, Rule, NO_ITEM, LIMIT, UNMET, TAKEN, DAILY, WEEKLY, SPIRIT, clock, movesOf, value, flag, offer, check, boss, ended, commands };
