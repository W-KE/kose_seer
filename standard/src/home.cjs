'use strict';
/**
 * 基地（自己的小屋）。家具只有客户端开局免费送的 6 件，可以摆放和保存；家具商店没有做。
 * 经验分配器在官方版里也是一件家具，开局就替玩家摆好，否则攒下的积累经验不容易找到地方用。
 */
const FREE = [500501, 500502, 500503, 500514, 500740, 500854];
/** 每件：编号、坐标、朝向、状态。初始摆放是自定的。 */
const START = [[500501, 260, 260, 0, 0], [500502, 740, 260, 0, 0], [500514, 500, 230, 0, 0]];
const placed = p => p.home || START;
/** 仓库：[编号, 已摆几件, 共几件] */
const owned = p => FREE.map(id => [id, placed(p).filter(f => f[0] === id).length, 1]);
/** 保存摆放。只收自己有的，每件最多摆一次，坐标限制在画面内。 */
function arrange(p, list) {
  const seen = new Set(); p.home = list.filter(([id]) => FREE.includes(id) && !seen.has(id) && seen.add(id)).map(([id, x, y, dir, status]) => [id, Math.min(x, 960), Math.min(y, 560), dir, status]);
}
module.exports = { FREE, START, placed, owned, arrange };
