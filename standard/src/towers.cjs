'use strict';
/**
 * 经验训练场（116）、学习力战场（115）、勇者之塔（117）：一层是一场战斗，对手一队依次上场，全部击败才算通关；通关过的下一层才开放，在规定回合内通关的那一层以后可以扫荡。
 * 前两个每天各两次，勇者之塔每天五次，通关才算用掉一次，打输不算；次数用完可领当天的礼包。激励模组让产出翻倍，记忆作战模组用来扫荡。
 * 层数、对手、产出、回合数、礼包都取自客户端；对手的等级只在官方服务端，这里自定，见 data/towers.json。
 */
const path = require('node:path'), P = require('./pets.cjs'), L = require('./layouts.cjs'), Rewards = require('./rewards.cjs'), Daily = require('./daily.cjs'), { Writer } = require('./bytes.cjs'), { generated } = require('./config.cjs'), { today } = require('./materials.cjs'), Rule = require('../data/towers.json');
const towers = require(path.join(generated, 'towers.json'));
/** 客户端现成提示：“你的物品数量不够！”“已达到今天的最大次数！”“不符合条件！”“已经领取过奖励！”“你没有可出战的精灵” */
const NO_ITEM = 14284, LIMIT = 14005, UNMET = 14502, TAKEN = 10061, NO_PET = 11001, OK = Buffer.alloc(4);
const STUDY = 115, EXP = 116, BRAVE = 117, TIMES = { [STUDY]: 2, [EXP]: 2, [BRAVE]: 5 }, GOAL = { [STUDY]: Daily.KIND.STUDY, [EXP]: Daily.KIND.EXP, [BRAVE]: Daily.KIND.TOWER };
/** 激励模组；扫荡用的记忆作战模组，限时的先用；学习力点数，每天最多得这么多（面板上写着）。 */
const DOUBLE = 1400152, SWEEP = [2500005, 1400153], POINTS = 9, POINTS_MAX = 1020;
/** 面板读的位标记：翻倍开着没有，今天的礼包领过没有。 */
const DOUBLED = { 637: STUDY, 639: EXP, 636: BRAVE }, BOXED = { 1000572: STUDY, 1000571: EXP, 1000577: BRAVE };
/** 勇者之塔的计数：通关到第几层、能扫荡的层（按位）、今天几次；KILLS 每个数装四层，每层八位，是打败首领的次数。学习力战场：今天得了多少学习力。 */
const TOP = 108048, SWEEPABLE = 108049, USED = 18709, GAINED = 18713, KILLS = [108056, 108057, 108058, 108060, 108061, 108062, 108063, 108064];
const own = (p, kind) => (p.towers ??= {})[kind] ??= { top: 0, sweep: 0, kills: {} }, day = p => (p.towers ??= {}).day?.date === today() ? p.towers.day : p.towers.day = { date: today(), times: {}, box: {}, points: 0 }, used = (p, kind) => day(p).times[kind] || 0;
/** 面板读的计数；不归这里管的返回 undefined。 */
function value(p, id) {
  if (id === TOP) return own(p, BRAVE).top; if (id === SWEEPABLE) return own(p, BRAVE).sweep; if (id === USED) return used(p, BRAVE); if (id === GAINED) return day(p).points;
  const at = KILLS.indexOf(id); if (at < 0) return undefined; let bits = 0; for (let i = 0; i < 4; i++) bits |= (own(p, BRAVE).kills[at * 4 + i + 1] || 0) << i * 8; return bits;
}
const flag = (p, id) => DOUBLED[id] ? !!own(p, DOUBLED[id]).double : BOXED[id] ? !!day(p).box[BOXED[id]] : undefined;
function check(p, kind, floor) { if (!towers[kind]?.floors[floor - 1] || floor > own(p, kind).top + 1) return UNMET; return used(p, kind) >= TIMES[kind] ? LIMIT : 0; }
const levelOf = (kind, floor) => { const { from, step } = Rule[kind]; return Math.min(P.MAX_LEVEL, from + step * (floor - 1)); };
/** 这一层的对手，捕捉时间只用来让客户端分清是哪一只。 */
const foes = (kind, floor) => towers[kind].floors[floor - 1].foes.map((id, i) => P.create(id, levelOf(kind, floor), i + 1, { dv: Rule.dv, nature: 0 }));
function boss(kind, floor, team) { const level = levelOf(kind, floor); return { pet: team[0].id, level, hp: team[0].hp, team: team.slice(1).map(enemy => ({ enemy, hp: enemy.hp })), rules: {}, coins: 0, exp: team.reduce((n, x) => n + Math.floor((P.pets[x.id].exp || 50) * level / 7), 0), tower: { kind, floor } }; }
/** 通关一层：计次数、发产出。返回 { list, pet }，pet 是打败首领够次数送的精灵。 */
function clear(p, kind, floor, nextCatchTime) {
  const f = towers[kind].floors[floor - 1], o = own(p, kind), d = day(p); d.times[kind] = used(p, kind) + 1; o.top = Math.max(o.top, floor); Daily.record(p, GOAL[kind]);
  let times = 1; if (o.double) if (p.items[DOUBLE] > 0) { times = 2; p.items[DOUBLE]--; } if (!(p.items[DOUBLE] > 0)) o.double = false;
  const list = f.out.map(([id, n]) => { if (id !== POINTS) return [id, n * times]; const got = Math.min(n * times, POINTS_MAX - d.points); d.points += got; return [id, got]; }).filter(([, n]) => n > 0); Rewards.give(p, list); let pet;
  if (f.pet && (o.kills[floor] || 0) < f.need && (o.kills[floor] = (o.kills[floor] || 0) + 1) === f.need) { pet = P.create(f.pet, 1, nextCatchTime()); p.storage.push(pet); Daily.record(p, Daily.KIND.PET); }
  return { list, pet };
}
/** 打完一场。打到一半过了零点，次数算在新的一天。 */
function ended(p, { tower: { kind, floor } }, won, round, nextCatchTime) {
  if (!won) return { list: [] }; if (round <= towers[kind].floors[floor - 1].rounds) own(p, kind).sweep |= 1 << floor - 1; return clear(p, kind, floor, nextCatchTime);
}
/** 42396：开战，第几层。 */
function start(s, kind, floor) {
  const p = s.player, code = s.battle ? UNMET : check(p, kind, floor) || (p.bag.some(x => x.hp > 0) ? 0 : NO_PET); if (code) return s.error(42396, code);
  s.reply(42396, OK); const team = foes(kind, floor); s.beginBattle(team[0], 3, boss(kind, floor, team));
}
/** 42395：1 开关翻倍，2 扫荡第几层，3（勇者之塔是 4）领今天的礼包。 */
function act(s, kind, op, n) {
  const p = s.player, o = own(p, kind), fail = code => s.error(42395, code), done = (list, pet) => { s.changed(); s.reply(42395, OK); if (list?.length) s.reply(8004, L.award(list)); if (pet) s.reply(8004, L.award([], pet)); }; if (s.battle) return fail(UNMET);
  if (op === 1) { if (n && !(p.items[DOUBLE] > 0)) return fail(NO_ITEM); o.double = !!n; return done(); }
  if (op === 2) {
    const code = check(p, kind, n); if (code || !(o.sweep >> n - 1 & 1)) return fail(code || UNMET); const item = SWEEP.find(id => p.items[id] > 0); if (!item) return fail(NO_ITEM);
    p.items[item]--; const { list, pet } = clear(p, kind, n, () => s.store.nextCatchTime(p)); return done(list, pet);
  }
  if (op !== (kind === BRAVE ? 4 : 3)) return s.unknown(42395, `${kind}/${op}`); if (flag(p, +Object.keys(BOXED).find(id => BOXED[id] === kind))) return fail(TAKEN); if (used(p, kind) < TIMES[kind]) return fail(UNMET);
  day(p).box[kind] = 1; return done(Rewards.give(p, towers[kind].box));
}
const commands = {
  /** 两个训练场的进度：通关到第几层，能扫荡的层（按位），今天几次，各层 [打到第几只, 0]。一层是一场，所以总是从头开始。 */
  42397(s, r) { const kind = r.u32(); if (kind !== STUDY && kind !== EXP) return s.unknown(42397, kind); const o = own(s.player, kind); return new Writer().u32(o.top, o.sweep, used(s.player, kind)).list(towers[kind].floors, w => w.u32(0, 0)).done(); },
};
module.exports = { towers, STUDY, EXP, BRAVE, TIMES, DOUBLE, SWEEP, NO_ITEM, LIMIT, UNMET, TAKEN, has: kind => kind in TIMES, value, flag, foes, boss, ended, start, act, commands };
