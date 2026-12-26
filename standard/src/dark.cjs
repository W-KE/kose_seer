'use strict';
/**
 * 暗黑武斗场（地图 110）：广场上的卡特斯，加十一扇门里的二十七只，首次战胜得精元；第十二扇门是九层的暗黑迷宫，打过前十一扇门才能进，走通得诺伊尔的精元。
 * 门是客户端里的局部场景，服务端看到的地图一直是 110。选门面板发 2424（门的编号，回对手精灵），点对手发 2425，出门发 2426。对手和数值在 data/dark.json。
 * 次数：客户端对非超能 NoNo 的玩家限每天 20 次，用掉几次用 2707 查计数 10426。
 */
const P = require('./pets.cjs'), { today } = require('./materials.cjs'), Rule = require('../data/dark.json'), { Writer, Reader } = require('./bytes.cjs'), MainPets = require('./main-pets.cjs');
const MAP = 110, DOORS = 11, CLEARED = 678, FLOORS = 679;
/** 客户端现成提示：“已达到今天的最大次数！”“不符合条件！”“你没有可出战的精灵” */
const LIMIT = 14005, UNMET = 14502, NO_PET = 11001;
const doors = new Map(Rule.doors.map(d => [d.door, d])), all = [Rule.plaza, ...Rule.doors, Rule.maze];
const own = p => p.dark ??= { won: {} }, used = p => own(p).day?.date === today() ? own(p).day.times : 0;
const revived = p => own(p).revive?.date === today() ? own(p).revive.times : 0;
/** 面板读的计数；不归这里管的返回 undefined。678 是打通了哪几扇门，679 是迷宫过了哪几层。 */
const value = (p, id) => id === Rule.counter ? used(p) : id === Rule.maze.counter ? revived(p) : id === CLEARED ? cleared(p) : id === FLOORS ? (1 << (own(p).floor || 0)) - 1 : undefined;
/** 交给对战的 BOSS；map 让打赢后照普通 BOSS 给刻印材料。 */
const boss = d => ({ pet: d.pet, level: d.level, hp: d.hp, moves: d.moves, rules: d.rules, coins: d.coins, exp: d.exp, map: MAP, dark: d.essence });
/** 广场上的卡特斯走普通的挑战命令（场景 BOSS 0 号）。 */
const plaza = (map, region) => map === MAP && region === 0 ? boss(Rule.plaza) : null;
/** 第 n 扇门里的对手全打赢过，第 n 位置 1；客户端要前十一位全是 1 才放进迷宫。 */
const cleared = p => { let bits = 0; for (let n = 1; n <= DOORS; n++) if (Rule.doors.filter(d => Math.floor(d.door / 6) + 1 === n).every(d => own(p).won[d.essence])) bits |= 1 << n - 1; return bits >>> 0; };
/** 迷宫第 floor 层的对手。 */
function guard(floor) {
  const m = Rule.maze, rules = floor === m.natures.length ? m.last : {};
  return { pet: m.pet, level: m.level, hp: m.hp, moves: m.moves, rules, nature: m.natures[floor - 1], coins: m.coins, exp: m.exp, map: MAP, maze: floor };
}
/**
 * 打赢后返回要弹提示的 [[道具, 数量]]。迷宫第九层的精元客户端自己会提示，这里只放进背包；照第十二门面板写的，只给一次。
 * s 是会话：迷宫走到哪一层只在这次进来有效。
 */
function ended(s, b, won) {
  const p = s.player;
  if (b.maze) {
    if (!s.maze) return []; if (!won) { s.maze.lost = true; return []; } s.maze.done = true; own(p).floor = Math.max(own(p).floor || 0, b.maze);
    const { essence, natures } = Rule.maze; if (b.maze === natures.length && !own(p).won[essence]) { own(p).won[essence] = 1; p.items[essence] = (p.items[essence] || 0) + 1; } return [];
  }
  if (!won || own(p).won[b.dark]) return []; own(p).won[b.dark] = 1; p.items[b.dark] = (p.items[b.dark] || 0) + 1; return [[b.dark, 1]];
}
const commands = {
  /** 查某个次数：回已经用掉几次和计数编号。 */
  2707(s, r) { const id = r.u32(), n = value(s.player, id); return n === undefined ? s.unknown(2707, id) : new Writer().u32(n, id).done(); },
  2424(s, r) { const d = doors.get(r.u32()); if (!d || s.battle || s.player.map !== MAP) return s.error(2424, UNMET); s.door = d; return new Writer().u32(d.pet).done(); },
  /** 次数在开打时扣，输了、逃跑也算。 */
  2425(s) {
    const p = s.player, d = s.door; if (!d || s.battle || p.map !== MAP) return s.error(2425, UNMET); if (used(p) >= Rule.limit) return s.error(2425, LIMIT); if (!p.bag.some(x => x.hp > 0)) return s.error(2425, NO_PET);
    own(p).day = { date: today(), times: used(p) + 1 }; s.changed(); s.reply(2425, Buffer.alloc(0)); const b = boss(d); s.beginBattle(require('./bosses.cjs').create(b), 3, b);
  },
  2426(s) { s.door = null; return Buffer.alloc(0); },
  41080(s, r) { const id = r.u32(); return new Writer().u32(value(s.player, id) ?? MainPets.commands[41080](s, new Reader(new Writer().u32(id).done())).readUInt32BE(0)).done(); },
  /* —— 第十二扇门：暗黑迷宫。进、开打、过门、免费复活、离开 —— */
  41133(s) { if (s.battle || s.player.map !== MAP || cleared(s.player) !== (1 << DOORS) - 1) return s.error(41133, UNMET); s.maze = { floor: 1 }; return Buffer.alloc(0); },
  41139(s) {
    const p = s.player, m = s.maze; if (!m || m.done || m.lost || s.battle) return s.error(41139, UNMET); if (!p.bag.some(x => x.hp > 0)) return s.error(41139, NO_PET);
    s.reply(41139, Buffer.alloc(0)); const b = guard(m.floor); s.beginBattle(require('./bosses.cjs').create(b), 3, b);
  },
  /** 选门：1 左 2 中 3 右，回到了第几层。走错回第一层（官方只说“进入其他层数”）。 */
  41135(s, r) { const m = s.maze, door = r.u32(); if (!m?.done) return s.error(41135, UNMET); m.floor = Rule.maze.route[m.floor - 1] === door ? m.floor + 1 : 1; m.done = false; return new Writer().u32(m.floor).done(); },
  41137(s) {
    const p = s.player; if (!s.maze?.lost || s.battle) return s.error(41137, UNMET); if (revived(p) >= Rule.maze.revives) return s.error(41137, LIMIT);
    own(p).revive = { date: today(), times: revived(p) + 1 }; p.bag.forEach(P.heal); s.maze.lost = false; s.changed(); return Buffer.alloc(0);
  },
  41134(s) { s.maze = null; return Buffer.alloc(0); },
};
module.exports = { Rule, MAP, LIMIT, UNMET, all, value, cleared, guard, plaza, ended, commands };
