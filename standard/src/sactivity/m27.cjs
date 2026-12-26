'use strict';
/**
 * 走格子：从起点沿路线走到最右边打首领，打赢 args[0] 次过关。每走一步花一次探险次数，走到的格子是小首领、随机事件、商店或休息点。
 * 路线取自客户端素材（mcNextNodes），首领对手名单前四个是路上的小首领，后面依次是第 1、2……次的终点首领。
 * 商店卖五项能力提升和增加出战精灵：开始只能出战背包第一只，每解锁一个多出战一只。
 * args：[0] 终点首领要赢几次，[1] 每天探险次数，[2] 每天耐力，[3] 一场战斗花多少耐力，[4]、[5] 低、高难度首领给多少金币，[7～11] 五项能力各能买几次，
 * [12～16] 五项能力的价钱，[17] 解锁出战位的价钱，[18～22] 能力每级加百分之几（物攻、物防、特攻、特防、速度），[25]、[26] 休息回复耐力的下限和上限。
 * forever：[0] 依次四个字节：位置、终点首领胜场、这一格的事件（0 已处理、1 小首领、2 事件、3 商店、4 终点首领、5 休息）、小首领编号；[1] 金币；
 * [2] 五项能力的等级（各 4 位）、第 20～23 位解锁了几个出战位、第 24～27 位事件画面、第 28 位进了商店。
 * daily：低 16 位用掉的探险次数，高 16 位用掉的耐力。
 * 操作：15 参数 2 全部重来；16 走到第几格；17 参数 1、2 打小首领（低、高难度）；18 回答事件（回包低 16 位是金币增减加 10000、0 为不变，高 16 位是扣的耐力）；
 * 19 参数 1～5 买能力、6 解锁、7 不进商店、8 进商店、9 离开；20 参数 1 打终点首领；21 参数 1 休息、2 不休息换一次探险次数。花钻石的不做。
 * 终点首领打输退 5 格（4399 攻略 202005 岚），沿路线倒推是第 23 格。
 * 自定的部分：各种格子的几率（NODES）；小首领打输了换一个（免得卡在一个打不过的上面）；事件的结果（和选哪个答案无关）；全部重来不恢复当天次数；对手强度。
 */
const { NO_ITEM, LIMIT, UNMET } = require('../sactivity-codes.cjs');
const RESET = 15, MOVE = 16, SMALL = 17, ANSWER = 18, SHOP = 19, FINAL = 20, REST = 21;
const BOSS = 1, EVENT = 2, STORE = 3, LAST = 4, CAMP = 5, END = 34, RETREAT = 23, ABILITIES = 5, UNLOCK = 6, DECLINE = 7, ENTER = 8, LEAVE = 9, ENDURANCE = 0x10000, PICTURES = 7, SMALLS = 4;
const NODES = [[BOSS, 0.45], [EVENT, 0.25], [STORE, 0.1], [CAMP, 0.2]];
const NEXT = [[1], [2, 3], [4, 5], [6], [7], [8], [9], [10], [11], [12], [13], [13], [13, 14], [15], [16], [17], [18], [19], [20], [21], [21], [22, 23],
  [24], [24, 25], [26, 27], [28], [29], [28], [30, 31], [32], [33], [33], [34], [34], []];
const between = (c, low, high) => low + Math.floor(c.random() * (high - low + 1));
const levels = s => s.levels || Array(ABILITIES).fill(0);
const explored = c => c.used() % ENDURANCE, spent = c => c.used() / ENDURANCE | 0;
function forever({ s }) {
  const third = levels(s).reduce((word, n, i) => word | n << 4 * i, (s.unlock || 0) << 20 | (s.picture || 0) << 24 | (s.open ? 1 : 0) << 28);
  return [((s.pos || 0) | (s.wins || 0) << 8 | (s.node || 0) << 16 | (s.small || 0) << 24) >>> 0, s.coins || 0, third >>> 0];
}
function arrive(c, pos) {
  const { s } = c; s.pos = pos; if (pos === END) { s.node = LAST; return; }
  let roll = c.random(); s.node = NODES.find(([, p]) => (roll -= p) < 0)?.[0] || BOSS;
  if (s.node === BOSS) s.small = between(c, 1, SMALLS);
  if (s.node === EVENT) s.picture = between(c, 1, PICTURES);
}
/** 买到的能力：出场时加到能力值上。 */
function hooks(c) {
  const lv = levels(c.s), rates = c.args.slice(18, 18 + ABILITIES);
  return { tune: b => { const stats = b.me.stats; if (stats.raised) return; stats.raised = true; lv.forEach((n, i) => { stats[i + 1] = Math.floor(stats[i + 1] * (100 + rates[i] * n) / 100); }); } };
}
function fight(c, pet, tier, tag, more) {
  const price = c.args[3]; if (c.args[2] - spent(c) < price) return { code: LIMIT };
  const team = c.p.bag.slice(0, 1 + (c.s.unlock || 0));
  return { fight: { pet, tier, tag, hooks: hooks(c), ...team.length < c.p.bag.length && { team }, started: () => c.use(price * ENDURANCE), ...more } };
}
function shop(c, arg) {
  const { s, args } = c; if (s.node !== STORE) return { code: UNMET };
  if (arg === ENTER) { s.open = true; return; }
  if (arg === DECLINE || arg === LEAVE) { delete s.open; s.node = 0; return; }
  if (!s.open || !(arg >= 1 && arg <= UNLOCK)) return { code: UNMET };
  const ability = arg - 1, price = args[12 + ability], full = arg === UNLOCK ? (s.unlock || 0) >= ABILITIES : levels(s)[ability] >= args[7 + ability];
  if (full) return { code: UNMET }; if ((s.coins || 0) < price) return { code: NO_ITEM }; s.coins -= price;
  if (arg === UNLOCK) s.unlock = (s.unlock || 0) + 1; else { s.levels = [...levels(s)]; s.levels[ability]++; }
}
function answer(c) {
  const { s, args } = c; if (s.node !== EVENT) return { code: UNMET }; s.node = 0;
  const roll = c.random(); let coins = 0, lost = 0;
  if (roll < 0.4) coins = between(c, 5, 15); else if (roll < 0.6) coins = -Math.min(s.coins || 0, between(c, 3, 10)); else if (roll < 0.8) lost = Math.min(args[2] - spent(c), between(c, 5, 10));
  s.coins = (s.coins || 0) + coins; c.use(lost * ENDURANCE);
  const reply = Buffer.alloc(4); reply.writeUInt32BE(((coins ? coins + 10000 : 0) | lost << 16) >>> 0); return { reply };
}
function op(c, what, arg) {
  const { s, t, args } = c;
  if (what === RESET && arg === 2) { for (const k of ['pos', 'wins', 'node', 'small', 'coins', 'levels', 'unlock', 'picture', 'open']) delete s[k]; return; }
  if (what === MOVE) { if (s.node || !NEXT[s.pos || 0].includes(arg)) return { code: UNMET }; if (explored(c) >= args[1]) return { code: LIMIT }; c.use(); arrive(c, arg); return; }
  if (what === SMALL) return s.node !== BOSS || !(arg === 1 || arg === 2) ? { code: UNMET } : fight(c, t.bosses[s.small - 1], 'chase', { coins: args[3 + arg] }, { soften: arg === 2 ? 1.4 : 0.8 });
  if (what === ANSWER) return answer(c);
  if (what === SHOP) return shop(c, arg);
  if (what === FINAL && arg === 1) return s.node !== LAST ? { code: UNMET } : fight(c, t.bosses[SMALLS + Math.min(s.wins || 0, args[0] - 1)], 'chase', { last: true }, { soften: 1.8 });
  if (what !== REST || s.node !== CAMP || !(arg === 1 || arg === 2)) return { code: UNMET };
  if (arg === 1) c.use(-Math.min(spent(c), between(c, args[25], args[26])) * ENDURANCE); else if (explored(c)) c.use(-1);
  s.node = 0;
}
function ended(c, won, battle, tag) {
  const { s, args } = c;
  if (tag.last) {
    s.node = 0; s.pos = won ? 0 : RETREAT; if (!won) return; s.wins = (s.wins || 0) + 1; if (s.wins >= args[0]) c.pass(); return;
  }
  if (s.node !== BOSS) return;
  if (!won) { s.small = between(c, 1, SMALLS); return; }
  s.coins = (s.coins || 0) + tag.coins; s.node = 0;
}
module.exports = { cmd: 45772, forever, op, ended, NEXT };
