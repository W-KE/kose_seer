'use strict';
/**
 * 服装：目前只有地图里能白捡的几套（官方定价都是 0，客户端在捡到时发“批量购买”）。
 * 其中喷水套装是见到里奥斯的前提：要朝两处火山口喷水，熔岩才会让出路来。
 */
const SUITS = [[100048, 100049, 100050, 100051], [100052, 100053, 100054], [100024, 100025, 100026], [100747, 100748, 100749, 100750], [100618]], FREE = new Set(SUITS.flat());
const GONE = 1965054;
/** 捡套装；已有的不会变多。返回 0 或结果码，整批里有一件不能白捡就都不给。 */
function pick(p, ids) { if (!ids.length || !ids.every(id => FREE.has(id))) return GONE; for (const id of ids) p.items[id] = 1; return 0; }
/** 换装：只穿得上自己有的，重复的只算一件。 */
function wear(p, ids) { p.clothes = [...new Set(ids)].filter(id => FREE.has(id) && p.items[id] > 0); return p.clothes; }
module.exports = { SUITS, GONE, pick, wear };
