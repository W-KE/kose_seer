'use strict';
/** 各数据包的字段顺序，按官方 RobotCoreDLL 的读取代码逐项对应；注释写的是客户端类名。 */
const { Writer } = require('./bytes.cjs'), P = require('./pets.cjs'), Tonics = require('./tonics.cjs'), { traits } = require('./traits.cjs'), Resist = require('./resist.cjs');
const { states } = require('./tasks.cjs'), Achieve = require('./achieve.cjs'), Puni = require('./puni.cjs');
const now = () => Math.floor(Date.now() / 1000);
/** 对战类型：用借来的精灵打，客户端按这个号从准备包里取精灵资料，而不是从背包里找。 */
const LENT = 14;
const markBuff = w => w.u8(0), siteBuff = w => w.u16(0).u8(0);
/** PetEffectInfo：物品、状态（1 特性，2 道具效果）、剩余次数、效果编号、8 个参数。参数的低字节在前。 */
function effect(w, icon, status, left, { eid, args }) { w.u32(icon).u8(status, left).u16(eid); for (let i = 0; i < 8; i++) { const v = args[i] || 0; w.u8(v & 255, v >> 8); } }
/** PetInfo(data, true, true, true)；对战包里借用的精灵是 (data, false, false, false)，少“第几代”和“通用孔开没开”两项。 */
function pet(w, p, brief) {
// 客户端各面板一律用“nextLvExp − exp”算升级所需，所以 exp 是本级内的经验，不是累计值；lvExp 没有面板使用，填本级起点
  const s = P.statsOf(p), base = P.expAt(p.level), next = p.level >= P.MAX_LEVEL ? 0 : P.expAt(p.level + 1) - base;
  w.u32(p.id).text('', 16).u32(...(brief === LENT ? [] : [0]), p.dv, p.nature, 0, p.level, Math.max(0, p.exp - base), base, next, p.hp, s[0], s[1], s[2], s[3], s[4], s[5], ...p.ev, 0);
  for (let i = 0; i < 5; i++) { const m = P.movesOf(p)[i]; w.u32(m?.id || 0, m?.pp || 0); }
  w.u32(p.catchTime, p.map || 0, 0, p.level, ...(p.mk?.ids || [0, 0, 0]), ...(brief === LENT ? [] : [p.commonHole || 0])).u16((p.trait ? 1 : 0) + (p.beads?.length || 0)); if (p.trait) effect(w, 0, 1, 0, traits[p.trait]); for (const b of p.beads || []) effect(w, Tonics.beads[b.item].icon, 2, b.left, Tonics.beads[b.item]); Resist.write(w, p);
  w.u32(0, 0, 0, 0, 0); for (const v of s) w.u32(v, v, v); return w.u32(p.hp, p.hp, p.hp);
}
/** 看过哪些引导动画（1013 记下的），每个一位。 */
const seen = p => { const b = Buffer.alloc(200); for (const i of p.seen || []) b[i >> 3] |= 1 << (i & 7); return b; };
/** UserInfo.setForLoginInfo，末尾附会话种子 */
function login(player, seed) {
  const w = new Writer(), t = now(), all = [...player.bag, ...player.reserve, ...player.storage];
  w.u32(player.id, player.regTime).text(player.nick, 16).zero(9 * 4).u32(player.coins, 0).u8(0, 0).u32(0, player.color, 0, 100000).u8(0);
  w.zero(12 * 4).u32(player.map, player.x, player.y, 0, t, 360000, player.lastLogin || t).u8(0, 0, 0, 0);
  w.u32(1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0).zero(80 + 300 + 7 + 23).raw(seen(player));
  w.u32(0, 0, 0, 0, Puni.level(player), Math.max(0, ...all.map(p => p.level)), all.length, Achieve.points(player), player.title || 0, Achieve.rankMask(player)).zero(6 * 4).zero(14 * 4).u8(0).zero(12 * 4).u32(0);
  w.u32(2, 0, 0).zero(7 * 4).u32(0, 0, 0, 0).text('', 16).u32(0).zero(8 * 4).zero(3 * 4 + 20);
  const tasks = Buffer.alloc(1000); for (const [id, state] of Object.entries(states(player))) { const i = id - 1; tasks[i >> 2] |= state << (i & 3) * 2; } w.raw(tasks);
  w.list(player.bag, pet).list(player.reserve, pet).list(player.clothes, (o, c) => o.u32(c, 1)).zero(11 * 4).zero(9 * 4);
  return w.u32(seed).done();
}
/** UserInfo.setForPeoleInfo */
function person(w, player, map, x, y) {
  w.u32(now(), player.id).text(player.nick, 16).u32(player.title || 0, player.color, 0, 0, 0, 0, 0).u8(0).u32(1, 0, x, y).zero(18 * 4 + 6 * 4);
  w.u32(2, 0, 0, 0).u16(0).u32(0, 0).u32(0).text('', 16).u8(0, 0).u32(0, 0, 0).u16(0, 0, 0, 0).text('', 4);
  return w.list(player.clothes, (o, c) => o.u32(c, 1)).u32(0).u8(0).zero(6 * 4 + 7 * 4);
}
/** UserInfo.setForSimpleInfo */
const simple = p => new Writer().u32(p.id).text(p.nick, 16).u32(p.color, 0, 0).u8(0).u32(1, 0, p.map).zero(7 * 4).list(p.clothes, (w, c) => w.u32(c, 1)).u32(0).u8(0).u32(p.lastLogin || 0, 0).u8(0, 0).zero(9 * 4).done();
/** UserInfo.setForMoreInfo；后面全是对战战绩，单人服没有，留 0 */
const more = p => { const all = [...p.bag, ...p.reserve, ...p.storage]; return new Writer().u32(p.id).text(p.nick, 16).u32(p.regTime).u8(0).u32(all.length, Math.max(0, ...all.map(x => x.level)), 0, Achieve.points(p), 0, Achieve.rankMask(p), p.title || 0).zero(1024).done(); };
/** NoteReadyToFightInfo：两个 FighterUserInfo，各带精灵的技能，供客户端预载动画 */
function ready(battle, player, mode) {
  const w = new Writer().u32(mode, 0);
  for (const s of [battle.me, battle.foe]) {
    w.u32(s.userId).text(s.userId ? player.nick : P.pets[s.pet.id].name, 16).u32(0, 0);
    if (mode === LENT) w.list(s.pets, (o, p) => pet(o, p, LENT)); else w.list(s.pets, (o, p) => { o.u32(p.catchTime, p.id, p.hp).list(P.movesOf(p), (q, m) => q.u32(m.id)).u16(0).u32(0); });
    w.list(s.userId ? player.clothes : [], (o, c) => o.u32(c, 1)).u32(0);
  }
  return w.done();
}
/** 场下精灵：捕捉时间、血量、上限、锁定、处决次数与回合、印记。换精灵面板靠它取印记，不能省 */
const bench = (w, s) => w.list(s.pets.filter(p => p !== s.pet), (o, p) => markBuff(o.u32(p.catchTime, p.hp, P.statsOf(p)[0], 0, 0, 0)));
/** FightPetInfo */
function fighter(w, s) {
  const p = s.pet; w.u32(s.userId, p.id).text('', 16).u32(p.catchTime, p.hp, s.stats[0], p.level, s.userId ? 0 : 1); Resist.write(w, p);
  bench(w.u32(0), s).zero(3 * 4).zero(2 * 4).u32(0).zero(3 * 4); siteBuff(w); siteBuff(w); markBuff(w);
  return w.u32(0).zero(5 * 4).u32(0).zero(5 * 4);
}
const start = battle => { const w = new Writer().u32(0, 1); fighter(w, battle.me); fighter(w, battle.foe); return w.done(); };
/** AttackValue。lostHP 是对手受到的伤害；其后的 realHurtHp 是出招方自己这回合的损失（反伤、中毒等）。status 每字节是一种异常的剩余回合，下标见 effects.cjs。 */
function attack(w, a, foe) {
  // 能力变化图标：类型 1，编号从 1 开始，参数以 6 为不变
  const p = a.side.pet, stages = a.side.stages.map((v, i) => [i, v]).filter(([, v]) => v);
  w.u32(a.side.userId, a.move, 0, 0, a.rate > 1 ? 3 : a.rate < 1 ? 2 : 0, a.hit ? a.times : 0, a.damage, a.loss, a.gain, a.remain, a.side.stats[0], 0, 0);
  w.list(P.movesOf(p), (o, m) => o.u32(m.id, m.pp)).u32(a.crit ? 1 : 0).u8(a.side.status.length, ...a.side.status).u32(0);
  w.list(stages, (o, [i, v]) => o.u32(1, i + 1, v + 6)).u32(0, 0, 0).u32(0); bench(w, a.side);
  w.u32(0, a.side.stats[0], foe.stats[0], 0).u32(0); siteBuff(w); siteBuff(w); markBuff(w);
  return w.u32(0).zero(5 * 4).u32(0).zero(4 * 4).u32(Math.round(a.rate * 100), 0).zero(5 * 4);
}
const useSkill = acts => { const w = new Writer(); attack(w, acts[0], acts[1].side); attack(w, acts[1], acts[0].side); return w.done(); };
/** UsePetItemInfo；回合数必须等于已结算的回合数，否则客户端会推迟到下回合才显示。 */
const usedItem = (battle, item, healed) => new Writer().u32(battle.me.userId, item, battle.me.pet.hp, healed, battle.round).done();
/** FightOverInfo */
const fightOver = (battle, winner, reason) => new Writer().u8(0).u32(reason, winner, 0).zero(6 * 4).u32(0, 0, battle.me.stats[0], 0, battle.round).done();
/** ChangePetInfo */
function change(s) {
  const p = s.pet, w = new Writer().u32(s.userId, p.id, p.catchTime).text('', 16).u32(p.level, p.hp, s.stats[0]).list(P.movesOf(p), (o, m) => o.u32(m.id, m.pp));
  Resist.write(w, p); bench(w.u32(0), s).zero(3 * 4).u32(0).zero(6 * 4); siteBuff(w); siteBuff(w); markBuff(w);
  return w.u32(0).zero(5 * 4).u32(0, 0).zero(5 * 4).done();
}
/** PetTakeOutInfo：放进背包时附精灵资料 */
const placed = (player, p, position) => { const w = new Writer().u32(0, player.bag[0].catchTime, position ? 1 : 0); return (position ? pet(w, p) : w).done(); };
/** 数量 + SingleItemInfo[] */
/** 物品列表。第三个数是剩余耐久（秒），服装为 0 时客户端会说“需要修理”穿不上；这里不做磨损，恒给一年。 */
/** 服装有两段编号；耐久为 0 时客户端说“部分装备需要修理”，穿不上。 */
const worn = id => id > 100000 && id < 200000 || id > 1300000 && id < 1400000;
const items = list => new Writer().list(list, (w, [id, n]) => w.u32(id, n, worn(id) ? 365 * 86400 : 0, 0, 0)).done();
/** BossMonsterInfo：获得物品或精灵的提示。带精灵时客户端会接着请求把它从仓库移进背包。 */
const award = (list, pet, id = 0) => new Writer().u32(id, pet?.id || 0, pet?.catchTime || 0).list(list, (w, [id, n]) => w.u32(id, n)).done();
/** 孵化仓：哪些位置有东西（按位），0，再逐个写 EggVo */
const hatchery = eggs => { const w = new Writer().u32(eggs.reduce((m, e) => m | 1 << e.pos - 1, 0), 0); for (const e of eggs) w.u32(e.item, 1, e.left, 0, 0); return w.done(); };
/** PetUpdatePropInfo */
const updateProp = pets => new Writer().u32(0, 0).list(pets, (w, p) => { const s = P.statsOf(p), base = P.expAt(p.level); w.u32(p.catchTime, p.id, p.level, p.exp - base, 0, base, p.level >= P.MAX_LEVEL ? 0 : P.expAt(p.level + 1) - base, ...s, ...p.ev); }).done();
/** UsePetItemOutOfFightInfo：能力顺序是攻、特攻、防、特防、速 */
const cared = p => { const s = P.statsOf(p); return new Writer().u32(p.catchTime, p.id).text('', 16).u32(p.nature, p.dv, p.level, p.hp, s[0], p.exp - P.expAt(p.level), ...p.ev, s[1], s[3], s[2], s[4], s[5]).list(P.movesOf(p), (o, m) => o.u32(m.id, m.pp)).done(); };
/** PetUpdateSkillInfo */
const updateSkill = list => new Writer().list(list, (w, { pet: p, learned }) => { const on = learned.filter(l => l.active), off = learned.filter(l => !l.active); w.u32(p.catchTime, on.length, off.length, ...[...on, ...off].map(l => l.id)); }).done();
/** AllSvrListInfo / ServerInfo */
const servers = (host, port) => new Writer().u32(1, 0, 0, 2).list([{ id: 1 }], (w, s) => w.u32(s.id, 1).text(host, 16).u16(port).u32(0)).zero(64).done();
/** NoviceFinishInfo：完成任务得到的精灵和道具。 */
const taskDone = (id, list, pet) => new Writer().u32(id, pet?.id || 0, pet?.catchTime || 0).list(list, (w, [item, n]) => w.u32(item, n)).done();
/** 钻石任务面板：活跃度，已领奖励，0，各目标 */
const goals = v => new Writer().u32(v.points, v.gifts, 0).list(v.goals, (w, g) => w.u32(...g)).done();
module.exports = { LENT, taskDone, goals, pet, login, person, simple, more, ready, start, useSkill, usedItem, fightOver, change, cared, updateProp, updateSkill, placed, items, award, hatchery, servers };
