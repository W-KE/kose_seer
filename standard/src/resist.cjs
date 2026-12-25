'use strict';
/** 精灵抗性：伤害抗性三项（致命一击、固定伤害、百分比伤害）和六种异常状态的抗性（控制类、弱化类各三种）。等级表取自官方。 */
const path = require('node:path'), { generated } = require('./config.cjs'), CANNOT = 1965118; // “所需资源不足！”
const table = require(path.join(generated, 'resist.json'));
/** 泰坦神石（开启）、红宝石、绿宝石、护佑神石和宽恕神石（重置）、轮回神石（更换）、悲悯神石（锁定）。 */
const OPEN = 1706826, RED = 1706927, GREEN = 1706928, RESET_HURT = 1706924, RESET_STATUS = 1706925, REROLL = 1706926, LOCK = 1724952;
/** 可抽到的异常，见官方“异常抗性转化”配置里的说明：前三格控制类，后三格弱化类。 */
const POOL = [[0, 6, 7, 8, 9, 15, 19, 22, 23, 27], [1, 2, 4, 5, 10, 11, 13, 16, 20, 28, 29, 30, 31]];
/** 必定抽到某种控制类异常的转化剂；可以自己指定的两种晶石，数字是每类最多指定几个。 */
const SURE = { 300913: 6, 300914: 7, 300915: 0, 300921: 15, 300922: 9, 300923: 22, 300924: 8 }, CHOOSE = { 300916: 1, 300917: 3 };
/** 每只精灵最多注入的绿宝石；重置时退还的比例。 */
const MAX_GREEN = 200, REFUND = .8, KEEP = 100;
const usable = id => [OPEN, RED, GREEN, RESET_HURT, RESET_STATUS, REROLL, LOCK].includes(id) || id in SURE || id in CHOOSE;
const have = (bag, id, n) => (bag[id] || 0) >= n, take = (bag, id, n) => { bag[id] -= n; };
/** 每类抽三种不同的。fixed 是要保留在原位的。 */
function draw(kind, fixed, random) {
  const rest = POOL[kind].filter(i => !fixed.includes(i)); return fixed.map(i => i ?? rest.splice(Math.floor(random() * rest.length), 1)[0]);
}
function open(pet, bag, random = Math.random) {
  if (pet.resist || !have(bag, OPEN, 1)) return CANNOT; take(bag, OPEN, 1);
  pet.resist = { hurt: [0, 0, 0], ids: [0, 1].flatMap(k => draw(k, [null, null, null], random)), status: [0, 0, 0, 0, 0, 0], red: 0, green: 0 }; return 0;
}
/** 强化：各项升几级。宝石不够或超过上限就整次不算。 */
function upgrade(pet, bag, kind, levels) {
  const r = pet.resist; if (!r) return CANNOT; const [now, rows, item] = kind === 1 ? [r.hurt, table.hurt, RED] : [r.status, table.status, GREEN]; let cost = 0;
  for (const [i, n] of levels.entries()) { if (now[i] + n >= rows.length) return CANNOT; for (let l = now[i]; l < now[i] + n; l++) cost += rows[l][1]; }
  if (!cost || !have(bag, item, cost) || kind === 2 && r.green + cost > MAX_GREEN) return CANNOT;
  take(bag, item, cost); levels.forEach((n, i) => { now[i] += n; }); if (kind === 1) r.red += cost; else r.green += cost; return 0;
}
/** 重置等级，退还八成宝石。 */
function reset(pet, bag, kind) {
  const r = pet.resist, [stone, gem, key] = kind === 1 ? [RESET_HURT, RED, 'red'] : [RESET_STATUS, GREEN, 'green']; if (!r?.[key] || !have(bag, stone, 1)) return CANNOT;
  take(bag, stone, 1); bag[gem] = (bag[gem] || 0) + Math.floor(r[key] * REFUND); r[key] = 0; (kind === 1 ? r.hurt : r.status).fill(0); return 0;
}
/** 更换异常抗性的种类。只能在没有注入绿宝石时进行。locks 按位锁定（控制 1、2、4，弱化 8、16、32），want 是晶石指定的种类，KEEP 为不变。 */
function swap(pet, bag, item, locks, want, random = Math.random) {
  const r = pet.resist; if (!r || r.green || !have(bag, item, 1)) return CANNOT; let ids;
  if (item === REROLL) {
    const locked = r.ids.map((id, i) => locks >> i & 1 ? id : null), n = locked.filter(v => v !== null).length; if (n > 5 || !have(bag, LOCK, n)) return CANNOT;
    ids = [0, 1].flatMap(k => draw(k, locked.slice(k * 3, k * 3 + 3), random)); if (n) take(bag, LOCK, n);
  } else if (item in SURE) {
    const first = [null, null, null]; first[Math.floor(random() * 3)] = SURE[item]; ids = [...draw(0, first, random), ...draw(1, [null, null, null], random)];
  } else if (item in CHOOSE) {
    ids = r.ids.map((id, i) => want[i] === KEEP || want[i] === undefined ? id : want[i]);
    for (const k of [0, 1]) { const part = ids.slice(k * 3, k * 3 + 3), changed = part.filter((id, i) => id !== r.ids[k * 3 + i]).length; if (changed > CHOOSE[item] || new Set(part).size < 3 || !part.every(id => POOL[k].includes(id))) return CANNOT; }
    if (ids.every((id, i) => id === r.ids[i])) return CANNOT;
  } else return CANNOT;
  take(bag, item, 1); r.ids = ids; return 0;
}
/** 对战里用的百分比：致命一击、固定伤害、百分比伤害，以及 异常 → 抵抗几率。 */
function rates(pet) {
  const r = pet.resist; if (!r) return { crit: 0, flat: 0, percent: 0, status: {} }; const [crit, flat, percent] = r.hurt.map(l => table.hurt[l][0]);
  return { crit, flat, percent, status: Object.fromEntries(r.ids.map((id, i) => [id, table.status[r.status[i]][0]])) };
}
/** PetResistanceInfo。开启状态：0 显示“此精灵无法开启抗性”，1 还没开（有开启按钮），2 已开启。 */
function write(w, pet) { const r = pet.resist; if (!r) return w.zero(10 * 4).u32(1, 0, 0, 0); return w.u32(...r.hurt.map(l => l << 16), ...r.ids.map((id, i) => id << 16 | r.status[i] << 8), 0, 2, r.red, r.green, 0); }
module.exports = { usable, open, upgrade, reset, swap, rates, write, OPEN, RED, GREEN, RESET_HURT, RESET_STATUS, REROLL, LOCK, KEEP, POOL };
