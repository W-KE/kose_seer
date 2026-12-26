'use strict';
/**
 * 暗黑武斗场（地图 110）：广场上的卡特斯，加十扇门里的二十四只。首次战胜得精元。
 * 门是客户端里的局部场景，服务端看到的地图一直是 110。选门面板发 2424（门的编号，回对手精灵），点对手发 2425，出门发 2426。对手和数值在 data/dark.json。
 * 次数：客户端对非超能 NoNo 的玩家限每天 20 次，用掉几次用 2707 查计数 10426。
 */
const P = require('./pets.cjs'), { today } = require('./materials.cjs'), Rule = require('../data/dark.json'), { Writer } = require('./bytes.cjs');
const MAP = 110;
/** 客户端现成提示：“已达到今天的最大次数！”“不符合条件！”“你没有可出战的精灵” */
const LIMIT = 14005, UNMET = 14502, NO_PET = 11001;
const doors = new Map(Rule.doors.map(d => [d.door, d])), all = [Rule.plaza, ...Rule.doors];
const own = p => p.dark ??= { won: {} }, used = p => own(p).day?.date === today() ? own(p).day.times : 0;
/** 面板读的计数；不归这里管的返回 undefined。 */
const value = (p, id) => id === Rule.counter ? used(p) : undefined;
/** 交给对战的 BOSS；map 让打赢后照普通 BOSS 给刻印材料。 */
const boss = d => ({ pet: d.pet, level: d.level, hp: d.hp, moves: d.moves, rules: { noEqualize: true, freePp: true }, coins: d.coins, exp: d.exp, map: MAP, dark: d.essence });
/** 广场上的卡特斯走普通的挑战命令（场景 BOSS 0 号）。 */
const plaza = (map, region) => map === MAP && region === 0 ? boss(Rule.plaza) : null;
/** 打赢后返回得到的 [[道具, 数量]]。 */
function ended(p, b, won) {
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
};
module.exports = { Rule, MAP, LIMIT, UNMET, all, value, plaza, ended, commands };
