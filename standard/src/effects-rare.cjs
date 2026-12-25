'use strict';
/** 少数说明写法特别、不适合按句式认的技能附加效果，写法与 effects.cjs 相同。 */
module.exports = ({ P, S, kit }) => {
  const { drain, crit, during, next, raised, lowered, max, clear, pick, alive } = kit, power = f => ({ power: (c, a) => f(c, a, c.b) }), after = f => ({ after: (c, a) => f(c, a, c.b) });
  const down = s => s.stages.reduce((n, v) => n - Math.min(0, v), 0);
  /** 随机吸取对手几项能力：对手降，自己升。 */
  const sap = (b, s, o, k, n) => { for (const i of pick(b, [0, 1, 2, 3, 4, 5], k)) { b.shift(o, i, n); b.shift(s, i, -n); } };
  /** 几个回合内每次出招、算伤害之前执行。 */
  const before = (c, n, f) => { c.self.eff['b' + c.b.round] = { turns: next(n), since: c.b.round, before: f }; };
  return {
    118: power((c, [x, y], b) => { c.power = b.between(x, y); }), 604: power((c, [x, y, step, top], b) => { c.power = Math.min(top, b.between(x, y) + step * c.streak); }),
    138: after((c, [n, k]) => { if (c.first) c.self.eff.e138 = { turns: n, ward: 100, mirror: 1 / k }; }),
    194: after((c, [k, i, j], b) => b.heal(c.self, c.damage / (c.foe.status[i] > 0 ? j : k))),
    479: after((c, [n, k, few, left], b) => { b.lose(c.self, c.self.pet.hp < few ? c.self.pet.hp - left : n); b.direct(c.foe, k); }),
    849: after((c, [n, k]) => before(c, n, (b, s, o) => sap(b, s, o, k, -1))),
    858: power((c, [p]) => { c.mult *= 1 + down(c.foe) * p / 100; }),
    941: after((c, [i], b) => { if (b.roll(100 * (c.self.pet.hp + c.self.loss) / max(c.self))) b.inflict(c.foe, i); }),
    1139: after((c, [n, i], b) => { clear(c.self); clear(c.foe); for (const s of [c.foe, c.self]) b.inflict(s, i, n); if (c.self.status[i] > 0) c.self.eff.e1139 = { round: (x, s) => { if (s.status[i] > 1) return; x.heal(s, max(s)); delete s.eff.e1139; } }; }),
    1252: power((c, [j, m, k, t]) => { const hp = c.self.pet.hp, top = max(c.self); if (hp * k < top) c.mult *= t; else if (hp * j < top) c.mult *= m; }),
    1449: after((c, [n, k]) => { c.foe.eff.noHeal = { turns: during(c, n), bad: true, punish: 1 / k }; }),
        1454: { power: (c, [x, y]) => { c.times = c.b.between(x, y); }, after: (c, [, , p, n], b) => { for (let i = 0; i < c.times; i++) if (c.b.roll(p)) c.b.direct(c.foe, n); } },
    1497: after((c, a, b) => b.heal(c.self, (c.self.eff.shield?.hp || 0) + (c.foe.eff.shield?.hp || 0))),
    1500: { power: (c, [x, y, z]) => { c.times = c.b.between(x, c.self.eff.shield ? z : y); } }, 1593: { power: (c, [x, y, z]) => { c.times = c.b.between(x, c.self.pet.hp < c.foe.pet.hp ? z : y); } },
    1694: after((c, [w, x, y, z], b) => drain(b, c.self, c.foe, raised(c.self) ? b.between(y, z) : b.between(w, x))),
    1719: after((c, [n, p, q]) => { if (!alive(c.foe)) c.self.eff.e1719 = { turns: next(n), boost: 1 + (p + (c.wasCrit ? q : 0)) / 100 }; }),
    1775: after((c, [n]) => { let left = n; c.self.eff.e1775 = { foeUsed: (b, s, o) => { if (o.slot) o.slot.pp = 0; if (--left <= 0) delete s.eff.e1775; } }; }),
    1822: after((c, [p, n, k], b) => { let spent = 0; for (const m of P.movesOf(c.self.pet)) { spent += m.pp; m.pp = 0; } b.direct(c.foe, max(c.self) * p * (spent >= n ? 2 : 1) / 100, true); if (spent >= n) c.foe.eff.e1822 = { noAttack: 100, on: 'attack', uses: k, bad: true }; }),
    1832: after((c, [n, p, k, more]) => { c.self.eff.e1832 = { turns: during(c, n) + (c.damage > k ? more : 0), dodge: p }; }),
  };
};
