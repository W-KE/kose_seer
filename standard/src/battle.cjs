'use strict';
/**
 * 单打对战。伤害公式沿用经典赛尔号；附加效果在 effects.cjs，还没做的效果会记入 missing，不会假装生效。
 * 双方各为 { userId, pets, pet, stats, stages, status 各异常剩余回合, eff 回合类效果 }；电脑一方 userId 为 0。
 */
const P = require('./pets.cjs'), Tonics = require('./tonics.cjs'), Traits = require('./traits.cjs'), Resist = require('./resist.cjs'), Marks = require('./marks.cjs'), Souls = require('./souls.cjs'), Gear = require('./gear.cjs'), { EFFECTS, effectOf, S, CONTROL, WEAKEN, LESSER, TURN_INTO, CURSE, HEX, BOUND, TINDER, CONFUSED, FAINT, BLEEDING, BLIND, DAZED, SILENT, STATUS_COUNT, FIRE } = require('./effects.cjs');
const stageRate = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const FAINT_RATE = [1, 1.25, 1.5, 2, 3.5, 6];
const pickOne = (b, list) => list[Math.floor(b.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const { plague, TRIO } = require('./effects-more.cjs')({ P, S, CONTROL, WEAKEN, LESSER });
class Battle {
  /** boss 是 bosses.json 里的一项：体力按表里的定，规则含义见 bosses.cjs。 */
  constructor({ userId, bag, enemy, boss = null, gear = null, random = Math.random }) {
    this.random = random; this.boss = boss; this.missing = new Set(); this.round = 0; this.over = null;
    this.me = this.side(userId, bag, Math.max(0, bag.findIndex(p => p.hp > 0))); this.foe = this.side(0, [enemy], 0);
    if (gear) { this.me.gear = gear; Gear.run('lead', this, this.me); }
    if (boss) { Object.assign(this.foe, { rules: boss.rules || {}, lives: boss.rules?.lives || 0, step: 0 }); this.foe.stats[0] = enemy.hp = boss.hp; if (boss.rules?.stages) this.foe.stages = [...boss.rules.stages]; }
  }
  side(userId, pets, index) { const s = { userId, pets, rules: {}, used: new Set(), later: [], taken: 0, loss: 0, gain: 0 }; this.send(s, pets[index]); return s; }
  /** 换上场：能力变化、异常和回合类效果都清空，再结算上一只留下的效果（59、67）。 */
  send(side, pet) {
    Object.assign(side, { pet, stats: P.statsOf(pet), stages: [0, 0, 0, 0, 0, 0], status: Array(STATUS_COUNT).fill(0), eff: {}, memo: {}, streak: null, bead: Tonics.bonus(pet), trait: Traits.traits[pet.trait] || null, book: Marks.book(pet), resist: Resist.rates(pet) }); const first = !side.used.has(pet); side.used.add(pet);
    side.bead.stats.forEach((n, i) => { side.stats[i] += n; });
    if (side.gift) { for (const i of side.gift) this.shift(side, i, 1); side.gift = null; }
    if (side.maxCut) { side.stats[0] = Math.max(1, side.stats[0] - Math.floor(side.stats[0] / side.maxCut)); pet.hp = Math.min(pet.hp, side.stats[0]); side.maxCut = 0; }
    if (side.nextCut) { side.stats[0] = Math.max(1, Math.floor(side.stats[0] * (1 - side.nextCut / 100))); pet.hp = Math.min(pet.hp, side.stats[0]); side.nextCut = 0; }
    Souls.enter(this, side, first);
    if (side.nextIll) { plague(this, side, TRIO, side.nextIll); side.nextIll = 0; } if (side.nextMute) { side.eff.mute = { mute: 100, uses: side.nextMute, bad: true }; side.nextMute = 0; }
    for (const f of side.later.splice(0)) f({ b: this, self: this.other(side), foe: side, first: true, damage: 0, streak: 0, id: 0 });
  }
  switchTo(catchTime) {
    const pet = this.me.pets.find(p => p.catchTime === catchTime); if (!pet || pet.hp <= 0 || pet === this.me.pet || this.me.eff.rooted && this.me.pet.hp > 0) return null;
    this.send(this.me, pet); this.me.switched = true; this.foe.status[S.LEECHING] = 0; return pet;
  }
  /** 对战道具，只能用在场上的精灵；返回实际回复的体力。之后由调用方结算对手的这一回合。 */
  useItem(item) {
    const s = this.me, before = s.pet.hp; if (this.over || before <= 0) return null;
    if (item.hp) s.pet.hp = Math.min(s.stats[0], before + item.hp);
    if (item.pp) for (const m of P.movesOf(s.pet)) m.pp = Math.min(P.maxPp(s.pet, m.id), m.pp + item.pp);
    if (item.regen) s.eff.flask = { turns: item.turns, round: (b, side) => b.heal(side, item.regen) };
    for (const i of item.cure || []) s.status[i] = 0;
    return s.pet.hp - before;
  }

  /* —— 供效果调用 —— */
  roll(percent) { return this.random() * 100 < percent; }
  between(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
  other(side) { return side === this.me ? this.foe : this.me; }
  /** 触发 side 身上持续效果的某个触发点。 */
  fire(name, side, info) { for (const e of Object.values(side.eff)) if (e[name] && e.since !== this.round) e[name](this, side, this.other(side), info); }
  /** 用掉一次按次数算的持续效果。 */
  spend(side, e) { if (e.uses !== undefined && --e.uses <= 0) for (const k of Object.keys(side.eff)) if (side.eff[k] === e) delete side.eff[k]; }
  /** 免疫类效果这次起不起作用；odds 是有几率或有条件的那种。 */
  holds(e) { return !!e && (!e.odds || this.roll(e.odds())); }
  /** 同上，挡住时扣掉一次按次数算的免疫。 */
  warded(side, e) { if (!this.holds(e)) return false; this.spend(side, e); return true; }
  shift(side, stat, n, mirrored = false) {
    if (!(stat >= 0 && stat < 6) || n < 0 && (this.warded(side, side.eff.noDrop) || side.rules.noDrop) || n > 0 && side.eff.noRise) return;
    side.stages[stat] = clamp(side.stages[stat] + n, -6, 6); const o = this.other(side); if (!mirrored && o?.eff?.e91) this.shift(o, stat, n, true);
  }
  heal(side, amount) {
    const ban = side.eff.noHeal; if (ban) { if (ban.punish && amount > 0) this.direct(side, Math.min(amount, side.stats[0]) * ban.punish, true); return; } const cut = side.eff.healCut; if (cut && amount > 0) { amount *= 1 - cut.part / 100; this.spend(side, cut); } if (side.gear && amount > 0) amount *= Gear.healing(this, side);
    const v = Math.min(Math.floor(amount), side.stats[0] - side.pet.hp); if (v > 0 && side.pet.hp > 0) { side.pet.hp += v; side.gain += v; this.fire('foeHealed', this.other(side)); }
  }
  /** 不经过防御的体力损失（反伤、中毒等），显示在这只精灵自己的结算里。 */
  lose(side, amount) { const v = Math.min(Math.floor(amount), side.pet.hp); if (v > 0) { side.pet.hp -= v; side.loss += v; } }
  /** 技能造成的固定伤害、百分比伤害，护罩和减伤对它有效；返回实际扣掉的体力。 */
  direct(side, amount, percent = false) {
    if (percent && side.rules.noPercent) return 0; for (const e of Object.values(side.eff)) if (e.soak) amount *= 1 - e.soak / 100;
    let v = Math.max(0, Math.floor(amount * (1 - side.resist[percent ? 'percent' : 'flat'] / 100))); const c = side.eff.cover; if (c) { const n = Math.min(v, c.hp); v -= n; if ((c.hp -= n) <= 0) { delete side.eff.cover; c.gone?.(this, side); } }
    const before = side.pet.hp; this.lose(side, v); return before - side.pet.hp;
  }
  /** force 用于一次附加几种异常；bounced 表示这是被反弹回来的。官方没写明回合数的异常按 1~3 回合。控制类异常若对方本回合已经行动过，从下回合起算。 */
  inflict(side, i, turns = this.between(1, 3), force = false, bounced = false) {
    const guard = side.eff.noStatus; if (this.warded(side, guard)) { if (guard.bounce && !bounced) this.inflict(this.other(side), i, turns, force, true); return false; }
    if (side.pet.hp <= 0 || side.status[i] > 0 || side.rules.immune === true || side.rules.immune?.includes(i) || i !== S.LEECHED && !force && [...CONTROL, ...WEAKEN, ...LESSER].some(x => side.status[x] > 0)) return false;
    if ((side !== this.actor || bounced) && this.resists(side, i)) return false;
    if (side.eff.soul?.brief) turns = 1; side.status[i] = turns + (CONTROL.includes(i) && side.acted ? 1 : 0); return true;
  }
  /** 异常抗性挡下了没有。只对别人造成的异常有效。 */
  resists(side, i) { const n = side.resist.status[i]; return n > 0 && this.roll(n); }
  /** 技能的定义，已算上刻印和宝石的改动。 */
  moveOf(side, id) { return side.book[id] || P.moves[id]; }
  typeOf(side) { return side.eff.type?.type ?? P.pets[side.pet.id].type; }
  typeParts(side) { return P.types.names[this.typeOf(side)]?.parts || []; }

  /** 体力低于百分之几。 */
  below(side, percent) { return side.pet.hp * 100 < side.stats[0] * percent; }

  /** 我方技能不可用（没学过或 PP 为 0）时返回 null，不消耗回合。moveId 为 0 表示这回合用在了换精灵、道具或捕捉上。 */
  turn(moveId) {
    if (this.over || this.me.pet.hp <= 0) return null; let mine = null;
    if (moveId) { mine = P.movesOf(this.me.pet).find(m => m.id === moveId && m.pp > 0); if (!mine) return null; }
    this.fire('begin', this.me); Gear.run('begin', this, this.me); const { rules } = this.foe, rush = rules.rush && this.below(this.foe, rules.rush); if (rules.freePp) for (const m of P.movesOf(this.foe.pet)) m.pp = P.moves[m.id].pp;
    const usable = P.movesOf(this.foe.pet).filter(m => m.pp > 0 && !(rush && P.moves[m.id].category === 4)), theirs = usable[Math.floor(this.random() * usable.length)] || null;
    this.me.wants = mine?.id; this.foe.wants = theirs?.id; const speed = s => s.stats[5] * stageRate(s.stages[4]), order = [[this.me, this.foe, mine], [this.foe, this.me, theirs]], ahead = (s, m) => this.moveOf(s, m.id).priority + this.priority(s, this.moveOf(s, m.id)) + (s.eff.haste ? 100 : 0) + (s.rules.priority || 0) + (rush && s === this.foe ? 100 : 0), slowed = s => s.status[BOUND] > 0 || Object.values(s.eff).some(e => e.noPrio), pr = (s, m) => !m ? -99 : slowed(s) ? Math.min(0, ahead(s, m)) : ahead(s, m);
    const d = pr(this.me, mine) - pr(this.foe, theirs) || speed(this.me) - speed(this.foe); if (d < 0 || d === 0 && this.random() < .5) order.reverse();
    this.actor = null; this.round++; for (const [s] of order) Object.assign(s, { first: s === order[0][0], slot: s === this.me ? mine : theirs, taken: 0, loss: 0, gain: 0, acted: false });
    const acts = order.map(([a, b, m], i) => { a.acted = true; return this.act(a, b, m, i === 0); });
    this.actor = null; this.endRound(order.map(o => o[0])); this.revive(this.foe);
    for (const a of acts) Object.assign(a, { remain: a.side.pet.hp, gain: a.side.gain, loss: a.side.loss }); // 每条结算都带整个回合结束后的体力
    this.me.switched = false; if (this.foe.pet.hp <= 0) this.over = 'win'; else if (!this.me.pets.some(p => p.hp > 0)) this.over = 'lose';
    return acts;
  }
  /** 技能自带的和持续效果给的先制。 */
  priority(s, m) {
    let n = 0; for (const [e, args] of this.effectsOf(m)) n += e.prio?.(this, s, this.other(s), args) || 0;
    for (const e of Object.values(s.eff)) if (e.prio && !(e.attackOnly && m.category === 4) && !(e.statusOnly && m.category !== 4)) n += e.prio; return n;
  }
  /** 技能的每个效果和它自己的参数。 */
  effectsOf(m) { let p = 0; return m.effects.map(id => { const n = P.effects[id]?.args ?? 0, args = m.args.slice(p, p + n); p += n; const e = effectOf(id, args); if (!e) this.missing.add(id); return [e || {}, args]; }); }
  /** 还有命的 BOSS 倒下后满体力复活，能力变化、异常和回合类效果清空。 */
  revive(s) { if (s.pet.hp > 0 || !(s.lives > 0)) return; s.lives--; s.pet.hp = s.stats[0]; s.gain += s.stats[0]; Object.assign(s, { status: Array(STATUS_COUNT).fill(0), stages: [0, 0, 0, 0, 0, 0], eff: {} }); }
  endRound(sides) {
    if (sides.every(s => s.pet.hp > 0)) for (const s of sides) {
      const other = s === this.me ? this.foe : this.me, part = s.stats[0] / 8;
      for (const i of WEAKEN) if (s.status[i]) this.lose(s, part);
      if (s.status[S.LEECHED]) { const before = s.pet.hp; this.lose(s, part); this.heal(other, before - s.pet.hp); }
      if (s.status[BLEEDING]) this.lose(s, 80); if (s.status[SILENT] || s.status[HEX.FLAME]) this.lose(s, part); if (s.status[CONFUSED] && this.roll(5)) this.lose(s, 50);
      if (s.eff.bleed) this.lose(s, s.eff.bleed.amount); this.fire('round', s); if (s.pet.hp > 0) Gear.run('round', this, s); if (s.rules.regen) this.heal(s, s.rules.regen);
    }
    for (const s of sides) {
      const ended = Object.keys(TURN_INTO).filter(i => s.status[i] === 1); s.status = s.status.map(n => Math.max(0, n - 1));
      if (s.status[BOUND] === 0 && s.bound) this.lose(s, s.stats[0] / 8); s.bound = s.status[BOUND] > 0; for (const i of ended) { const [to, down] = TURN_INTO[i]; this.inflict(s, to ?? pickOne(this, Object.values(HEX))); for (const k of down) this.shift(s, k, -1); }
      for (const [k, e] of Object.entries(s.eff)) if (e.turns !== undefined && --e.turns <= 0) { delete s.eff[k]; e.gone?.(this, s, this.other(s)); }
      s.past = [...s.stages];
    }
  }
  /** 出手，然后扣掉“下 N 次”的次数；这次出手才加上的不扣。 */
  act(self, foe, slot, first) {
    this.turnId = (this.turnId || 0) + 1; const held = [[self, ['attack', 'skill']], [foe, ['hit']]].flatMap(([s, on]) => Object.values(s.eff).filter(e => e.uses !== undefined && on.includes(e.on)).map(e => [s, e])), out = this.perform(self, foe, slot, first);
    if (out.move) for (const [s, e] of held) if (e.on === 'skill' || this.moveOf(self, out.move).category !== 4) this.spend(s, e); return out;
  }
  perform(self, foe, slot, first) {
    const out = { side: self, move: 0, damage: 0, crit: false, rate: 1, hit: false, times: 1 };
    if (!slot || slot.pp <= 0 || self.pet.hp <= 0 || foe.pet.hp <= 0 || CONTROL.some(i => self.status[i] > 0)) return out;
    this.actor = self; const m = this.moveOf(self, slot.id), attack = m.category !== 4; slot.pp = Math.max(0, slot.pp - (m.cost || 1)); for (const e of Object.values(foe.eff)) if (e.ppCost) slot.pp = Math.max(0, slot.pp - e.ppCost + 1); out.move = slot.id;
    const c = { b: this, self, foe, id: slot.id, m, first, power: m.power, mult: 1, flat: 0, plus: 0, crit: 0, times: 1, damage: 0, streak: self.streak?.id === slot.id ? self.streak.count : 0 };
    // 命中率 100 的属性技能不受命中等级影响
    const sure = attack ? self.eff.sureHit || m.category === 2 && self.eff.soul?.sureSpecial : m.accuracy >= 100; out.hit = m.mustHit || !(foe.eff.firstStrike && !first) && (!!sure || this.roll(m.accuracy * stageRate(self.stages[5]) * (attack && self.status[TINDER] ? .7 : 1) + Traits.accuracy(self, foe) + Gear.accuracy(self, foe)) && !(foe.eff.soul?.haze && this.roll(50)));
    if (out.hit && attack && !m.mustHit && foe.rules.dodge && this.roll(foe.rules.dodge)) out.hit = false;
    if (out.hit) out.hit = !this.foiled(self, foe, m, attack); const list = this.effectsOf(m);
    if (out.hit) this.fire('before', self); if (out.hit) for (const [e, args] of list) e.power?.(c, args);
    if (c.fail) out.hit = false;
    if (!out.hit) { self.streak = null; for (const [e, args] of list) { e.miss?.(c, args); e.invalid?.(c, args); } if (attack) this.fire('missed', foe); this.fire('foeUsed', foe, { m, value: 0, hit: false }); if (attack && m.type === this.nextType(foe)) foe.step++; return out; }
    self.streak = { id: slot.id, count: c.streak + 1 };
    if (attack) this.strike(c, out);
    if (!attack && (c.exact || c.flat) > 0) this.direct(foe, c.exact || c.flat); // 属性技能附加的伤害
    const ready = e => e.used && e.since !== this.round, due = new Map(Object.entries(self.eff).filter(([, e]) => ready(e)));
    if (attack && out.damage === 0) for (const [e, args] of list) e.invalid?.(c, args);
    for (const [e, args] of list) e.after?.(c, args);
    if (self.eff.regenPart) this.heal(self, self.stats[0] / self.eff.regenPart.part);
    if (self.eff.regen) this.heal(self, self.eff.regen.amount);
    const cast = { m, value: out.damage, crit: out.crit, hit: true };
    for (const [k, e] of Object.entries(self.eff)) if (ready(e)) due.set(k, e); // 这次出招重新加上的，旧的那份照样触发，但只触发一次
    for (const e of due.values()) if (self.pet.hp > 0) e.used(this, self, foe, cast); if (foe.pet.hp > 0) this.fire('foeUsed', foe, { m, value: out.damage, hit: true });
    return out;
  }
  /** 技能虽然瞄准了却落空：混乱、失明、失神、对方闪避、属性技能被封。 */
  foiled(self, foe, m, attack) {
    if (!attack) {
      if (foe.eff.soul?.seal?.(self)) return true;
      if (self.status[DAZED] && this.roll(50)) return true;
      for (const e of Object.values(self.eff)) if (e.mute) { this.spend(self, e); if (this.roll(e.mute)) return true; e.failed?.(this, self, foe); } return false;
    }
    for (const e of Object.values(self.eff)) if (e.noAttack && this.roll(e.noAttack)) return true;
    if (self.status[BLIND] && this.roll(50)) return true; if (m.mustHit) return false;
    if (self.status[CONFUSED] && this.roll(80)) return true; for (const e of Object.values(self.eff)) if (e.blind && this.roll(e.blind)) return true;
    let dodged = false; for (const e of Object.values(foe.eff)) if (e.dodge && (!e.kind || e.kind === m.category)) { this.spend(foe, e); dodged ||= this.roll(e.dodge); } return dodged;
  }
  /** 顺序破防的 BOSS 这一击只认哪个属性。 */
  nextType(side) { const o = side.rules.order; return o && o[side.step % o.length]; }
  /** 攻击技能：算伤害，经过对方的各种防护，再触发受击效果。 */
  strike(c, out) {
    const { self, foe, m } = c, special = m.category === 2, E = foe.eff, base = P.pets[self.pet.id]; let value = 0;
    out.times = c.times; out.rate = foe.rules.neutral ? 1 : P.typeRate(m.type, this.typeOf(foe)); if (c.bestRate) out.rate = Math.max(out.rate, P.typeRate(this.typeOf(foe), this.typeOf(self))); if (c.plain && out.rate > 0 && out.rate < 1) out.rate = 1;
    if (c.power > 0) {
      const a = special ? 3 : 1, d = special ? 4 : 2, rise = self.stages[special ? 2 : 0], up = c.steady ? Math.max(0, rise) : rise, raw = foe.stages[special ? 3 : 1], wall = c.invert ? -Math.abs(raw) : raw, soft = 1 - Math.max(0, c.soft || 0, ...Object.values(self.eff).map(e => e.pierce || 0)) / 100, atk = (c.borrow ? Math.max(foe.stats[1], foe.stats[3]) : (self.eff.copyAttack ? foe : self).stats[a]) * stageRate(E.e156 ? Math.min(0, up) : up), def = (E.copyDefence ? self : foe).stats[d] * stageRate(c.pierce || self.eff.e156 || self.eff.breach ? Math.min(0, wall) : wall) * soft;
      const plus = Object.values(self.eff).reduce((n, e) => n + (e.critPlus || 0), 0);
      out.crit = !!self.eff.sureCrit || Object.values(self.eff).some(e => e.sure && e.not !== c.id) || !!c.sureCrit || Gear.sure(this, self, foe) || self.rules.critBelow && this.below(self, self.rules.critBelow) || this.random() < (m.crit + c.crit + plus + (self.eff.crit ? 1 : 0) + self.bead.crit + Traits.crit(self, foe) + Gear.critical(this, self, foe)) / 16;
      let power = c.power; for (const e of Object.values(self.eff)) if (e.rate && e.type === m.type) power *= e.rate;
      if (self.status[S.BURN] && !c.ignoreBurn) power /= 2; power += c.plus;
      const same = m.type === this.typeOf(self) ? 1.5 : 1; let v = ((self.pet.level * .4 + 2) * power * atk / def / 50 + 2) * same * out.rate * (out.crit ? 2 * (c.critMult || 1) * (1 - foe.resist.crit / 100) : 1) * c.mult * (self.eff.attackRate?.rate ?? 1);
      v *= (E.foeRate?.rate ?? 1) * (1 - Math.max(self.bead.calm, foe.bead.calm) / 100) * (1 - foe.bead.guard / 100) * Traits.rate(self, foe, m) * Gear.rate(this, self, foe, { crit: out.crit, first: c.first }); if (E[special ? 'specialGuard' : 'physicalGuard']) v /= 2; if (E.fireGuard && m.type === FIRE) v /= 2;
      for (const e of Object.values(self.eff)) v *= e.boost ?? 1; for (const e of Object.values(E)) v *= e.take?.(m, c.id, e) ?? 1; if (foe.status[HEX.DOOM]) v *= 1.5; if (self.status[HEX.FRAIL]) v /= 2; v *= FAINT_RATE[Math.min(5, foe.status[FAINT])];
      for (let i = 0; i < c.times; i++) value += out.rate === 0 ? 0 : Math.max(1, Math.floor(v * (217 + Math.floor(this.random() * 39)) / 255));
    }
    c.wasCrit = out.crit; for (const e of Object.values(self.eff)) if (e.flat && e.not !== c.id) c.flat += e.flat;
    if (out.rate !== 0) { value += Math.floor(c.flat * (1 - foe.resist.flat / 100)); if (c.min) value = Math.max(value, c.min); } if (c.exact) value = c.exact; value = Traits.damage(this, self, foe, m, value);
    if (value > 0) for (const e of Object.values(E)) { if (value < e.floor) value = 0; if (e.minus) { value = Math.max(0, value - e.minus); this.spend(foe, e); } if (e.cap && !c.noCap) value = Math.min(value, e.cap); }
    if (!c.noWard && value > 0) { const w = Object.values(E).find(e => e.ward && this.roll(e.ward)); if (w?.mirror) this.direct(self, value * w.mirror, true); if (E.immune || w) value = 0; } if (value > 0 && Object.values(E).some(e => e.convert)) { this.heal(foe, value); value = 0; } if (value > 0 && out.crit && E.e692) { this.lose(self, value); value = 0; }
    if (foe.rules.order) { if (m.type === this.nextType(foe)) foe.step++; else value = 0; }
    if (value > 0 && E.block) { value = 0; if (--E.block.count <= 0) delete E.block; }
    if (value > 0 && E.shield && !c.noShield) { const n = Math.min(value, E.shield.hp); value -= n; if ((E.shield.hp -= n) <= 0) { const { gone } = E.shield; delete E.shield; gone?.(this, foe); } }
    if (value >= foe.pet.hp && (E.endure || c.spare)) { value = Math.max(0, foe.pet.hp - (E.endure?.left || 1)); E.endure?.saved?.(this, foe, self); } value = Gear.endure(this, foe, Traits.endure(this, foe, value));
    value = Math.min(value, foe.pet.hp); foe.pet.hp -= value; foe.taken += value; out.damage = c.damage = value;
    if (value <= 0) return; if (foe.pet.hp <= 0 && E.reborn) { delete E.reborn; foe.pet.hp = foe.stats[0]; foe.gain += foe.stats[0]; foe.status.fill(0); foe.stages = foe.stages.map(n => Math.max(0, n)); }
    foe.status[S.SLEEP] = 0; if (m.type === FIRE && foe.status[TINDER]) { foe.status[TINDER] = 0; this.inflict(foe, S.BURN); }
    if (self.eff.lifesteal) this.heal(self, value / self.eff.lifesteal.part);
    if (E.reflect) this.lose(self, value / E.reflect.part);
    const touch = foe.rules.thorns; if (!special && touch && this.roll(touch.chance) && !this.resists(self, touch.status)) this.inflict(self, touch.status, touch.turns);
    if (!special) for (const e of Object.values(E)) if (e.chance !== undefined && this.roll(e.chance) && !this.resists(self, e.status)) this.inflict(self, e.status);
    Traits.after(this, self, foe, m, value); if (foe.pet.hp > 0) Gear.run('hit', this, self); const info = { m, value, crit: out.crit };
    this.fire('struck', self, info); if (foe.pet.hp > 0) this.fire('hurt', foe, info); else this.fire('slain', foe, info);
  }

  /** 经典捕捉公式；胶囊倍率由调用方给出。 */
  tryCatch(ball) { const p = this.foe.pet, max = this.foe.stats[0], rate = P.pets[p.id].catchRate; return rate > 0 && this.random() * 255 < (3 * max - 2 * p.hp) * rate * ball / (3 * max); }
  reward() { if (this.boss) return this.boss.exp; const e = this.foe.pet; return Math.max(1, Math.floor((P.pets[e.id].exp || 50) * e.level / 7)); }
}
module.exports = { Battle, EFFECTS };
