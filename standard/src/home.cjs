'use strict';
/**
 * 基地（自己的小屋）。家具有客户端开局免费送的 6 件，其余和房型一起在基地商店买，和别的物品一样记在背包里。房型也按家具摆放，客户端保证同时只有一个。
 * 经验分配器在官方版里也是一件家具，开局就替玩家摆好，否则攒下的积累经验不容易找到地方用。
 */
const FREE = [500501, 500502, 500503, 500514, 500740, 500854];
/** 每件：编号、坐标、朝向、状态。初始摆放是自定的。 */
const START = [[500501, 260, 260, 0, 0], [500502, 740, 260, 0, 0], [500514, 500, 230, 0, 0]];
const isFurniture = id => id > 500000 && id < 600000, placed = p => p.home || START;
/** 拥有几件；免费的 6 件恒有 1 件。 */
const count = (p, id) => Math.max(FREE.includes(id) ? 1 : 0, isFurniture(id) && p.items[id] || 0);
/** 仓库：[编号, 已摆几件, 共几件] */
const owned = p => [...new Set([...FREE, ...Object.keys(p.items).map(Number).filter(isFurniture)])].filter(id => count(p, id)).map(id => [id, placed(p).filter(f => f[0] === id).length, count(p, id)]);
/** 保存摆放。只收自己有的，每种最多摆拥有的件数，坐标限制在画面内。 */
function arrange(p, list) {
  const used = {}; p.home = list.filter(([id]) => (used[id] = (used[id] || 0) + 1) <= count(p, id)).map(([id, x, y, dir, status]) => [id, Math.min(x, 960), Math.min(y, 560), dir, status]);
}
module.exports = { FREE, START, isFurniture, placed, owned, arrange };
