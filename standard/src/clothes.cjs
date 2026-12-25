'use strict';
/**
 * 服装。来源：地图里能白捡的几套（官方定价都是 0，客户端在捡到时发“批量购买”）、商城里有定价的、图鉴等奖励。
 * 其中喷水套装是见到里奥斯的前提：要朝两处火山口喷水，熔岩才会让出路来。
 */
const path = require('node:path'), { generated } = require('./config.cjs'), { cloths, mounts } = require(path.join(generated, 'book.json'));
const SUITS = [[100048, 100049, 100050, 100051], [100052, 100053, 100054], [100024, 100025, 100026], [100747, 100748, 100749, 100750], [100618]], FREE = new Set(SUITS.flat());
const all = new Set([...cloths, ...mounts]), isCloth = id => all.has(id);
/** 换装：只穿得上自己有的，重复的只算一件。 */
function wear(p, ids) { p.clothes = [...new Set(ids)].filter(id => isCloth(id) && p.items[id] > 0); return p.clothes; }
module.exports = { SUITS, FREE, isCloth, wear };
