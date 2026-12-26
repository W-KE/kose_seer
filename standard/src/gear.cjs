'use strict';
/**
 * 服装的战斗加成。数值（加多少能力、命中、闪避）由官方装备表导出，见 tools/export-data.cjs 的 exportGear；套装的特殊效果按官方说明写在下面的 SUITS 里。
 * 套装要整套穿在身上才算；“仅限赛尔与赛尔间对战”的不导出，单人服用不上。能力加成对所有精灵生效，仓库里的也算（2021 年的实况里仓库面板显示的就是加过的）。
 */
const path = require('node:path'), P = require('./pets.cjs'), { generated } = require('./config.cjs'), { suits, parts } = require(path.join(generated, 'gear.json'));
const HALF = 50, QIANGU = 4237, crit = percent => percent * 16 / 100;
/**
 * dmg / take 造成 / 受到的攻击伤害加减百分之几，crit 致命一击加十六分之几，sure 必定致命一击，critDmg 致命一击伤害加百分之几，heal 恢复效果加百分之几，
 * acc 命中，dodge 闪避，hit 攻击命中后，round 回合结束，begin 回合开始，lead 首发登场时。值可以是函数，参数是 { b, self, foe, crit, first, memo }，memo 是这只精灵这次在场期间的记录。
 */
const SUITS = {
  356: { acc: 7 },
  365: { dmg: c => c.first ? 60 : 30 },
  371: { take: -10 },
  377: { dmg: 40, crit: 2 },
  389: { dmg: 30, crit: c => c.b.below(c.foe, HALF) ? 4 : 0 },
  392: { crit: crit(7) },
  /** 命中后让自己下回合的攻击伤害提升 15%～30%。 */
  400: { acc: 5, dmg: c => c.memo.boost?.round === c.b.round - 1 ? c.memo.boost.n : 0, hit: c => { c.memo.next = { round: c.b.round, n: c.b.between(15, 30) }; }, round: c => { c.memo.boost = c.memo.next; } },
  /** 第一次攻击 15%，以后每次多 5%，最多 30%。 */
  402: { dmg: c => Math.min(30, 15 + 5 * (c.memo.used || 0)), hit: c => { c.memo.used = (c.memo.used || 0) + 1; } },
  403: { hit: c => { const dead = c.self.pets.filter(p => p.hp <= 0).length; if (dead && c.b.roll(dead)) c.b.lose(c.foe, c.foe.pet.hp); } },
  411: { round: c => c.b.heal(c.self, 50) },
  413: { hit: c => { if (c.b.roll(1)) c.b.direct(c.foe, 2020); } },
  415: { acc: 5, crit: crit(5) },
  421: { crit: 1, critDmg: 15 },
  423: { acc: 4 },
  425: { hit: c => c.b.direct(c.foe, c.self.pet.id === QIANGU ? 240 : 120) },
  428: { take: c => c.b.below(c.self, HALF) || c.self.pet.hp * 2 === c.self.stats[0] ? 0 : -15 },
  430: { dmg: c => c.first ? 13 : 0 },
  437: { begin: c => { c.memo.low = c.b.below(c.self, HALF); }, heal: c => c.memo.low ? 30 : 15 },
  438: { crit: crit(14) },
  442: { begin: c => { c.memo.full = c.self.pet.hp >= c.self.stats[0]; }, dmg: c => c.memo.full ? 20 : 0, crit: c => c.memo.full ? 0 : 1 },
  /** 首发精灵 300 点护盾，第一次攻击必定致命一击。 */
  448: { dmg: 40, lead: c => { c.self.eff.shield = { hp: 300 }; c.memo.lead = true; }, sure: c => !!c.memo.lead, hit: c => { c.memo.lead = false; } },
  458: { dmg: c => c.crit ? 30 : 15 },
  465: { critDmg: 35, crit: 4 },
  474: { take: c => c.crit ? -20 : -10 },
  477: { dmg: 25, sure: c => c.b.below(c.foe, HALF) },
};
/** 希望坚守束腰：10% 的几率免疫致命伤害。 */
const PARTS = { 1300613: { endure: 10 } };
/** 穿着的里面凑齐的套装，和本身就有加成的单件。 */
function worn(player) { const on = new Set(player.clothes); return { suits: suits.filter(s => s.cloths.every(id => on.has(id))), parts: [...on].filter(id => parts[id]) }; }
/** 对一只精灵的能力加成：[固定值, 百分比]，顺序体、攻、防、特攻、特防、速。没有加成返回 null。 */
function bonus(list, id) {
  const out = [Array(6).fill(0), Array(6).fill(0)]; for (const g of list) if (!g.pets || g.pets.includes(id)) g.stats.forEach((n, i) => { out[g.percent ? 1 : 0][i] += n; }); return out.flat().some(Boolean) ? out : null;
}
/** 换装、得到新精灵后重算，写在 pet.gear 里给能力计算用；体力上限变多少，当前体力跟着变多少。 */
function refresh(player) {
  const w = worn(player), list = [...w.suits, ...w.parts.map(id => parts[id])];
  for (const pet of [...player.bag, ...player.reserve, ...player.storage]) { const next = bonus(list, pet.id); if (JSON.stringify(next) !== JSON.stringify(pet.gear || null)) P.keepHp(pet, () => { if (next) pet.gear = next; else delete pet.gear; }); }
}
/** 对战用的效果列表。 */
const effects = player => { const w = worn(player); return [...w.suits.map(s => SUITS[s.id]), ...w.parts.flatMap(id => [parts[id], PARTS[id]])].filter(Boolean); };

/* —— 供对战调用 —— */
const NOTHING = [], of = side => side.gear || NOTHING;
const sum = (side, key, c) => { let n = 0; for (const e of of(side)) { const v = e[key]; if (v) n += typeof v === 'function' ? v(c) : v; } return n; };
const ctx = (b, self, foe, more) => ({ b, self, foe, memo: self.memo, ...more });
const run = (name, b, side, more) => { for (const e of of(side)) e[name]?.(ctx(b, side, b.other(side), more)); };
const accuracy = (self, foe) => sum(self, 'acc') - sum(foe, 'dodge');
const critical = (b, self, foe) => sum(self, 'crit', ctx(b, self, foe)), sure = (b, self, foe) => of(self).some(e => e.sure?.(ctx(b, self, foe)));
const rate = (b, self, foe, hit) => (1 + sum(self, 'dmg', ctx(b, self, foe, hit)) / 100) * (hit.crit ? 1 + sum(self, 'critDmg') / 100 : 1) * (1 + sum(foe, 'take', ctx(b, foe, self, hit)) / 100);
const healing = (b, side) => 1 + sum(side, 'heal', ctx(b, side)) / 100;
const endure = (b, foe, value) => { const n = value >= foe.pet.hp && sum(foe, 'endure'); return n && b.roll(n) ? Math.max(0, foe.pet.hp - 1) : value; };
module.exports = { suits, parts, SUITS, worn, refresh, effects, run, accuracy, critical, sure, rate, healing, endure };
