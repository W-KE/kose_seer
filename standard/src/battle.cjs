'use strict';
/**
 * 单打对战。伤害公式沿用经典赛尔号；目前支持的附加效果见 EFFECTS，其余效果会记入 missing，不会假装生效。
 * 双方各为 { userId, pets, active, stages }；电脑一方 userId 为 0。
 */
const P = require('./pets.cjs');
const stageRate = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 编号含义取自官方 effectInfo.xml。 */
const EFFECTS = {
  1: ({ self, damage, out }) => { const v = Math.min(Math.floor(damage / 2), self.stats[0] - self.pet.hp); self.pet.hp += v; out.gain += v; },
  4: ({ self, args, hit, roll }) => { if (hit && roll(args[1])) shift(self, args[0], args[2]); },
  5: ({ foe, args, hit, roll }) => { if (hit && roll(args[1])) shift(foe, args[0], args[2]); },
};
function shift(side, stat, n) { if (stat >= 0 && stat < 6) side.stages[stat] = clamp(side.stages[stat] + n, -6, 6); }
class Battle {
  constructor({ userId, bag, enemy, random = Math.random }) {
    this.random = random; this.missing = new Set(); this.round = 0; this.over = null;
    this.me = this.side(userId, bag, Math.max(0, bag.findIndex(p => p.hp > 0))); this.foe = this.side(0, [enemy], 0);
  }
  side(userId, pets, index) { const s = { userId, pets, stages: [0, 0, 0, 0, 0, 0] }; this.send(s, pets[index]); return s; }
  send(side, pet) { side.pet = pet; side.stats = P.statsOf(pet); side.stages = [0, 0, 0, 0, 0, 0]; }
  switchTo(catchTime) { const pet = this.me.pets.find(p => p.catchTime === catchTime); if (!pet || pet.hp <= 0 || pet === this.me.pet) return null; this.send(this.me, pet); return pet; }
  /** 我方技能不可用（没学过或 PP 为 0）时返回 null，不消耗回合。 */
  turn(moveId) {
    if (this.over || this.me.pet.hp <= 0) return null; let mine = null;
    if (moveId) { mine = this.me.pet.moves.find(m => m.id === moveId && m.pp > 0); if (!mine) return null; }
    const usable = this.foe.pet.moves.filter(m => m.pp > 0), theirs = usable[Math.floor(this.random() * usable.length)] || null;
    const speed = s => s.stats[5] * stageRate(s.stages[4]), order = [[this.me, this.foe, mine], [this.foe, this.me, theirs]], pr = m => m ? P.moves[m.id].priority : -99;
    const d = pr(mine) - pr(theirs) || speed(this.me) - speed(this.foe); if (d < 0 || d === 0 && this.random() < .5) order.reverse();
    this.round++; const acts = order.map(([a, b, m]) => this.act(a, b, m));
    acts.forEach((a, i) => { a.remain = order[i][0].pet.hp; }); // 每条结算都带行动结束后的最新体力
    if (this.foe.pet.hp <= 0) this.over = 'win'; else if (!this.me.pets.some(p => p.hp > 0)) this.over = 'lose';
    return acts;
  }
  act(self, foe, slot) {
    const out = { side: self, move: 0, damage: 0, gain: 0, crit: false, rate: 1, hit: false };
    if (!slot || self.pet.hp <= 0 || foe.pet.hp <= 0) return out;
    const m = P.moves[slot.id]; slot.pp--; out.move = slot.id;
    out.hit = m.mustHit || m.category === 4 || this.random() * 100 < m.accuracy * stageRate(self.stages[5]);
    if (out.hit && m.category !== 4 && m.power > 0) {
      const special = m.category === 2, atk = self.stats[special ? 3 : 1] * stageRate(self.stages[special ? 2 : 0]), def = foe.stats[special ? 4 : 2] * stageRate(foe.stages[special ? 3 : 1]);
      out.rate = P.typeRate(m.type, P.pets[foe.pet.id].type); out.crit = this.random() < m.crit / 16;
      const same = m.type === P.pets[self.pet.id].type ? 1.5 : 1, base = (self.pet.level * .4 + 2) * m.power * atk / def / 50 + 2;
      const value = out.rate === 0 ? 0 : Math.max(1, Math.floor(base * same * out.rate * (out.crit ? 2 : 1) * (217 + Math.floor(this.random() * 39)) / 255));
      out.damage = Math.min(value, foe.pet.hp); foe.pet.hp -= out.damage;
    }
    let p = 0; for (const id of m.effects) { const n = P.effects[id]?.args ?? 0, args = m.args.slice(p, p + n); p += n; const run = EFFECTS[id]; if (run) run({ self, foe, args, hit: out.hit, damage: out.damage, out, roll: v => this.random() * 100 < v }); else this.missing.add(id); }
    return out;
  }
  /** 经典捕捉公式；胶囊倍率由调用方给出。 */
  tryCatch(ball) { const p = this.foe.pet, max = this.foe.stats[0], rate = P.pets[p.id].catchRate; return rate > 0 && this.random() * 255 < (3 * max - 2 * p.hp) * rate * ball / (3 * max); }
  reward() { const e = this.foe.pet; return Math.max(1, Math.floor((P.pets[e.id].exp || 50) * e.level / 7)); }
}
module.exports = { Battle, EFFECTS };
