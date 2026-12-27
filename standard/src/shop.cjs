'use strict';
/** 商店：价格照官方表；只卖服务端已经支持使用的东西（精灵胶囊、对战药剂、升级秘药、能量珠、形态胶囊、培养道具、服装、家具），免得买到没用的商品。 */
const path = require('node:path'), P = require('./pets.cjs'), Tonics = require('./tonics.cjs'), Forms = require('./forms.cjs'), Care = require('./care.cjs'), { isCloth, FREE } = require('./clothes.cjs'), { isFurniture } = require('./home.cjs'), Resist = require('./resist.cjs'), Marks = require('./marks.cjs'), Stones = require('./stones.cjs'), { generated } = require('./config.cjs');
const { coins, diamonds, max, rooms } = require(path.join(generated, 'shop.json'));
/** 重建太空站的钻石按钮：先花钻石买一张券（中间物品），再由活动收走，见 career.cjs。商品编号、券和价格照官方商品表（导出时没收这些）；最后一个数是最多持有几张。 */
for (const [product, mid, price, ticket] of [[246113, 1707557, 2, 1], [246114, 1707558, 5, 1], [246115, 1707559, 30, 1], [246116, 1707560, 2, 999], ...[0, 1, 2, 3].map(i => [246093 + i, 1707532 + i, 20, 999]), ...[0, 1, 2, 3].map(i => [246118 + i, 1707567 + i, 1, 999])]) diamonds[product] = { item: mid, mid, price, ticket };
/** 一键超级极品的单价：面板按勾选项买若干个，见 one-key.cjs。 */
for (const [product, mid, item, exchange, price, count] of require('../data/main-pets.json').diamonds.materials) diamonds[product] = { item, mid, price, exchange, ticket: 999, ...(count > 1 && { count }) };
diamonds[241554] = { item: 1702426, mid: 1702426, price: 10, ticket: 999 };
/** 整套（或单件）服装：直接发部件，不经过中间物品。 */
for (const g of require('./gear-sources.cjs').shop) diamonds[g.product] = { bundle: g.items, price: g.price };
/** 精灵胶囊倍率，取自官方物品表的 Bonus。时空类胶囊只能在特定场景用，不收。 */
const BALLS = { 300001: 1, 300002: 1.5, 300003: 2, 300004: 3, 300006: 256, 300658: 256 };
/** 客户端对这些结果码有现成提示：已下架、赛尔豆不足、钻石不足、数量出错、不能拥有过多。 */
const GONE = 1965054, NO_COINS = 10016, NO_DIAMONDS = 210205, BAD_COUNT = 210206, TOO_MANY = 103240;
const usable = id => !!(BALLS[id] || P.items[id] || Tonics.levels[id] || Tonics.beads[id] || Care.usable(id) || id === Forms.FIX || id === Forms.FREE || isCloth(id) || isFurniture(id) || Resist.usable(id) || id in Stones.RANDOM || id === Marks.CRYSTAL || id === Marks.TITAN || Marks.isMark(id)), own = (p, id) => p.items[id] || 0;
/** 换算前的中间物品也算已拥有的数量，免得超过上限。 */
const check = (p, id, n, held = 0) => !Number.isInteger(n) || n < 1 ? BAD_COUNT : own(p, id) + held + n > max[id] ? TOO_MANY : 0;
/** 购买成功返回 0，否则返回结果码，不改动存档。 */
function buyWithCoins(p, id, n) {
  if (!coins[id] || !usable(id)) return GONE; const bad = check(p, id, n); if (bad) return bad;
  if (p.coins < coins[id] * n) return NO_COINS; p.coins -= coins[id] * n; p.items[id] = own(p, id) + n; return 0;
}
/** 成批买服装：已有的跳过，能白捡的不要钱；整批里有一件不卖就都不给。 */
function buyClothes(p, ids) {
  if (!ids.length || !ids.every(id => FREE.has(id) || isCloth(id) && coins[id])) return GONE; const need = [...new Set(ids)].filter(id => !own(p, id)), cost = need.reduce((n, id) => n + (FREE.has(id) ? 0 : coins[id]), 0);
  if (p.coins < cost) return NO_COINS; p.coins -= cost; for (const id of need) p.items[id] = 1; return 0;
}
/** 基地商店：房型和家具，只收赛尔豆。 */
function buyRoom(p, id, n) {
  if (!rooms[id]) return GONE; const bad = check(p, id, n); if (bad) return bad; if (p.coins < rooms[id] * n) return NO_COINS; p.coins -= rooms[id] * n; p.items[id] = own(p, id) + n; return 0;
}
/** 整套服装一次一份，已有的部件不重复给，全有了就不卖。 */
const bundleCheck = (p, g, n) => n !== 1 ? BAD_COUNT : g.bundle.every(id => own(p, id)) ? TOO_MANY : 0;
function buyBundle(p, g, n) {
  const bad = bundleCheck(p, g, n); if (bad) return bad; if (p.diamonds < g.price) return NO_DIAMONDS; p.diamonds -= g.price; for (const id of g.bundle) p.items[id] = own(p, id) || 1; return 0;
}
function buyWithDiamonds(p, product, n) {
  const g = diamonds[product]; if (g?.bundle) return buyBundle(p, g, n); if (!g || !g.ticket && !usable(g.item)) return GONE; const bad = g.ticket ? (n < 1 || n > g.ticket) && BAD_COUNT || own(p, g.mid) + n > g.ticket && TOO_MANY : check(p, g.item, n, g.mid ? own(p, g.mid) : 0); if (bad) return bad;
  if (p.diamonds < g.price * n) return NO_DIAMONDS; p.diamonds -= g.price * n; const id = g.mid || g.item; p.items[id] = own(p, id) + n; return 0;
}
const MIDS = Object.fromEntries(Object.values(diamonds).filter(g => g.mid).map(g => [g.mid, g.item]));
/** 少数中间物品走通用兑换命令，用兑换编号而不是物品编号。 */
const EXCHANGES = Object.fromEntries(Object.values(diamonds).filter(g => g.exchange).map(g => [g.exchange, g.mid]));
/** 中间物品换实物，返回得到的物品编号；数量不够返回 0。 */
function exchange(p, mid, n) { const item = MIDS[mid]; if (!item || n < 1 || own(p, mid) < n) return 0; p.items[mid] -= n; grant(p, item, n * (PACKS[mid] || 1)); return item; }
/** 一件商品含好几个的（泰坦之灵套组）。 */
const PACKS = Object.fromEntries(Object.values(diamonds).filter(g => g.count).map(g => [g.mid, g.count]));
/** 刻印每枚单独记，不进道具栏。 */
function grant(p, id, n) { if (Marks.isMark(id)) Marks.add(p, id, n); else p.items[id] = own(p, id) + n; }
/** 购物车：商品编号 → 数量。客户端最多放 20 种。 */
const CART_MAX = 20;
/** 放入购物车（同种累加）；用不了的商品当场拒绝，不等结账。 */
function addToCart(p, list) {
  const cart = { ...p.cart };
  for (const [id, n] of list) { const g = diamonds[id]; if (!g || !g.bundle && !usable(g.item)) return GONE; const total = (cart[id] || 0) + n, bad = g.bundle ? bundleCheck(p, g, total) : check(p, g.item, total); if (bad) return bad; cart[id] = total; }
  if (Object.keys(cart).length > CART_MAX) return TOO_MANY; p.cart = cart; return 0;
}
/** 改数量，0 为移除。 */
function setCart(p, id, n) { if (!p.cart[id]) return GONE; if (n === 0) { delete p.cart[id]; return 0; } const g = diamonds[id], bad = g.bundle ? bundleCheck(p, g, n) : check(p, g.item, n); if (bad) return bad; p.cart[id] = n; return 0; }
/** 整车结账：任何一件不行就都不买。带兑换编号的中间物品客户端会自己来换，照给；其余的它不会换，直接给实物。返回 { code } 或 { cost, got }。 */
function buyCart(p) {
  const got = new Map(); let cost = 0;
  const bundles = [];
  for (const [id, n] of Object.entries(p.cart)) {
    const g = diamonds[id]; if (!g || !g.bundle && !usable(g.item)) return { code: GONE }; cost += g.price * n;
    if (g.bundle) { const bad = bundleCheck(p, g, n); if (bad) return { code: bad }; bundles.push(g); } else got.set(g.item, (got.get(g.item) || 0) + n);
  }
  if (!got.size && !bundles.length) return { code: BAD_COUNT }; for (const [id, n] of got) { const code = check(p, id, n); if (code) return { code }; }
  if (p.diamonds < cost) return { code: NO_DIAMONDS }; p.diamonds -= cost;
  const parts = bundles.flatMap(g => g.bundle.filter(id => !own(p, id))); for (const id of parts) p.items[id] = 1;
  for (const [id, n] of Object.entries(p.cart)) { const g = diamonds[id]; if (g.bundle) continue; if (g.exchange) p.items[g.mid] = own(p, g.mid) + n; else grant(p, g.item, n * (g.count || 1)); }
  // 这些商品客户端自己会提示
  const quiet = new Set(Object.keys(p.cart).filter(id => !diamonds[id].bundle && !diamonds[id].mid || diamonds[id].exchange).map(id => diamonds[id].item)); p.cart = {}; return { cost, got: [...[...got].filter(([id]) => !quiet.has(id)), ...[...new Set(parts)].map(id => [id, 1])] };
}
/** 打赢野生精灵的赛尔豆，与怀旧版相同（对手等级 × 15）。钻石和官方一样打不出来：靠充值（后台面板）和钻石任务。 */
function reward(p, level) { p.coins += level * 15; }
module.exports = { PACKS, BALLS, EXCHANGES, GONE, NO_COINS, NO_DIAMONDS, BAD_COUNT, TOO_MANY, coins, diamonds, max, rooms, buyWithCoins, buyClothes, buyRoom, buyWithDiamonds, exchange, addToCart, setCart, buyCart, reward };
