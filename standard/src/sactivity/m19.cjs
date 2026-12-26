'use strict';
/**
 * 黑地图探险：21 格的六边形地图从左走到右，探到的格子打守卫拿东西，走到终点打赢终点首领才算数，通关道具够数后打赢终点过关。
 * 面板规则文字：一轮最多探 args[10] 格，还没到终点就算探索失败，只能领少量奖励；只能走相邻格子；只能前进，只有终点那一列能往回走一列；探过 args[7] 格才能重新探索；
 * 没打赢终点，路上拿的都不算。
 * args：[0] 每天几场，[1～6] 三段地图上一格通关道具数量的下限、上限，[7] 重探至少探几格，[9] 重新探索给几个碎片，[10] 一轮几格，[11] 通关道具要几个，[12] 几个碎片换一个。
 * forever：[0] 位 0～20 探过的格子、位 21 地图已生成、第 3 字节所在格子加一；[1] 守卫是第几个对手；[2～4] 每格看到的内容（各 4 位，每个编号 7 格：1 通关道具、2 碎片、3 起点、4 终点、0 看不清或空地）；
 * [5～10] 每格的数量（各一字节）；[11] 本轮拿到的（低 16 位通关道具、高 16 位碎片）；[12] 已经到手的（同样排法）。
 * 操作：16 参数 1 生成地图、2 重新探索；17 参数为格子号加一，打守卫；19 参数 1 打拦路或终点首领；20 参数 1 碎片换通关道具；
 * 22 参数为格子号加一，走过去，回一个数：0 正常、1 有守卫、3 次数用完、4 拦路、5 终点、6 不能回头、7 不相邻。付钱的（18、19 参数 2、17 参数 23 起）不做。
 * 格子位置取自面板素材：六列，依次 3、4、3、4、3、4 格。
 * 自定的部分：起点在左列中间、终点在右列随机；各种格子的几率（ODDS）；相邻格子能看清；碎片格给 args[9] 个；拦路首领打赢只是放行；
 * 守卫战输了可以再打（离开那格就算放弃），每打完一场守卫换一个（免得卡在一个打不过的上面）；次数用完后停在原地，由玩家点重新探索领碎片；对手强度。
 */
const { NO_ITEM, LIMIT, UNMET } = require('../sactivity-codes.cjs');
const SET = 16, GUARD = 17, BOSS = 19, TRADE = 20, WALK = 22, START = 1, CELLS = 21, END_COLUMN = 5;
const TARGET = 1, SHARD = 2, HOME = 3, GOAL = 4, TOLL = 5, ODDS = [[TARGET, 0.35], [SHARD, 0.3], [TOLL, 0.1]];
const REPLY = { ok: 0, loot: 1, spent: 3, toll: 4, goal: 5, back: 6, far: 7 };
/** 每格的 [列, 高度]。 */
const SPOTS = [3, 4, 3, 4, 3, 4].flatMap((n, x) => (n === 3 ? [181, 271, 362] : [136, 227, 317, 409]).map(y => [x, y]));
const adjacent = (a, b) => a !== b && Math.abs(SPOTS[a][0] - SPOTS[b][0]) <= 1 && Math.abs(SPOTS[a][1] - SPOTS[b][1]) < 100;
/** [通关道具, 碎片]，取自客户端活动配置。 */
const ITEMS = {
  21: [1721470, 1721472], 26: [1721607, 1721609], 39: [1722157, 1722159], 46: [1722416, 1722418], 58: [1722803, 1722805], 62: [1722888, 1722890],
  69: [1723099, 1723101], 82: [1723474, 1723476], 97: [1724099, 1724101], 105: [1724473, 1724475],
};
const between = (c, low, high) => low + Math.floor(c.random() * (high - low + 1));
const explored = (s, i) => s.map.seen >> i & 1, bits = mask => mask.toString(2).replace(/0/g, '').length;
const owned = s => s.owned || [0, 0], word = ([a, b]) => (a | b << 16) >>> 0;
function build(c) {
  const goal = CELLS - 4 + between(c, 0, 3);
  const cells = SPOTS.map(([x], i) => {
    if (i === START) return { kind: HOME, n: 0 }; if (i === goal) return { kind: GOAL, n: 0 };
    let roll = c.random(), kind = 0; for (const [k, p] of ODDS) if ((roll -= p) < 0) { kind = k; break; }
    const band = x >> 1; return { kind, n: kind === TARGET ? between(c, c.args[1 + 2 * band], c.args[2 + 2 * band]) : kind === SHARD ? c.args[9] : 0 };
  });
  c.s.map = { cells, goal, pos: START, seen: 0, pending: [0, 0] }; c.s.boss = between(c, 1, 3);
}
/** 看得清的格子：起点、终点，和走到过的地方旁边的。拦路的看不出来。 */
function visible(map, i) {
  const { kind } = map.cells[i]; if (kind === HOME || kind === GOAL) return kind; if (kind === TOLL) return 0;
  return map.cells.some((_, j) => (j === START || j === map.pos || map.seen >> j & 1) && (j === i || adjacent(i, j))) ? kind : 0;
}
function forever({ s }) {
  const { map } = s, kinds = [0, 0, 0], counts = [0, 0, 0, 0, 0, 0];
  if (map) for (let i = 0; i < CELLS; i++) { const k = visible(map, i); kinds[i / 7 | 0] |= k << 4 * (i % 7); if (k === TARGET) counts[i >> 2] |= map.cells[i].n << 8 * (i % 4); }
  const first = map ? (map.seen | 1 << 21 | (map.pos + 1) << 24) >>> 0 : 0;
  return [first, map ? s.boss : 0, ...kinds, ...counts.map(v => v >>> 0), map ? word(map.pending) : 0, word(owned(s))];
}
function walk(c, i) {
  const { map } = c.s, at = map.pos, out = n => { const reply = Buffer.alloc(4); reply.writeUInt32BE(n); return { reply }; };
  if (i !== at) {
    if (!adjacent(at, i)) return out(REPLY.far); if (SPOTS[i][0] < SPOTS[at][0] && SPOTS[at][0] !== END_COLUMN) return out(REPLY.back); if (map.toll) return out(REPLY.toll);
    if (i !== START && i !== map.goal && !explored(c.s, i) && bits(map.seen) >= c.args[10]) return out(REPLY.spent);
    if (map.retry) { map.seen |= 1 << at; delete map.retry; } // 输了没再打就走开的，这一格照样算探过
    map.pos = i;
  }
  if (i === map.goal) return out(REPLY.goal); if (i === START) return out(REPLY.ok);
  const cell = map.cells[i], fresh = !explored(c.s, i); map.seen |= 1 << i; delete map.retry;
  if (cell.kind === TOLL && fresh) map.toll = true;
  return out(map.toll ? REPLY.toll : cell.kind === TARGET || cell.kind === SHARD ? REPLY.loot : REPLY.ok);
}
function fight(c, pet, tier, tag, more) {
  if (c.used() >= c.args[0]) return { code: LIMIT };
  return { fight: { pet, tier, tag, started: () => c.use(), ...more } };
}
function op(c, what, arg) {
  const { s, t, args } = c, { map } = s;
  if (what === SET && arg === 1) { if (!map) build(c); return; }
  if (what === TRADE && arg === 1) { const [a, b] = owned(s); if (b < args[12]) return { code: NO_ITEM }; s.owned = [a + 1, b - args[12]]; return; }
  if (!map) return { code: UNMET };
  if (what === SET && arg === 2) { if (bits(map.seen) < args[7]) return { code: UNMET }; const [a, b] = owned(s); s.owned = [a, b + args[9]]; delete s.map; return; }
  if (what === WALK && arg >= 1 && arg <= CELLS) return walk(c, arg - 1);
  if (what === GUARD) {
    const i = arg - 1, cell = map.cells[i]; if (i !== map.pos || !(cell?.kind === TARGET || cell?.kind === SHARD)) return { code: UNMET };
    return fight(c, t.bosses[s.boss - 1], 'chase', { cell: i });
  }
  if (what !== BOSS || arg !== 1) return { code: UNMET };
  if (map.toll) return fight(c, t.bosses[3], 'escape', { toll: true }, { soften: 0.8 });
  return map.pos === map.goal ? fight(c, t.bosses[4], 'escape', { goal: true }, { soften: 1.2 }) : { code: UNMET };
}
function ended(c, won, battle, tag) {
  const { s, args } = c, { map } = s; if (!map) return;
  if (tag.cell !== undefined) {
    // 输了先把这格从探过的里面去掉，面板的挑战按钮才点得了
    if (!won) { map.seen &= ~(1 << tag.cell); map.retry = true; s.boss = between(c, 1, 3); return; }
    const cell = map.cells[tag.cell]; if (cell.kind === TARGET || cell.kind === SHARD) map.pending[cell.kind - 1] += cell.n; cell.kind = 0; map.seen |= 1 << tag.cell; delete map.retry; s.boss = between(c, 1, 3); return;
  }
  if (!won) return;
  if (tag.toll) { delete map.toll; return; }
  const got = map.pending, [a, b] = owned(s); s.owned = [a + got[0], b + got[1]]; delete s.map; if (s.owned[0] >= args[11]) c.pass();
  return ITEMS[c.id].map((item, i) => [item, got[i]]).filter(([, n]) => n);
}
module.exports = { cmd: 45769, items: ITEMS, forever, op, ended, adjacent, SPOTS };
