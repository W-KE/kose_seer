'use strict';
/**
 * 单打对战。伤害公式沿用经典赛尔号；附加效果在 effects.cjs，还没做的效果会记入 missing，不会假装生效。
 * 双方各为 { userId, pets, pet, stats, stages, status 各异常剩余回合, eff 回合类效果 }；电脑一方 userId 为 0。
 */
const P = require('./pets.cjs'), Tonics = require('./tonics.cjs'), Traits = require('./traits.cjs'), Resist = require('./resist.cjs'), Marks = require('./marks.cjs'), Souls = require('./souls.cjs'), Gear = require('./gear.cjs'), { EFFECTS, effectOf, S, CONTROL, WEAKEN, LESSER, TURN_INTO, CURSE, HEX, BOUND, TINDER, CONFUSED, FAINT, BLEEDING, BLIND, DAZED, SILENT, STATUS_COUNT, FIRE, RARE, ATTACHED, ROOTS } = require('./effects.cjs');
const stageRate = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const FAINT_RATE = [1, 1.25, 1.5, 2, 3.5, 6];
const pickOne = (b, list) => list[Math.floor(b.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 能力等级，加上“视为额外 +1、-1”的持续效果（lifts：能力序号到级数）。 */
const stageOf = (s, i) => Object.values(s.eff).reduce((n, e) => n + (e.lifts?.[i] || 0), s.stages[i]), seen = (s, i) => clamp(stageOf(s, i), -6, 6);
const { plague, TRIO } = require('./effects-more.cjs')({ P, S, CONTROL, WEAKEN, LESSER, ATTACHED });
class Battle {
  /** boss 是 bosses.json 里的一项：体力按表里的定，规则含义见 bosses.cjs。 */
  constructor({ userId, bag, enemy, boss = null, gear = null, random = Math.random }) {
    this.random = random; this.boss = boss; this.missing = new Set(); this.prize = {}; this.deferred = []; this.phase = null; this.round = 0; this.over = null;
    this.me = this.side(userId, bag, Math.max(0, bag.findIndex(p => p.hp > 0))); this.foe = this.side(0, [enemy], 0);
    if (gear) { this.me.gear = gear; Gear.run('lead', this, this.me); }
    if (boss) { Object.assign(this.foe, { rules: boss.rules || {}, lives: boss.rules?.lives || 0, step: 0 }); this.foe.stats[0] = enemy.hp = boss.hp; if (boss.rules?.stages) this.foe.stages = [...boss.rules.stages]; if (boss.hooks) this.foe.eff.level = boss.hooks; if (boss.flatProof) this.foe.resist = { ...this.foe.resist, flat: 100 }; }
    if (boss?.lendHp) this.me.stats[0] = this.me.pet.hp = boss.lendHp;
    /** 对手接连上场的几只（boss.team），前一只倒下换下一只。 */
    this.forms = [...boss?.forms || []]; this.team = [...boss?.team || []]; this.foe.pets.push(...this.team.map(v => v.enemy)); this.changedFoe = false;
    Souls.arrive(this);
  }
  /** 换上对手的下一只。 */
  relieve() { const next = this.team.shift(); this.send(this.foe, next.enemy); this.foe.stats[0] = next.enemy.hp = next.hp; this.changedFoe = true; }
  side(userId, pets, index) { const s = { userId, pets, rules: {}, used: new Set(), later: [], taken: 0, loss: 0, gain: 0 }; this.send(s, pets[index]); return s; }
  /** 换上场：能力变化、异常和回合类效果都清空，再结算上一只留下的效果（59、67）。 */
  send(side, pet) {
    Souls.leave(side);
    side.prevStatus = side.status; Object.assign(side, { pet, stats: P.statsOf(pet), stages: [0, 0, 0, 0, 0, 0], status: Array(STATUS_COUNT).fill(0), eff: {}, memo: {}, streak: null, tally: new Map(), dead: false, did: 0, arrived: this.round, bead: Tonics.bonus(pet), trait: Traits.traits[pet.trait] || null, book: Marks.book(pet), resist: Resist.rates(pet) }); const first = !side.used.has(pet); side.used.add(pet); (side.outs ??= new Map()).set(pet, (side.outs.get(pet) || 0) + 1); if (side.muteTeam > this.round) side.eff.mute = { turns: side.muteTeam - this.round, bad: true, mute: 100 };
    side.bead.stats.forEach((n, i) => { side.stats[i] += n; });
    if (side.gift) { for (const i of side.gift) this.shift(side, i, 1); side.gift = null; }
    if (side.maxCut) { side.stats[0] = Math.max(1, side.stats[0] - Math.floor(side.stats[0] / side.maxCut)); pet.hp = Math.min(pet.hp, side.stats[0]); side.maxCut = 0; }
    if (side.nextCut) { side.stats[0] = Math.max(1, Math.floor(side.stats[0] * (1 - side.nextCut / 100))); pet.hp = Math.min(pet.hp, side.stats[0]); side.nextCut = 0; }
    Souls.enter(this, side, first);
    if (side.nextIll) { plague(this, side, TRIO, side.nextIll); side.nextIll = 0; } if (side.nextMute) { side.eff.mute = { mute: 100, uses: side.nextMute, bad: true }; side.nextMute = 0; }
    for (const f of side.later.splice(0)) f({ b: this, self: this.other(side), foe: side, first: true, damage: 0, streak: 0, id: 0 });
    if (this.foe) Souls.arrive(this);
    for (const f of side.heirs?.splice(0) || []) f({ b: this, self: side, foe: this.other(side), first: true, fresh: !this.swapping, damage: 0, streak: 0, id: 0 });
  }
  switchTo(catchTime) {
    const pet = this.me.pets.find(p => p.catchTime === catchTime); if (!pet || pet.hp <= 0 || pet === this.me.pet) return null; const awake = this.me.pet.hp > 0; if (awake && (this.me.eff.rooted || ROOTS.some(i => this.me.status[i] > 0))) return null;
    if (awake) this.fire('leave', this.me); this.swapping = awake; this.send(this.me, pet); this.swapping = false; if (awake) this.fire('foeSwitched', this.foe); this.me.switched = true; this.foe.status[S.LEECHING] = 0; if (pet.hp <= 0) pet.hp = 1; return pet; // 登场时的效果不会直接把它打倒
  }
  /** 对战道具，只能用在场上的精灵；返回实际回复的体力。之后由调用方结算对手的这一回合。 */
  useItem(item) {
    const s = this.me, before = s.pet.hp; if (this.over || before <= 0) return null;
    const sour = Object.values(s.eff).some(e => e.sour); if (item.hp) { if (sour) this.lose(s, item.hp); else s.pet.hp = Math.min(s.stats[0], before + item.hp); }
    if (item.pp) for (const m of P.movesOf(s.pet)) m.pp = Math.min(P.maxPp(s.pet, m.id), m.pp + item.pp);
    if (item.regen) s.eff.flask = { turns: item.turns, round: (b, side) => b.heal(side, item.regen) };
    for (const i of item.cure || []) s.status[i] = 0;
    return Math.max(0, s.pet.hp - before);
  }

  /* —— 供效果调用 —— */
  roll(percent) { return this.random() * 100 < percent; }
  between(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
  other(side) { return side === this.me ? this.foe : this.me; }
  /** 触发 side 身上持续效果的某个触发点。 */
  fire(name, side, info) { for (const e of Object.values(side.eff)) if (e[name] && e.since !== this.round) e[name](this, side, this.other(side), info); }
  /** 有条件的持续效果，按眼下的情形决定数值算不算数。 */
  refresh() { for (const s of [this.me, this.foe]) for (const e of Object.values(s.eff)) e.tune?.(this, s, this.other(s)); for (const s of [this.me, this.foe]) for (const e of Object.values(s.eff)) if (e.when) { const on = e.when(this, s, this.other(s)); for (const k of Object.keys(e.live)) e[k] = on ? e.live[k] : undefined; } }
  /** 用掉一次按次数算的持续效果。 */
  spend(side, e) { if (e.uses !== undefined && --e.uses <= 0) for (const k of Object.keys(side.eff)) if (side.eff[k] === e) delete side.eff[k]; }
  /** 免疫类效果这次起不起作用；odds 是有几率或有条件的那种。 */
  holds(e) { return !!e && (!e.odds || this.roll(e.odds())); }
  /** 同上，挡住时扣掉一次按次数算的免疫。 */
  warded(side, e) { if (!this.holds(e)) return false; this.spend(side, e); return true; }
  shift(side, stat, n, mirrored = false) {
    if (!(stat >= 0 && stat < 6) || n < 0 && (this.warded(side, side.eff.noDrop) || side.rules.noDrop) || n > 0 && (side.eff.noRise || side.stages[stat] >= 0 && Object.values(side.eff).some(e => e.ceil?.includes(stat)))) return;
    side.stages[stat] = clamp(side.stages[stat] + n, -6, 6); const o = this.other(side); if (!mirrored && o?.eff?.e91) this.shift(o, stat, n, true);
  }
  heal(side, amount) {
    const ban = side.eff.noHeal; if (ban) { if (ban.punish && amount > 0) this.direct(side, Math.min(amount, side.stats[0]) * ban.punish, true); return; } const cut = side.eff.healCut; if (cut && amount > 0) { amount *= 1 - cut.part / 100; this.spend(side, cut); } if (side.gear && amount > 0) amount *= Gear.healing(this, side);
    if (amount > 0) { if (side.status[RARE.REDEEM] > 0) amount *= 1.3; for (const e of Object.values(side.eff)) if (e.healUp !== undefined) amount *= Math.max(0, 1 + e.healUp / 100); }
    const v = Math.min(Math.floor(amount), side.stats[0] - side.pet.hp); if (v > 0 && side.pet.hp > 0) { side.pet.hp += v; side.gain += v; this.fire('foeHealed', this.other(side), { value: v }); }
  }
  /** 不经过防御的体力损失（反伤、中毒等），显示在这只精灵自己的结算里。 */
  lose(side, amount) { const v = Math.min(Math.floor(amount), side.pet.hp); if (v > 0) { side.pet.hp -= v; side.loss += v; } }
  /** 技能造成的固定伤害、百分比伤害，护罩和减伤对它有效；返回实际扣掉的体力。 */
  direct(side, amount, percent = false) {
    if (percent && side.rules.noPercent || side.rules.onlyTypes) return 0; if (side.rules.shrink) amount *= side.rules.shrink; const from = this.other(side); if (from.status[RARE.SUBMIT] > 0) return 0; if (from.status[RARE.STARWISE] > 0) amount *= 1.3;
    for (const e of Object.values(from.eff)) if (e.push) amount *= Math.max(0, 1 + e.push / 100);
    if (amount > 0) for (const e of Object.values(side.eff)) if (e.soak && (!e.soakOn || e.soakOn === (percent ? 'percent' : 'flat'))) {
      const cut = amount * Math.min(100, e.soak) / 100; amount -= cut; if (e.soakTo === 'heal') this.heal(side, cut); else if (e.soakTo === 'cover') side.eff.cover = { ...side.eff.cover, hp: (side.eff.cover?.hp || 0) + Math.floor(Math.min(cut, e.top || Infinity)) }; e.onSoak?.(this, side, from, cut); if (e.on === 'soak') this.spend(side, e);
    }
    for (const e of Object.values(side.eff)) if (e.soakCap) amount = Math.min(amount, e.soakCap);
    let v = Math.max(0, Math.floor(amount * (1 - side.resist[percent ? 'percent' : 'flat'] / 100))); const c = side.eff.cover; if (c) { const n = Math.min(v, c.hp); v -= n; if ((c.hp -= n) <= 0) { delete side.eff.cover; c.gone?.(this, side); } }
    const before = side.pet.hp; this.lose(side, v); const real = before - side.pet.hp; if (real > 0 && !this.echo) { this.echo = true; this.fire('soaked', side, { value: real, percent }); this.echo = false; } return real;
  }
  /** force 用于一次附加几种异常；bounced 表示这是被反弹回来的。官方没写明回合数的异常按 1~3 回合。控制类异常若对方本回合已经行动过，从下回合起算。 */
  inflict(side, i, turns = this.between(1, 3), force = false, bounced = false) {
    const guard = side.eff.noStatus; if (side.status[RARE.STUCK] > 0 && CONTROL.includes(i)) return false;
    if (guard && (!guard.only || guard.only.includes(i)) && !guard.except?.includes(i) && this.warded(side, guard)) { guard.safe?.(this, side, this.other(side), i); if (guard.bounce && !bounced) this.inflict(this.other(side), i, turns, force, true); return false; }
    if (side.pet.hp <= 0 || side.status[i] > 0 || side.rules.immune === true || side.rules.immune?.includes(i) || i !== S.LEECHED && !force && !ATTACHED.includes(i) && [...CONTROL, ...WEAKEN, ...LESSER].some(x => side.status[x] > 0)) return false;
    if ((side !== this.actor || bounced) && this.resists(side, i)) return false;
    if (Object.values(side.eff).some(e => e.brief)) turns = 1; side.status[i] = turns + (CONTROL.includes(i) && side.acted ? 1 : 0); this.fire('afflicted', side); return true;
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
    this.phase = 'begin'; this.me.wants = mine?.id; this.refresh(); for (const s of [this.me, this.foe]) { s.dawn = s.pet.hp; s.did = 0; s.slot = null; } this.fire('begin', this.me); this.fire('begin', this.foe); Gear.run('begin', this, this.me); this.phase = null; this.refresh(); const { rules } = this.foe, rush = rules.rush && this.below(this.foe, rules.rush); if (rules.freePp) for (const m of P.movesOf(this.foe.pet)) m.pp = P.moves[m.id].pp;
    const usable = P.movesOf(this.foe.pet).filter(m => m.pp > 0 && !(rush && P.moves[m.id].category === 4)), theirs = usable[Math.floor(this.random() * usable.length)] || null;
    this.me.wants = mine?.id; this.foe.wants = theirs?.id; this.fire('picked', this.me); this.fire('picked', this.foe); const speed = s => s.stats[5] * stageRate(Object.values(this.other(s).eff).some(e => e.ignoreRise) ? Math.min(0, seen(s, 4)) : seen(s, 4)), order = [[this.me, this.foe, mine], [this.foe, this.me, theirs]], ahead = (s, m) => this.moveOf(s, m.id).priority + this.priority(s, this.moveOf(s, m.id)) + (s.eff.haste ? 100 : 0) + (s.status[RARE.OVERCLOCK] > 0 ? 1 : 0) + (s.rules.priority || 0) + (rush && s === this.foe ? 100 : 0), slowed = s => s.status[BOUND] > 0 || Object.values(s.eff).some(e => e.noPrio), has = (s, m, k) => !!m && this.effectsOf(this.moveOf(s, m.id)).some(([e]) => e[k]);
    for (const s of [this.me, this.foe]) { s.before = s.ahead; s.ahead = 0; }
    const pr = (s, m) => { if (!m) return -99; let v = s.ahead = ahead(s, m); const [rival, theirs2] = s === this.me ? [this.foe, theirs] : [this.me, mine]; if (slowed(s) || has(rival, theirs2, 'dull')) v = Math.min(0, v); for (const e of Object.values(rival.eff)) if (e.foePrioCap !== undefined) v = s.ahead = Math.min(v, e.foePrioCap); return has(s, m, 'bold') ? Math.max(0, v) : v; };
    let va = pr(this.me, mine), vb = pr(this.foe, theirs); if (Object.values(this.me.eff).some(e => e.foeUnder) && vb > va) vb = this.foe.ahead = va; if (Object.values(this.foe.eff).some(e => e.foeUnder) && va > vb) va = this.me.ahead = vb; const d = va - vb || speed(this.me) - speed(this.foe); if (d < 0 || d === 0 && this.random() < .5) order.reverse();
    this.actor = null; this.round++; for (const [s] of order) Object.assign(s, { blocked: 0, first: s === order[0][0], slot: s === this.me ? mine : theirs, taken: 0, loss: 0, gain: 0, acted: false });
    const acts = order.map(([a, b, m], i) => { a.acted = true; return this.act(a, b, m, i === 0); });
    this.actor = null; this.endRound(order.map(o => o[0])); this.mend(this.foe); this.revive(this.foe);
    for (const a of acts) Object.assign(a, { remain: a.side.pet.hp, gain: a.side.gain, loss: a.side.loss }); // 每条结算都带整个回合结束后的体力
    this.changedFoe = false; if (this.foe.pet.hp <= 0 && this.team.length && this.me.pets.some(p => p.hp > 0)) this.relieve(); this.me.switched = false; if (this.foe.pet.hp <= 0) this.over = 'win'; else if (!this.me.pets.some(p => p.hp > 0)) this.over = 'lose'; else if (this.boss?.limit && this.round >= this.boss.limit) { this.over = this.boss.hold ? 'win' : 'lose'; this.late = true; this.held = !!this.boss.hold; /* 坚持到最后就算过关 */ } if (this.over === 'win') this.final = { ...this.finish, full: this.me.pet.hp >= this.me.stats[0], raised: this.me.stages.some(n => n > 0) }; if (this.over && this.me.soul) this.me.pet.hp = Math.min(this.me.pet.hp, P.statsOf(this.me.pet)[0]); // 对战里临时涨的体力上限不带出去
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
  revive(s) {
    if (s.pet.hp > 0 || !(s.lives > 0)) return; s.lives--; const form = this.forms.shift(); if (form) { s.rules = form.rules; s.stats[0] = form.hp; s.mended = false; }
    s.pet.hp = s.stats[0]; s.gain += s.stats[0]; if (form || s.rules.refill) for (const m of P.movesOf(s.pet)) m.pp = P.maxPp(s.pet, m.id); Object.assign(s, { dead: false, status: Array(STATUS_COUNT).fill(0), stages: [...form && s.rules.stages || [0, 0, 0, 0, 0, 0]], eff: s.eff.level ? { level: s.eff.level } : {} });
  }
  /** 体力掉到一定值以下回满，一条命只有一次。 */
  mend(s) { if (s.mended || !(s.pet.hp > 0 && s.pet.hp < s.rules.mend)) return; s.mended = true; s.gain += s.stats[0] - s.pet.hp; s.pet.hp = s.stats[0]; }
  endRound(sides) {
    this.phase = 'round'; this.refresh();
    if (sides.every(s => s.pet.hp > 0)) for (const s of sides) {
      const other = s === this.me ? this.foe : this.me, part = s.stats[0] / 8;
      for (const i of WEAKEN) if (s.status[i]) this.lose(s, part);
      if (s.status[S.LEECHED]) { const before = s.pet.hp; this.lose(s, part); this.heal(other, before - s.pet.hp); }
      if (s.status[BLEEDING]) this.lose(s, 80); if (s.status[SILENT] || s.status[HEX.FLAME]) this.lose(s, part); if (s.status[CONFUSED] && this.roll(5)) this.lose(s, 50);
      if (s.status[RARE.STARGIFT]) for (const x of P.movesOf(s.pet)) x.pp = Math.max(x.pp, Math.min(P.maxPp(s.pet, x.id), x.pp + 2)); if (s.status[RARE.STARWISE]) this.heal(s, s.stats[0] / 4); if (s.status[RARE.REDEEM]) s.status = s.status.map((n, i) => n > 0 && !ROOTS.includes(i) && i !== RARE.REDEEM ? n + 1 : n);
      if (s.eff.bleed) this.lose(s, s.eff.bleed.amount); this.fire('round', s); if (s.pet.hp > 0) Gear.run('round', this, s); if (s.rules.regen) this.heal(s, s.rules.regen); if (s.rules.restore && s.pet.hp > 0 && s.pet.hp < s.rules.restore) this.heal(s, s.stats[0]);
    }
    for (const s of sides) if (s.pet.hp <= 0 && !s.dead) { s.dead = true; this.fire('dead', s); if (this.other(s).pet.hp > 0) this.fire('kill', this.other(s)); if (s.pet.hp > 0) s.dead = false; }
    for (const s of sides) {
      const ended = Object.keys(TURN_INTO).filter(i => s.status[i] === 1); s.status = s.status.map(n => Math.max(0, n - 1));
      if (s.status[BOUND] === 0 && s.bound) this.lose(s, s.stats[0] / 8); s.bound = s.status[BOUND] > 0; for (const i of ended) { const [to, down, turns] = TURN_INTO[i]; this.inflict(s, to ?? pickOne(this, Object.values(HEX)), turns); for (const k of down) this.shift(s, k, -1); }
      for (const [k, e] of Object.entries(s.eff)) if (e.turns !== undefined && --e.turns <= 0) { delete s.eff[k]; e.gone?.(this, s, this.other(s)); }
      s.past = [...s.stages]; s.last = { taken: s.taken, did: s.did, move: s.slot?.id }; s.sick = s.status.some((n, i) => n > 0 && i !== S.LEECHING && i !== RARE.WARD); for (const e of Object.values(s.eff)) if (e.ceil) for (const i of e.ceil) s.stages[i] = Math.min(0, s.stages[i]);
    }
    this.phase = 'enter'; for (const f of this.deferred.splice(0)) f(); this.phase = null;
  }
  /** 出手，然后扣掉“下 N 次”的次数；这次出手才加上的不扣。 */
  act(self, foe, slot, first) {
    this.turnId = (this.turnId || 0) + 1; const held = [[self, ['attack', 'skill']], [foe, ['hit']]].flatMap(([s, on]) => Object.values(s.eff).filter(e => e.uses !== undefined && on.includes(e.on)).map(e => [s, e])), out = this.perform(self, foe, slot, first);
    if (out.move && self === this.me) this.finish = foe.pet.hp <= 0 ? { m: this.moveOf(self, out.move), crit: out.crit } : null; // 打倒对手的那一击
    if (out.move) for (const [s, e] of held) if (e.on === 'skill' || this.moveOf(self, out.move).category !== 4) this.spend(s, e); return out;
  }
  perform(self, foe, slot, first) {
    const out = { side: self, move: 0, damage: 0, crit: false, rate: 1, hit: false, times: 1 };
    if (!slot || slot.pp <= 0 || self.pet.hp <= 0 || foe.pet.hp <= 0 || CONTROL.some(i => self.status[i] > 0)) return out;
    this.actor = self; this.refresh(); let m = this.moveOf(self, slot.id); const attack = m.category !== 4, own = Object.values(self.eff), list = own.some(e => e.plainSkill || e.plainAttack && attack) ? [] : this.effectsOf(m); if (self.status[RARE.OVERCLOCK] > 0) slot.pp = Math.max(slot.pp, P.maxPp(self.pet, slot.id));
    if (!m.mustHit && (own.some(e => e.sureAim && !(e.aimKind && e.aimKind !== m.category) && !(e.attackOnly && !attack) && !(e.statusOnly && attack) && !(e.aimFirst && !first)) || list.some(([e, a]) => e.aim?.(this, self, foe, a)))) m = { ...m, mustHit: true };
    if (!own.some(e => e.freePp || e.freeOdds && this.roll(e.freeOdds)) && !list.some(([e, a]) => e.free?.(this, self, foe, a))) slot.pp = Math.max(0, slot.pp - (m.cost || 1)); for (const e of Object.values(foe.eff)) if (e.ppCost) slot.pp = Math.max(0, slot.pp - e.ppCost + 1); for (const e of Object.values(self.eff)) if (e.ppTimes) slot.pp = Math.max(0, slot.pp - e.ppTimes + 1); out.move = slot.id;
    const c = { b: this, self, foe, id: slot.id, m, first, power: m.power, mult: 1, flat: 0, plus: 0, crit: 0, times: 1, damage: 0, streak: self.streak?.id === slot.id ? self.streak.count : 0 };
    if (attack) for (const e of own) { if (e.addPower) c.power += e.addPower; if (e.burnPp) { c.mult *= 1 + slot.pp * e.burnPp / 100; slot.pp = 0; } }
    // 命中率 100 的属性技能不受命中等级影响
    const sure = attack ? self.eff.sureHit || m.category === 2 && self.eff.soul?.sureSpecial : m.accuracy >= 100; out.hit = m.mustHit || !(foe.eff.firstStrike && !first) && (!!sure || this.roll(m.accuracy * stageRate(seen(self, 5)) * (attack && self.status[TINDER] ? .7 : 1) + Traits.accuracy(self, foe) + Gear.accuracy(self, foe)) && !(foe.eff.soul?.haze && this.roll(50)));
    if (attack && !m.mustHit && foe.rules.mustHitOnly) out.hit = false;
    if (out.hit && attack && !m.mustHit && foe.rules.dodge && this.roll(foe.rules.dodge)) out.hit = false;
    if (out.hit) out.hit = !this.foiled(self, foe, m, attack);
    if (out.hit) { this.fire('before', self, { m, hit: true }); this.fire('foeBefore', foe, { m, hit: true }); this.refresh(); for (const [e, args] of list) e.power?.(c, args, this); }
    if (c.fail) out.hit = false;
    const lost = () => { self.streak = null; for (const [e, args] of list) { e.miss?.(c, args); e.invalid?.(c, args); } if (attack) this.fire('missed', foe); this.fire('dud', self); this.fire('foeUsed', foe, { m, value: 0, hit: false }); if (attack && m.type === this.nextType(foe)) foe.step++; return out; };
    if (!out.hit) return lost();
    self.streak = { id: slot.id, count: c.streak + 1 };
    if (attack) for (const e of Object.values(self.eff)) if (e.combo) c.times *= e.combo;
    if (attack) this.strike(c, out); if (c.bite && foe.pet.hp > 0) this.lose(foe, c.bite); if (c.back) this.heal(self, c.damage); if (c.voided) { out.hit = false; return lost(); }
    if (!attack && (c.exact || c.flat) > 0) this.direct(foe, c.exact || c.flat); // 属性技能附加的伤害
    const ready = e => e.used && e.since !== this.round, due = new Map(Object.entries(self.eff).filter(([, e]) => ready(e)));
    if (attack && out.damage === 0) for (const [e, args] of list) e.invalid?.(c, args);
    for (const [e, args] of list) e.after?.(c, args, this); out.damage += c.extra || 0;
    if (self.eff.regenPart) this.heal(self, self.stats[0] / self.eff.regenPart.part);
    if (self.eff.regen) this.heal(self, self.eff.regen.amount);
    const cast = { m, value: out.damage, crit: out.crit, hit: true };
    for (const [k, e] of Object.entries(self.eff)) if (ready(e)) due.set(k, e); // 这次出招重新加上的，旧的那份照样触发，但只触发一次
    for (const e of due.values()) if (self.pet.hp > 0) e.used(this, self, foe, cast); if (foe.pet.hp > 0) this.fire('foeUsed', foe, { m, value: out.damage, hit: true });
    return out;
  }
  /** 技能虽然瞄准了却落空：混乱、失明、失神、对方闪避、属性技能被封。 */
  foiled(self, foe, m, attack) {
    if (Object.values(self.eff).some(e => e.banned?.includes(self.slot?.id))) return true;
    for (const [k, e] of Object.entries(self.eff)) if (e.noPrioSkill?.includes(self.ahead)) { if (--e.left <= 0) delete self.eff[k]; return true; }
    if (!attack) {
      if (foe.eff.soul?.seal?.(self) || foe.eff.level?.seal?.(self)) return true;
      if (self.status[DAZED] && this.roll(50)) return true;
      for (const e of Object.values(self.eff)) if (e.mute) { this.spend(self, e); if (this.roll(e.mute)) return true; e.failed?.(this, self, foe); } return false;
    }
    for (const e of Object.values(self.eff)) if (e.noAttack && (!e.kinds || e.kinds.includes(m.type)) && !(e.maxPower && m.power >= e.maxPower) && !(e.minPower && m.power <= e.minPower) && this.roll(e.noAttack)) return true;
    if (self.status[BLIND] && this.roll(50)) return true; if (m.mustHit) return false;
    if (self.status[CONFUSED] && this.roll(80)) return true; for (const e of Object.values(self.eff)) if (e.blind && this.roll(e.blind)) return true;
    let dodged = false; for (const e of Object.values(foe.eff)) if (e.dodge && (!e.kind || e.kind === m.category)) { this.spend(foe, e); if (this.roll(e.dodge)) { dodged = true; e.saved = this.turnId; } } return dodged;
  }
  /** 顺序破防的 BOSS 这一击只认哪个属性。 */
  nextType(side) { const o = side.rules.order; return o && o[side.step % o.length]; }
  /** 攻击技能：算伤害，经过对方的各种防护，再触发受击效果。 */
  strike(c, out) {
    const { self, foe, m } = c, special = m.category === 2, E = foe.eff, base = P.pets[self.pet.id]; let value = 0;
    out.times = c.times; out.rate = foe.rules.neutral ? 1 : self.eff.flipType || E.flipType ? P.typeRate(this.typeOf(foe), m.type) : P.typeRate(m.type, this.typeOf(foe)); if (c.bestRate) out.rate = Math.max(out.rate, P.typeRate(this.typeOf(foe), this.typeOf(self))); if ((c.plain || Object.values(self.eff).some(e => e.plainRate)) && out.rate > 0 && out.rate < 1) out.rate = 1; for (const e of Object.values(E)) if (e.rateCap) out.rate = Math.min(out.rate, e.rateCap);
    if (c.power > 0) {
      const a = special ? 3 : 1, d = special ? 4 : 2, held = seen(self, special ? 2 : 0), rise = c.brave ? Math.abs(held) : held, up = c.steady ? Math.max(0, rise) : rise, raw = seen(foe, special ? 3 : 1), wall = c.invert || Object.values(self.eff).some(e => e.invert) ? -Math.abs(raw) : raw, soft = 1 - Math.max(0, c.soft || 0, ...Object.values(self.eff).map(e => e.pierce || 0)) / 100, atk = ((c.borrow ? Math.max(foe.stats[1], foe.stats[3]) : c.best || Object.values(self.eff).some(e => e.peak) ? Math.max(self.stats[1], self.stats[3]) : c.both ? self.stats[1] + self.stats[3] : (self.eff.copyAttack ? foe : self).stats[a]) + (c.add || 0)) * stageRate(Math.min(6, (E.e156 ? Math.min(0, up) : up) + (c.lift || 0))), def = (Object.values(self.eff).some(e => e.softest) ? Math.min(self.stats[2], self.stats[4]) : (E.copyDefence ? self : foe).stats[d]) * stageRate(c.pierce || self.eff.e156 || self.eff.breach || Object.values(self.eff).some(e => e.maybeBreach && this.roll(e.maybeBreach)) ? Math.min(0, wall) : wall) * soft;
      const plus = Object.values(self.eff).reduce((n, e) => n + (e.critPlus || 0), 0);
      out.crit = !!self.eff.sureCrit || Object.values(E).some(e => e.openCrit) || Object.values(self.eff).some(e => e.critOdds && this.roll(e.critOdds)) || Object.values(self.eff).some(e => e.sure && e.not !== c.id) || !!c.sureCrit || Gear.sure(this, self, foe) || self.rules.critBelow && this.below(self, self.rules.critBelow) || this.random() < (m.crit + c.crit + plus + (self.eff.crit ? 1 : 0) + self.bead.crit + Traits.crit(self, foe) + Gear.critical(this, self, foe)) / 16;
      let power = c.power; for (const e of Object.values(self.eff)) if (e.rate && e.type === m.type) power *= e.rate;
      if (self.status[S.BURN] && !c.ignoreBurn) power /= 2; power += c.plus;
      const bare = Object.values(E).some(e => e.neutralFoe); if (bare) out.rate = 1; const same = !bare && (c.stab || m.type === this.typeOf(self) || Object.values(self.eff).some(e => e.stabType === m.type)) ? 1.5 : 1; let v = ((self.pet.level * .4 + 2) * power * atk / def / 50 + 2) * same * out.rate * (out.crit ? 2 * (c.critMult || 1) * (1 - foe.resist.crit / 100) : 1) * c.mult * (self.eff.attackRate?.rate ?? 1);
      v *= (E.foeRate?.rate ?? 1) * (1 - Math.max(self.bead.calm, foe.bead.calm) / 100) * (1 - foe.bead.guard / 100) * Traits.rate(self, foe, m) * Gear.rate(this, self, foe, { crit: out.crit, first: c.first }); if (E[special ? 'specialGuard' : 'physicalGuard']) v /= 2; if (E.fireGuard && m.type === FIRE) v /= 2;
      if (out.crit) for (const e of Object.values(self.eff)) v *= e.critBoost ?? 1; if (self.status[RARE.RAGE] > 0) v *= 2; if (self.status[RARE.STARGIFT] > 0) v *= 1.3; if (foe.status[RARE.WARD] > 0) v *= .2;
      for (const e of Object.values(self.eff)) v *= (e.boost ?? 1) * (e.boostOdds && this.roll(e.boostOdds) ? e.boostBy : 1) * (e.boostLost ? 1 + Math.max(0, 1 - self.dawn / self.stats[0]) : 1) * (e.boostFrom ? 1 + this.between(...e.boostFrom) / 100 : 1) * (e.kindBoost === m.category ? e.kindRate : 1) * (e.typeBoost === m.type ? e.typeRate : 1); const rend = Math.max(0, ...Object.values(self.eff).map(e => e.rend || 0)); for (const e of Object.values(E)) { const t = e.takeFrom ? 1 - this.between(...e.takeFrom) / 100 : e.take?.(m, c.id, e) ?? 1; v *= t < 1 ? 1 - (1 - t) * (1 - rend / 100) : t; } if (foe.status[HEX.DOOM]) v *= 1.5; if (self.status[HEX.FRAIL]) v /= 2; v *= FAINT_RATE[Math.min(5, foe.status[FAINT])];
      for (let i = 0; i < c.times; i++) value += out.rate === 0 ? 0 : Math.max(1, Math.floor(v * (217 + Math.floor(this.random() * 39)) / 255));
    }
    if (out.crit && !m.mustHit && Object.values(E).some(e => e.voidCrit)) { c.voided = true; return; }
    if (foe.status[RARE.BOIL] > 0) c.min = Math.max(c.min || 0, Math.floor(foe.stats[0] * (out.crit ? .5 : .3))); for (const e of Object.values(self.eff)) if (e.least) c.min = Math.max(c.min || 0, e.least);
    c.wasCrit = out.crit; for (const e of Object.values(self.eff)) if (e.flat && e.not !== c.id) c.flat += e.flat;
    if (out.rate !== 0) { value += Math.floor(c.flat * (1 - foe.resist.flat / 100)); if (c.min) value = Math.max(value, c.min); } if (c.exact) value = c.exact; value = Traits.damage(this, self, foe, m, value);
    if (value > 0) for (const e of Object.values(E)) { if (value < e.floor || value > e.over || e.noCrit && out.crit && (e.noCrit === true || this.roll(e.noCrit))) { e.onWard?.(this, foe, self, value); value = 0; e.saved = this.turnId; } if (e.minus) { value = Math.max(0, value - e.minus); this.spend(foe, e); } if (e.cap && !c.noCap && !Object.values(self.eff).some(x => x.noCap) && value > e.cap) { c.capped = true; e.onCap?.(this, foe, self, value - e.cap); value = e.cap; } if (e.filter && value > 0) value = e.filter(this, foe, value, { m, crit: out.crit }); } for (const e of Object.values(self.eff)) if (e.ownCap && !c.noCap) value = Math.min(value, e.ownCap); if (self.status[RARE.SUBMIT] > 0) value = 0;
    if (!c.noWard && !Object.values(self.eff).some(e => e.noWard) && value > 0) { const w = Object.values(E).find(e => e.ward && !(e.onlyKind && e.onlyKind !== m.category) && !(e.calmOnly && out.crit) && !(e.whenFirst && !c.first) && !(e.notType && e.notType === m.type) && this.roll(e.ward)); if (w) { w.saved = this.turnId; w.onWard?.(this, foe, self, value); } if (w?.mirror) this.direct(self, value * w.mirror, true); if (E.immune || w) value = 0; } if (value > 0) for (const e of Object.values(E)) if (e.shave) value = Math.floor(e.shave(value, foe)); if (value > 0 && Object.values(E).some(e => e.convert && (!e.convertOdds || this.roll(e.convertOdds)))) { this.heal(foe, value); value = 0; } const bank = value > 0 && Object.values(E).find(e => e.toShield); if (bank) { E.shield = { ...E.shield, hp: (E.shield?.hp || 0) + Math.min(value, bank.top || Infinity) }; value = 0; } if (value > 0 && out.crit && E.e692) { this.lose(self, value); value = 0; }
    if (Object.values(self.eff).some(e => e.even)) value -= value % 2;
    if (foe.rules.order) { if (m.type === this.nextType(foe)) foe.step++; else value = 0; }
    if (foe.rules.onlyTypes && !foe.rules.onlyTypes.includes(m.type)) value = 0; if (foe.rules.shrink) value = Math.floor(value * foe.rules.shrink);
    if (foe.rules.wane && value > 0) { if (foe.struckIn === this.round - 1) value = Math.floor(value / foe.rules.wane); foe.struckIn = this.round; }
    if (value > 0 && E.block) { value = 0; if (--E.block.count <= 0) delete E.block; }
    if (value > 0 && E.shield && !c.noShield && !Object.values(self.eff).some(e => e.noShield)) { const n = Math.min(value, E.shield.hp); value -= n; foe.blocked = (foe.blocked || 0) + n; if ((E.shield.hp -= n) <= 0) { const { gone } = E.shield; delete E.shield; gone?.(this, foe); this.fire('broken', foe); } }
    const last = value > (E.endure?.over || 0) && E.endure; if (value >= foe.pet.hp && (last || c.spare)) { value = last?.whole ? 0 : Math.max(0, foe.pet.hp - (last?.left || 1)); last?.saved?.(this, foe, self); if (last?.uses) this.spend(foe, last); } value = Gear.endure(this, foe, Traits.endure(this, foe, value));
    value = Math.min(value, foe.pet.hp); foe.pet.hp -= value; foe.taken += value; self.dealt = value; self.did += value; out.damage = c.damage = value;
    if (foe.rules.killOver && value > foe.rules.killOver) this.lose(self, self.pet.hp);
    if (value <= 0) return; if (foe.pet.hp <= 0 && E.reborn) { delete E.reborn; foe.pet.hp = foe.stats[0]; foe.gain += foe.stats[0]; foe.status.fill(0); foe.stages = foe.stages.map(n => Math.max(0, n)); }
    foe.status[S.SLEEP] = 0; if (m.type === FIRE && foe.status[TINDER]) { foe.status[TINDER] = 0; this.inflict(foe, S.BURN); }
    if (self.status[RARE.THUNDER] > 0) this.lose(foe, value * .6);
    if (self.eff.lifesteal) this.heal(self, value / self.eff.lifesteal.part);
    if (E.reflect) this.lose(self, value / E.reflect.part);
    if (foe.rules.reflect) this.lose(self, value / foe.rules.reflect);
    const sting = self.rules?.afflict; if (sting && this.roll(sting.chance) && !this.resists(foe, sting.status)) this.inflict(foe, sting.status);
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
