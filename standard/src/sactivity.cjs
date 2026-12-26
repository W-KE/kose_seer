'use strict';
/**
 * S 级活动模板：2019 到 2022 年的一批活动，各有几个关卡（按 MouldId 复用的小游戏），依次通关后领精灵，再用道具开刻印、第五技能、特性。
 * 配置在 generated/sactivity.json。每种关卡一个文件 src/sactivity/m<MouldId>.cjs，导出：
 *   cmd 面板发的命令号；
 *   forever(c) 依次对应这一关 forever 编号的值；daily(c) 同样对应 daily 编号，不写时是今天用掉的次数；
 *   info(c) 可选，{ 玩家资料编号: 值 }（41206 来读）；
 *   op(c, op, arg) 一次操作，返回 { code } 出错提示、{ reply } 回包内容、{ fight } 开打，或什么都不返回（回 4 个 0）；
 *   ended(c, won, battle, tag) 打完一场，返回得到的 [[道具, 数量]]。
 * c 是这一关的上下文：p 玩家，id 活动，d 配置，t 这一关的配置，args 规则参数，s 存档里这一关的状态，used() 今天用掉几次，use() 记一次，pass() 通关，random。
 * fight：{ pet 对手, tier 强度档, hp? 和 status? 改掉这一档的体力、属性技能个数, lent? 借给玩家的精灵, team? 出战的自己精灵, soften? 对手伤害打几折, limit? 回合上限, rules?, hooks?, tag? 打完原样带回, started? 确实开打时调用（扣次数） }。
 * 有的活动另有通行证小关卡（配置的 tickets，接口同关卡，见 sactivity/tickets.cjs），不分先后、不算通关进度。
 * 日期按北京时间，与客户端一致。
 */
const path = require('node:path'), fs = require('node:fs'), P = require('./pets.cjs'), L = require('./layouts.cjs'), Marks = require('./marks.cjs'), Daily = require('./daily.cjs'), Super = require('./super-evolution.cjs'), Bosses = require('./bosses.cjs'), { generated } = require('./config.cjs'), Codes = require('./sactivity-codes.cjs'), Rule = require('../data/sactivity.json');
const { NO_ITEM, LIMIT, UNMET, TAKEN, NO_PET } = Codes;
const { designs, probs } = require(path.join(generated, 'sactivity.json'));
/** 主面板和能力提升面板都用 45759：10 领精灵；1～3 依次开刻印、第五技能、特性；4～6 打三档能力提升对手。7、9 是付钱的，不做。 */
const MAIN = 45759, RECEIVE = 10, EXCHANGE = { 1: 'mark', 2: 'fifth', 3: 'trait' }, FIGHT = 4, OK = Buffer.alloc(4), DAY = 86400, UP = 'up';
const moulds = {};
for (const f of fs.readdirSync(path.join(__dirname, 'sactivity'))) { const m = f.match(/^m(\d+)\.cjs$/); if (m) moulds[m[1]] = require(`./sactivity/${f}`); }
const Tickets = require('./sactivity/tickets.cjs'), TICKET = 'ticket';
for (const d of Object.values(designs)) if (d.tickets) d.tickets.id = TICKET;
/** 一关归哪个模块管；活动的全部关卡连通行证小关卡。 */
const mouldOf = t => t.id === TICKET ? Tickets : moulds[t.mould], stagesOf = d => d.tickets ? [...d.tasks, d.tickets] : d.tasks;
/** 每一关的种类都做好了的活动。别的活动读不到任何东西，发命令也不理。 */
const playable = Object.fromEntries(Object.entries(designs).filter(([, d]) => d.tasks.length && d.tasks.every(t => moulds[t.mould])));
const clock = { now: () => Math.floor(Date.now() / 1000) }, today = () => Math.floor((clock.now() + 8 * 3600) / DAY);
const own = (p, id) => (p.sact ??= {})[id] ??= { done: 0, gain: 0, tasks: {} };
const day = s => s.day?.n === today() ? s.day : s.day = { n: today(), used: {} };
const peek = (p, id) => p.sact?.[id] || { done: 0, gain: 0, tasks: {} }, usedToday = (s, key) => s.day?.n === today() && s.day.used[key] || 0;
/** 这一关的上下文。write 为假时只读，不往存档里写东西。 */
function context(p, id, t, write, random = Math.random) {
  const d = designs[id], s = write ? own(p, id) : peek(p, id), state = write ? s.tasks[t.id] ??= {} : s.tasks[t.id] || {};
  return { p, id: +id, d, t, args: t.args, s: state, random, used: () => usedToday(s, t.id), use: (n = 1) => { const u = day(s).used; u[t.id] = (u[t.id] || 0) + n; }, pass: () => { s.done = Math.max(s.done, t.id); } };
}
/** 计数编号 → 怎么读。几个活动偶尔共用一个编号，后面的盖掉前面的。 */
const counters = new Map(), infos = [];
for (const [id, d] of Object.entries(playable)) {
  counters.set(d.value, p => peek(p, id).done);
  if (d.power.gain) counters.set(d.power.gain, p => peek(p, id).gain);
  if (d.power.times) counters.set(d.power.times, p => usedToday(peek(p, id), UP));
  for (const t of stagesOf(d)) {
    const m = mouldOf(t);
    t.forever.forEach((n, i) => counters.set(n, p => m.forever(context(p, id, t, false))[i] || 0));
    t.daily.forEach((n, i) => counters.set(n, p => { const c = context(p, id, t, false); return (m.daily ? m.daily(c)[i] : i ? 0 : c.used()) || 0; }));
    if (m.info) infos.push(p => m.info(context(p, id, t, false)));
  }
}
/** 面板读的计数；不归这里管的返回 undefined。 */
const value = (p, n) => counters.get(n)?.(p);
/** 几个种类共用的玩家资料编号：各读各的，以玩家最近操作的那一关为准。 */
const recent = new WeakMap(), SHARED = 1025;
/** 玩家资料里的几个数；不归这里管的返回 undefined。 */
function info(p, n) { const [id, t] = recent.get(p) || [], mine = t && mouldOf(t).info; if (mine) { const v = mine(context(p, id, t, false))[n]; if (v !== undefined) return v; if (n === SHARED) return 0; } for (const f of infos) { const v = f(p)[n]; if (v !== undefined) return v; } return undefined; }
/** 对手的四个技能：最晚学会的 n 个属性技能，其余是最晚学会的攻击技能。 */
function movesOf(pet, n) { const all = P.pets[pet].moves.map(m => m[0]).filter(id => P.moves[id]), status = all.filter(id => P.moves[id].category === 4), hits = all.filter(id => P.moves[id].category !== 4); return [...n ? status.slice(-n) : [], ...hits.slice(n - 4)]; }
/** tier 是 data/sactivity.json 里的强度档。 */
function boss(id, tid, f) {
  const v = { ...Rule.foes[f.tier], ...f.hp && { hp: f.hp }, ...f.status !== undefined && { status: f.status } }, hooks = { ...f.hooks, boost: v.hit * (f.soften ?? 1) };
  return { pet: f.pet, level: 100, hp: v.hp, moves: movesOf(f.pet, v.status), rules: { noEqualize: true, noPercent: true, ...f.rules }, hooks, limit: f.limit || 0, coins: 0, exp: f.lent ? 0 : Math.floor((P.pets[f.pet].exp || 50) * 100 / 7), sact: { id: +id, task: tid, tag: f.tag, lent: !!f.lent } };
}
/** 借给玩家的精灵：满级、体力全满，技能是最晚学会的四个。 */
const lend = ids => ids.map((pet, i) => { const x = P.create(pet, 100, i + 1, { dv: 31, nature: 0 }); P.learnFifth(x); return x; });
/** 开打。能打返回 true。 */
function start(s, cmd, id, tid, f) {
  const p = s.player, bag = f.lent ? lend(f.lent) : f.team || p.bag; if (!bag.some(x => x.hp > 0)) { s.error(cmd, NO_PET); return false; }
  f.started?.(); s.changed(); s.reply(cmd, OK); const b = boss(id, tid, f); s.beginBattle(Bosses.create(b), f.lent ? L.LENT : 3, b, bag, !f.lent); return true;
}
/** 打完一场，返回得到的 [[道具, 数量]]。 */
function ended(p, { sact: { id, task, tag } }, won, battle, random = Math.random) {
  if (task === UP) return won ? drop(p, designs[id].power, tag, random) : [];
  const t = stagesOf(designs[id]).find(x => x.id === task), got = mouldOf(t).ended(context(p, id, t, true, random), won, battle, tag) || [];
  for (const [item, n] of got) p.items[item] = (p.items[item] || 0) + n; return got;
}
/** 能力提升的掉落：第 i 个对手给 count[2i] 到 count[2i+1] 个，概率从少到多排在 odds 里。 */
function drop(p, w, i, random) {
  const table = probs[w.prob], [low, high] = table.count.slice(i * 2, i * 2 + 2), before = [0, 2, 5][i]; let roll = random() * 100, n = low;
  while (n < high && (roll -= table.odds[before + n - low] || 0) >= 0) n++; p.items[w.item] = (p.items[w.item] || 0) + n; return [[w.item, n]];
}
/** 通关领精灵。有前置形态的活动由首发进化而来，别的直接给一只；特性、第五技能先锁着，在能力提升面板开。没有能力提升的活动没法解锁，直接给开好的。 */
function receive(s, id) {
  const p = s.player, d = designs[id], w = d.power, now = own(p, id); if (now.done < d.tasks.length) return { code: UNMET }; if (now.gain & 1) return { code: TAKEN };
  let pet = p.bag[0]; if (d.origin) { if (pet?.id !== d.origin) return { code: UNMET }; Super.transform(p, pet, w.pet); } else { pet = P.create(w.pet, 1, s.store.nextCatchTime(p)); p.storage.push(pet); Daily.record(p, Daily.KIND.PET); }
  pet.locked = { ...w.item && w.se && { trait: 1 }, ...w.item && P.pets[w.pet].fifth && { fifth: 1 } }; if (!Object.keys(pet.locked).length) delete pet.locked; P.learnFifth(pet); now.gain |= 1; return { pet, fresh: !d.origin };
}
function exchange(p, id, op) {
  const w = designs[id].power, now = own(p, id), what = EXCHANGE[op], bit = 1 << op, pet = p.bag[0], price = w.count[op - 1]; if (!w.item || !(now.gain & 1) || pet?.id !== w.pet) return UNMET; if (now.gain & bit) return TAKEN;
  const needed = what === 'mark' ? !!w.mark : !!pet.locked?.[what]; // 刻印、特性、第五技能有的活动没有，直接记成开过
  if (needed) { if ((p.items[w.item] || 0) < price) return NO_ITEM; p.items[w.item] -= price; if (what === 'mark') Marks.add(p, w.mark); else { delete pet.locked[what]; if (!Object.keys(pet.locked).length) delete pet.locked; P.learnFifth(pet); } }
  now.gain |= bit; return 0;
}
function main(s, id, op) {
  const p = s.player, d = designs[id];
  if (op === RECEIVE) { const { code, pet, fresh } = receive(s, id); if (code) return s.error(MAIN, code); s.changed(); s.reply(MAIN, OK); return fresh ? s.reply(8004, L.award([], pet)) : s.reply(2508, L.updateProp([pet])); }
  if (EXCHANGE[op]) { const code = exchange(p, id, op); if (code) return s.error(MAIN, code); s.changed(); return s.reply(MAIN, OK); }
  const i = op - FIGHT, now = own(p, id); if (!(i >= 0 && i < 3)) return s.unknown(MAIN, `${id}/${op}`); if (!d.power.item || !(now.gain & 1)) return s.error(MAIN, UNMET); if (usedToday(now, UP) >= d.power.normal) return s.error(MAIN, LIMIT);
  if (start(s, MAIN, id, UP, { pet: d.power.pet, tier: Rule.power[i], tag: i })) { const u = day(now).used; u[UP] = (u[UP] || 0) + 1; }
}
/** 关卡命令：活动、第几关、操作、参数。 */
function task(cmd, s, r) {
  const id = r.u32(), tid = r.u32(), op = r.u32(), arg = r.u32(), p = s.player, d = playable[id], extra = cmd === Tickets.cmd, t = extra ? tid === 1 && d?.tickets : d?.tasks.find(x => x.id === tid);
  if (!t || mouldOf(t).cmd !== cmd) return s.unknown(cmd, `${id}/${tid}/${op}`); if (s.battle || !extra && tid > peek(p, id).done + 1) return s.error(cmd, UNMET);
  recent.set(p, [id, t]); const c = context(p, id, t, true), out = mouldOf(t).op(c, op, arg) || {}; if (out.code) return s.error(cmd, out.code);
  if (out.fight) return void start(s, cmd, id, t.id, out.fight); s.changed(); s.reply(cmd, out.reply || OK);
}
const commands = { [MAIN](s, r) { const id = r.u32(), op = r.u32(); if (!playable[id]) return s.unknown(MAIN, `${id}/${op}`); if (s.battle) return s.error(MAIN, UNMET); main(s, id, op); } };
for (const m of [...Object.values(moulds), Tickets]) commands[m.cmd] ??= (s, r) => { task(m.cmd, s, r); };
module.exports = { designs, playable, moulds, Rule, probs, ...Codes, UP, clock, value, info, movesOf, context, ended, commands };
