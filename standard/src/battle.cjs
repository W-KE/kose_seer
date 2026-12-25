'use strict';
/**
 * 单打对战。伤害公式沿用经典赛尔号；附加效果在 effects.cjs，还没做的效果会记入 missing，不会假装生效。
 * 双方各为 { userId, pets, pet, stats, stages, status 各异常剩余回合, eff 回合类效果 }；电脑一方 userId 为 0。
 */
const P = require('./pets.cjs'), Tonics = require('./tonics.cjs'), Traits = require('./traits.cjs'), { EFFECTS, S, CONTROL, WEAKEN, STATUS_COUNT, FIRE } = require('./effects.cjs');
const stageRate = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
class Battle {
  /** boss 是 bosses.json 里的一项：体力按表里的定，规则含义见 bosses.cjs。 */
  constructor({ userId, bag, enemy, boss = null, random = Math.random }) {
    this.random = random; this.boss = boss; this.missing = new Set(); this.round = 0; this.over = null;
    this.me = this.side(userId, bag, Math.max(0, bag.findIndex(p => p.hp > 0))); this.foe = this.side(0, [enemy], 0);
    if (boss) { Object.assign(this.foe, { rules: boss.rules || {}, lives: boss.rules?.lives || 0, step: 0 }); this.foe.stats[0] = enemy.hp = boss.hp; if (boss.rules?.stages) this.foe.stages = [...boss.rules.stages]; }
  }
  side(userId, pets, index) { const s = { userId, pets, rules: {}, used: new Set(), taken: 0, loss: 0, gain: 0 }; this.send(s, pets[index]); return s; }
  /** 换上场：能力变化、异常和回合类效果都清空，再结算上一只留下的效果（59、67）。 */
  send(side, pet) {
    Object.assign(side, { pet, stats: P.statsOf(pet), stages: [0, 0, 0, 0, 0, 0], status: Array(STATUS_COUNT).fill(0), eff: {}, streak: null, bead: Tonics.bonus(pet), trait: Traits.traits[pet.trait] || null }); side.used.add(pet);
    side.bead.stats.forEach((n, i) => { side.stats[i] += n; });
    if (side.gift) { for (const i of side.gift) this.shift(side, i, 1); side.gift = null; }
    if (side.maxCut) { side.stats[0] = Math.max(1, side.stats[0] - Math.floor(side.stats[0] / side.maxCut)); pet.hp = Math.min(pet.hp, side.stats[0]); side.maxCut = 0; }
  }
  switchTo(catchTime) {
    const pet = this.me.pets.find(p => p.catchTime === catchTime); if (!pet || pet.hp <= 0 || pet === this.me.pet) return null;
    this.send(this.me, pet); this.foe.status[S.LEECHING] = 0; return pet;
  }
  /** 对战道具，只能用在场上的精灵；返回实际回复的体力。之后由调用方结算对手的这一回合。 */
  useItem(item) {
    const s = this.me, before = s.pet.hp; if (this.over || before <= 0) return null;
    if (item.hp) s.pet.hp = Math.min(s.stats[0], before + item.hp);
    if (item.pp) for (const m of s.pet.moves) m.pp = Math.min(P.moves[m.id].pp, m.pp + item.pp);
    for (const i of item.cure || []) s.status[i] = 0;
    return s.pet.hp - before;
  }

  /* —— 供效果调用 —— */
  roll(percent) { return this.random() * 100 < percent; }
  between(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
  shift(side, stat, n) { if (stat >= 0 && stat < 6 && !(n < 0 && (side.eff.noDrop || side.rules.noDrop))) side.stages[stat] = clamp(side.stages[stat] + n, -6, 6); }
  heal(side, amount) { const v = Math.min(Math.floor(amount), side.stats[0] - side.pet.hp); if (v > 0 && side.pet.hp > 0) { side.pet.hp += v; side.gain += v; } }
  /** 不经过防御的体力损失（反伤、中毒等），显示在这只精灵自己的结算里。 */
  lose(side, amount) { const v = Math.min(Math.floor(amount), side.pet.hp); if (v > 0) { side.pet.hp -= v; side.loss += v; } }
  /** 官方没写明回合数的异常按 1~3 回合。控制类异常若对方本回合已经行动过，从下回合起算。 */
  inflict(side, i, turns = this.between(1, 3)) {
    if (side.pet.hp <= 0 || side.eff.noStatus || side.rules.immune === true || side.rules.immune?.includes(i) || i !== S.LEECHED && [...CONTROL, ...WEAKEN].some(x => side.status[x] > 0)) return false;
    side.status[i] = turns + (CONTROL.includes(i) && side.acted ? 1 : 0); return true;
  }
  typeOf(side) { return side.eff.type?.type ?? P.pets[side.pet.id].type; }
  typeParts(side) { return P.types.names[this.typeOf(side)]?.parts || []; }

  /** 体力低于百分之几。 */
  below(side, percent) { return side.pet.hp * 100 < side.stats[0] * percent; }

  /** 我方技能不可用（没学过或 PP 为 0）时返回 null，不消耗回合。moveId 为 0 表示这回合用在了换精灵、道具或捕捉上。 */
  turn(moveId) {
    if (this.over || this.me.pet.hp <= 0) return null; let mine = null;
    if (moveId) { mine = this.me.pet.moves.find(m => m.id === moveId && m.pp > 0); if (!mine) return null; }
    const { rules } = this.foe, rush = rules.rush && this.below(this.foe, rules.rush); if (rules.freePp) for (const m of this.foe.pet.moves) m.pp = P.moves[m.id].pp;
    const usable = this.foe.pet.moves.filter(m => m.pp > 0 && !(rush && P.moves[m.id].category === 4)), theirs = usable[Math.floor(this.random() * usable.length)] || null;
    const speed = s => s.stats[5] * stageRate(s.stages[4]), order = [[this.me, this.foe, mine], [this.foe, this.me, theirs]], pr = (s, m) => m ? P.moves[m.id].priority + (s.eff.haste ? 100 : 0) + (s.rules.priority || 0) + (rush && s === this.foe ? 100 : 0) : -99;
    const d = pr(this.me, mine) - pr(this.foe, theirs) || speed(this.me) - speed(this.foe); if (d < 0 || d === 0 && this.random() < .5) order.reverse();
    this.round++; for (const [s] of order) Object.assign(s, { taken: 0, loss: 0, gain: 0, acted: false });
    const acts = order.map(([a, b, m], i) => { a.acted = true; return this.act(a, b, m, i === 0); });
    this.endRound(order.map(o => o[0])); this.revive(this.foe);
    for (const a of acts) Object.assign(a, { remain: a.side.pet.hp, gain: a.side.gain, loss: a.side.loss }); // 每条结算都带整个回合结束后的体力
    if (this.foe.pet.hp <= 0) this.over = 'win'; else if (!this.me.pets.some(p => p.hp > 0)) this.over = 'lose';
    return acts;
  }
  /** 还有命的 BOSS 倒下后满体力复活，能力变化、异常和回合类效果清空。 */
  revive(s) { if (s.pet.hp > 0 || !(s.lives > 0)) return; s.lives--; s.pet.hp = s.stats[0]; s.gain += s.stats[0]; Object.assign(s, { status: Array(STATUS_COUNT).fill(0), stages: [0, 0, 0, 0, 0, 0], eff: {} }); }
  endRound(sides) {
    if (sides.every(s => s.pet.hp > 0)) for (const s of sides) {
      const other = s === this.me ? this.foe : this.me, part = s.stats[0] / 8;
      for (const i of WEAKEN) if (s.status[i]) this.lose(s, part);
      if (s.status[S.LEECHED]) { const before = s.pet.hp; this.lose(s, part); this.heal(other, before - s.pet.hp); }
      if (s.eff.bleed) this.lose(s, s.eff.bleed.amount); if (s.rules.regen) this.heal(s, s.rules.regen);
    }
    for (const s of sides) {
      s.status = s.status.map(n => Math.max(0, n - 1));
      for (const [k, e] of Object.entries(s.eff)) if (e.turns !== undefined && --e.turns <= 0) delete s.eff[k];
    }
  }
  act(self, foe, slot, first) {
    const out = { side: self, move: 0, damage: 0, crit: false, rate: 1, hit: false, times: 1 };
    if (!slot || slot.pp <= 0 || self.pet.hp <= 0 || foe.pet.hp <= 0 || CONTROL.some(i => self.status[i] > 0)) return out;
    const m = P.moves[slot.id], attack = m.category !== 4; slot.pp--; out.move = slot.id;
    const c = { b: this, self, foe, id: slot.id, m, first, power: m.power, mult: 1, flat: 0, crit: 0, times: 1, damage: 0, streak: self.streak?.id === slot.id ? self.streak.count : 0 };
    // 命中率 100 的属性技能不受命中等级影响
    const sure = attack ? self.eff.sureHit : m.accuracy >= 100; out.hit = m.mustHit || !(foe.eff.firstStrike && !first) && (!!sure || this.roll(m.accuracy * stageRate(self.stages[5]) + Traits.accuracy(self, foe)));
    if (out.hit && attack && !m.mustHit && foe.rules.dodge && this.roll(foe.rules.dodge)) out.hit = false;
    let p = 0; const list = m.effects.map(id => { const n = P.effects[id]?.args ?? 0, args = m.args.slice(p, p + n); p += n; if (!EFFECTS[id]) this.missing.add(id); return [EFFECTS[id] || {}, args]; });
    if (out.hit) for (const [e, args] of list) e.power?.(c, args);
    if (c.fail) out.hit = false;
    if (!out.hit) { self.streak = null; if (attack && m.type === this.nextType(foe)) foe.step++; return out; }
    self.streak = { id: slot.id, count: c.streak + 1 };
    if (attack) this.strike(c, out);
    for (const [e, args] of list) e.after?.(c, args);
    if (self.eff.regenPart) this.heal(self, self.stats[0] / self.eff.regenPart.part);
    if (self.eff.regen) this.heal(self, self.eff.regen.amount);
    return out;
  }
  /** 顺序破防的 BOSS 这一击只认哪个属性。 */
  nextType(side) { const o = side.rules.order; return o && o[side.step % o.length]; }
  /** 攻击技能：算伤害，经过对方的各种防护，再触发受击效果。 */
  strike(c, out) {
    const { self, foe, m } = c, special = m.category === 2, E = foe.eff, base = P.pets[self.pet.id]; let value = 0;
    out.times = c.times; out.rate = foe.rules.neutral ? 1 : P.typeRate(m.type, this.typeOf(foe));
    if (c.power > 0) {
      const a = special ? 3 : 1, d = special ? 4 : 2, atk = (self.eff.copyAttack ? foe : self).stats[a] * stageRate(self.stages[special ? 2 : 0]), def = (E.copyDefence ? self : foe).stats[d] * stageRate(foe.stages[special ? 3 : 1]);
      out.crit = !!self.eff.sureCrit || self.rules.critBelow && this.below(self, self.rules.critBelow) || this.random() < (m.crit + c.crit + (self.eff.crit ? 1 : 0) + self.bead.crit + Traits.crit(self, foe)) / 16;
      let power = c.power; for (const e of Object.values(self.eff)) if (e.rate && e.type === m.type) power *= e.rate;
      if (self.status[S.BURN] && !c.ignoreBurn) power /= 2;
      const same = m.type === this.typeOf(self) ? 1.5 : 1; let v = ((self.pet.level * .4 + 2) * power * atk / def / 50 + 2) * same * out.rate * (out.crit ? 2 : 1) * c.mult * (self.eff.attackRate?.rate ?? 1);
      v *= (E.foeRate?.rate ?? 1) * (1 - Math.max(self.bead.calm, foe.bead.calm) / 100) * (1 - foe.bead.guard / 100) * Traits.rate(self, foe, m); if (E[special ? 'specialGuard' : 'physicalGuard']) v /= 2; if (E.fireGuard && m.type === FIRE) v /= 2;
      for (let i = 0; i < c.times; i++) value += out.rate === 0 ? 0 : Math.max(1, Math.floor(v * (217 + Math.floor(this.random() * 39)) / 255));
    }
    if (out.rate !== 0) value += c.flat; if (c.exact) value = c.exact; value = Traits.damage(this, self, foe, m, value);
    if (E.immune) value = 0; if (foe.rules.order) { if (m.type === this.nextType(foe)) foe.step++; else value = 0; }
    if (value > 0 && E.block) { value = 0; if (--E.block.count <= 0) delete E.block; }
    if (value > 0 && E.shield) { const n = Math.min(value, E.shield.hp); value -= n; if ((E.shield.hp -= n) <= 0) delete E.shield; }
    if (value >= foe.pet.hp && (E.endure || c.spare)) value = foe.pet.hp - 1; value = Traits.endure(this, foe, value);
    value = Math.min(value, foe.pet.hp); foe.pet.hp -= value; foe.taken += value; out.damage = c.damage = value;
    if (value <= 0) return;
    foe.status[S.SLEEP] = 0;
    if (self.eff.lifesteal) this.heal(self, value / self.eff.lifesteal.part);
    if (E.reflect) this.lose(self, value / E.reflect.part);
    const touch = foe.rules.thorns; if (!special && touch && this.roll(touch.chance)) this.inflict(self, touch.status, touch.turns);
    if (!special) for (const e of Object.values(E)) if (e.chance !== undefined && this.roll(e.chance)) this.inflict(self, e.status);
    Traits.after(this, self, foe, m, value);
  }

  /** 经典捕捉公式；胶囊倍率由调用方给出。 */
  tryCatch(ball) { const p = this.foe.pet, max = this.foe.stats[0], rate = P.pets[p.id].catchRate; return rate > 0 && this.random() * 255 < (3 * max - 2 * p.hp) * rate * ball / (3 * max); }
  reward() { if (this.boss) return this.boss.exp; const e = this.foe.pet; return Math.max(1, Math.floor((P.pets[e.id].exp || 50) * e.level / 7)); }
}
module.exports = { Battle, EFFECTS };
