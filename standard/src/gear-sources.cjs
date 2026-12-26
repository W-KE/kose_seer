'use strict';
/**
 * 有战斗加成的服装从哪里来（活动和新手剧情之外的）：商城整套买、达成成就、打赢 BOSS 掉落。数值都在 data/gear-sources.json。
 * 官方商品表里没有的套装，发给客户端时在核心库的商品表末尾补一行，再写进商城配置；归档里的原文件不动。
 */
const zlib = require('node:zlib'), Abc = require('./abc.cjs'), Rewards = require('./rewards.cjs'), { bosses } = require('./bosses.cjs'), { readAmf3, appendAmf3 } = require('./amf3.cjs');
const { shop, achieve, drops } = require('../data/gear-sources.json');
const missing = (p, items) => items.filter(id => !p.items[id]);
/** 达成过对应成就、还没拿到的部件补给玩家（老存档登录时也补），返回 [[道具, 数量]]。 */
function achieved(p) { return Rewards.give(p, achieve.filter(a => p.achieved?.[a.branch]?.includes(a.rule)).flatMap(a => missing(p, a.items)).map(id => [id, 1])); }
/** 打赢先锋队的 BOSS：按几率掉一个还没有的部件，都齐了就不掉。别的对战借用同一个任务号的不算。 */
function drop(p, boss, random = Math.random) {
  const d = bosses.includes(boss) && drops.find(x => x.task === boss.task), rest = d ? missing(p, d.items) : [];
  return rest.length && random() < d.chance ? Rewards.give(p, [[rest[Math.floor(random() * rest.length)], 1]]) : [];
}
/** 官方商品表里没有的那些，客户端靠这一行显示名字和价格。 */
const goods = () => shop.filter(g => !g.official).map(g => ({ icon: '', itemID: String(g.items[0]), price: g.price, vip: 1, type: 0, productType: -1, malldiscount: 0, productID: g.product, name: g.name }));
const BINARY = 87, HEAD = 6, LIBRARY = '/dll/RobotCoreDLL.swf';
/** raw 为核心库（可能已经打过别的补丁），返回商品表末尾加了行的核心库。 */
function library(raw) {
  const swf = Abc.open(raw), edits = [];
  for (const t of Abc.tags(swf.body)) {
    if (t.code !== BINARY || t.data[HEAD] !== 0x78) continue; let v; try { v = readAmf3(zlib.inflateSync(t.data.subarray(HEAD))); } catch { continue; }
    if (Array.isArray(v) && v[0]?.productID) edits.push(Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, HEAD), zlib.deflateSync(appendAmf3(zlib.inflateSync(t.data.subarray(HEAD)), goods()))])));
  }
  if (edits.length !== 1) throw new Error('没有找到商品表'); return swf.close(Abc.splice(swf.body, edits));
}
const CONFIG = '/resource/xml/shop_config.xml';
const line = g => `<item name="${g.name}" productID="${g.product}" itemID="${g.items.join('|')}" price="${g.price}" vip="1" gold="0" productType="0" ${g.items.length > 1 ? `type="26" checkown="${g.items.join('|')}"` : 'type="14"'}/>\r\n\t\t\t`;
/** 整套的排在“能力加成套装”最前面，单件排在“精品部件”最前面。 */
function config(raw) {
  let s = raw.toString('utf8');
  for (const [menu, list] of [['能力加成套装', shop.filter(g => !g.listed && g.items.length > 1)], ['精品部件', shop.filter(g => !g.listed && g.items.length === 1)]]) {
    const at = s.indexOf(`<menu name="${menu}"`), item = s.indexOf('<item ', at); if (at < 0 || item < 0) throw new Error('商城配置与预期不同'); s = s.slice(0, item) + list.map(line).join('') + s.slice(item);
  }
  return Buffer.from(s);
}
module.exports = { shop, achieve, drops, achieved, drop, goods, LIBRARY, library, CONFIG, config };
