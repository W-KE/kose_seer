'use strict';
/**
 * 图鉴：拥有过的精灵永久记在存档的 dex 里（进化、放生都不会丢），积分规则照面板里的“积分来源”。皮肤和刻印还没有对应系统，暂不计分。
 * 同一精灵的几个形态只算一种（book.forms）。
 */
const path = require('node:path'), { generated } = require('./config.cjs'), P = require('./pets.cjs'), Rewards = require('./rewards.cjs');
const { pets, forms, suits, mounts, cloths, levels, rewards } = require(path.join(generated, 'book.json'));
const listed = new Set(pets), inSuit = new Set(suits.flat()), POINTS = { pet: 6, suit: 15, part: 1, mount: 5 };
/** 客户端从这几个计数器里读总积分、收集数。 */
const SCORE = 107532, COUNT = 107533;
/** 客户端现成提示：“不符合条件！”“已经领取过奖励！” */
const LOCKED = 14502, TAKEN = 10061;
const owned = p => Object.keys(p.dex ?? {}).map(Number);
const kinds = p => new Set(owned(p).map(id => forms[id] || id).filter(id => listed.has(id)));
function score(p) {
  const have = id => p.items[id] > 0;
  return kinds(p).size * POINTS.pet + suits.filter(s => s.every(have)).length * POINTS.suit + cloths.filter(id => have(id) && !inSuit.has(id)).length * POINTS.part + mounts.filter(have).length * POINTS.mount;
}
/** 登记新得到的精灵，返回这次新增的编号。 */
function sync(p) {
  p.dex ??= {}; const fresh = [];
  for (const pet of [...p.bag, ...p.reserve, ...p.storage]) if (!p.dex[pet.id]) { p.dex[pet.id] = 1; fresh.push(pet.id); }
  p.forever[SCORE] = score(p); p.forever[COUNT] = kinds(p).size; return fresh;
}
const taken = (p, l) => (p.forever[l.flag] || 0) >>> l.bit - 1 & 1;
/** 领一级的奖励。要三选一的等级，pick 从 1 起。返回结果码，或 { items, pets }。 */
function claim(p, level, pick, catchTime) {
  const l = levels[level - 1], r = rewards[l?.reward]; if (!r || score(p) < l.need || r.choose && !r.list[pick - 1]) return { code: LOCKED }; if (taken(p, l)) return { code: TAKEN };
  p.forever[l.flag] = ((p.forever[l.flag] || 0) | 1 << l.bit - 1) >>> 0; const out = { code: 0, items: [], pets: [] };
  for (const [kind, id, n] of r.choose ? [r.list[pick - 1]] : r.list) {
    if (kind === 'item') out.items.push([id, n]); else if (kind === 'pet') { const pet = P.create(id, 1, catchTime()); p.storage.push(pet); out.pets.push(pet); }
    else if (kind !== 'title') { const k = `${kind}_${id}`; p.owed[k] = (p.owed[k] || 0) + n; }
  }
  out.items = Rewards.give(p, out.items); return out;
}
/** 一键领取：要选的那些留给玩家自己领。 */
function claimAll(p, catchTime) {
  const sum = { code: LOCKED, items: [], pets: [] };
  levels.forEach((l, i) => { if (rewards[l.reward]?.choose) return; const r = claim(p, i + 1, 0, catchTime); if (r.code) return; sum.code = 0; sum.pets.push(...r.pets); for (const [id, n] of r.items) { const e = sum.items.find(x => x[0] === id); if (e) e[1] += n; else sum.items.push([id, n]); } });
  return sum;
}
/** 已领取的称号奖励：[成就分支, 条目]。 */
const titles = p => levels.filter(l => taken(p, l)).flatMap(l => rewards[l.reward].list.filter(e => e[0] === 'title').map(([, branch, rule]) => [branch, rule]));
module.exports = { levels, rewards, suits, LOCKED, TAKEN, SCORE, COUNT, owned, kinds, score, sync, claim, claimAll, titles };
