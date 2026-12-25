'use strict';
/** 精灵特性：编号、效果编号、参数都取自官方 PetEffectXMLInfo；几率和百分比以官方说明文字为准（pct），因为升星后的参数单位不统一。 */
const path = require('node:path'), P = require('./pets.cjs'), { generated } = require('./config.cjs');
/** 编号 → { eid, args, name, star 星级, pct, pool 特性重组能否抽到 } */
const traits = require(path.join(generated, 'traits.json'));
const MAX_STAR = 5, POOL = Object.keys(traits).filter(id => traits[id].pool).map(Number);
/** 同一特性的其他星级；没有就返回 0。 */
const atStar = (id, star) => { const { name } = traits[id]; return +(Object.keys(traits).find(k => traits[k].name === name && traits[k].star === star) || 0); };
const has = (side, ...eids) => { const t = side.trait; return t && eids.includes(t.eid) ? t : null; };
/** 会心、免爆：0 星是十六分之一，升星后参数以千分之一计。返回十六分之几。 */
const sixteenths = (t, base) => !t ? 0 : t.eid === base ? t.args[0] : t.args[0] * 16 / 1000;

/* —— 供对战调用。编号含义见官方表开头的注释；503 乱舞只影响群体对战，单打没有作用 —— */
const accuracy = (self, foe) => (has(self, 29)?.pct || 0) - (has(foe, 7)?.pct || 0);
const crit = (self, foe) => sixteenths(has(self, 30, 146), 30) - sixteenths(has(foe, 64, 150), 64);
/** 威力与伤害倍率：本系增伤、物理或特殊增伤、受到伤害减少。 */
function rate(self, foe, m) {
  const type = has(self, 28), kind = has(self, 65), guard = has(foe, 3); let r = 1;
  if (type && P.types.names[m.type]?.parts.includes(type.args[0])) r *= 1 + type.pct / 100;
  if (kind && kind.args[0] === m.category) r *= 1 + kind.pct / 100; return guard ? r * (1 - guard.pct / 100) : r;
}
/** 算出伤害后的增减；b 只用来掷几率。 */
function damage(b, self, foe, m, value) {
  if (value <= 0) return value; const extra = has(self, m.category === 1 ? 62 : 63), less = has(foe, 60), block = has(foe, 61, 149), kill = has(self, 32, 151);
  if (extra && b.roll(extra.pct)) value += extra.args[1]; if (kill && b.roll(kill.pct)) value = Math.max(value, foe.pet.hp);
  if (less && b.roll(less.pct)) value = Math.max(1, value - less.args[1]); return block && b.roll(block.pct) ? 0 : value;
}
/** 顽强：致死时余下几点体力。 */
function endure(b, foe, value) { const t = has(foe, 31, 147); return t && value >= foe.pet.hp && b.roll(t.pct) ? Math.max(0, foe.pet.hp - t.args[1]) : value; }
/** 造成伤害以后双方的触发。 */
function after(b, self, foe, m, value) {
  const physical = m.category === 1, hurt = has(self, physical ? 66 : 67), touch = physical && has(foe, 6), weaken = !physical && has(foe, 34), rise = has(foe, 35), bounce = has(foe, 699), drain = has(self, 700), revive = has(foe, 33, 148);
  if (drain) b.heal(self, value * drain.pct / 100); if (bounce && b.roll(bounce.pct)) b.lose(self, bounce.args[1]);
  if (touch && b.roll(touch.pct)) b.inflict(self, touch.args[0]); if (weaken && b.roll(weaken.pct)) b.shift(self, weaken.args[0], -1);
  if (foe.pet.hp <= 0) return; if (hurt && b.roll(hurt.pct)) b.inflict(foe, hurt.args[1]); if (rise && b.roll(rise.pct)) b.shift(foe, rise.args[0], 1);
  if (revive && foe.pet.hp * revive.args[0] <= foe.stats[0] && b.roll(revive.pct)) b.heal(foe, foe.stats[0]);
}
module.exports = { traits, POOL, MAX_STAR, atStar, accuracy, crit, rate, damage, endure, after };
