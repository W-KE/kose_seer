'use strict';
/** 精灵孵化仓：四个位置各放一个精元，时间与孵出的精灵取自官方物品表。孵化期间精元仍在仓库里（客户端标为“孵化中”），领取时才消耗。 */
const path = require('node:path'), { generated } = require('./config.cjs'), P = require('./pets.cjs');
const essences = require(path.join(generated, 'essences.json')), SPOTS = 4;
/** 客户端现成提示：“精元不在背包中”“已经开始孵化”“同时孵化的精元个数达到上限！”“未开始孵化”“未完成孵化”“没有快速孵化道具！” */
const MISSING = 10749, STARTED = 10758, FULL = 13089, IDLE = 10751, UNDONE = 10759, NO_BOOST = 10511;
const now = () => Math.floor(Date.now() / 1000), slots = p => p.hatch ??= {};
const view = p => Object.entries(slots(p)).map(([pos, e]) => ({ pos: +pos, item: e.item, left: Math.max(0, e.end - now()) }));
function put(p, item, pos) {
  if (!essences[item] || !P.pets[essences[item].pet] || !(p.items[item] > 0)) return MISSING; if (!(pos >= 1 && pos <= SPOTS) || slots(p)[pos]) return FULL;
  if (Object.values(slots(p)).some(e => e.item === item)) return STARTED; slots(p)[pos] = { item, end: now() + essences[item].time }; return 0;
}
function cancel(p, pos) { if (!slots(p)[pos]) return IDLE; delete slots(p)[pos]; return 0; }
/** 领取：精灵先进仓库，客户端收到提示后会自己把它移进背包。 */
function take(p, pos, catchTime) {
  const e = slots(p)[pos]; if (!e) return { code: IDLE }; if (e.end > now()) return { code: UNDONE }; delete slots(p)[pos]; if (!(p.items[e.item] > 0)) return { code: MISSING };
  p.items[e.item]--; const { pet: id, level } = essences[e.item], pet = P.create(id, level, catchTime()); p.storage.push(pet); return { code: 0, pet };
}
module.exports = { essences, view, put, cancel, take, NO_BOOST, MISSING, STARTED, FULL, IDLE, UNDONE };
