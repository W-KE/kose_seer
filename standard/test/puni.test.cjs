'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Puni = require('../src/puni.cjs'), Hatch = require('../src/hatch.cjs'), { Battle } = require('../src/battle.cjs'), Bosses = require('../src/bosses.cjs');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-puni-')), now = Puni.clock.now; let when = Date.UTC(2026, 11, 28, 4) / 1000; Puni.clock.now = () => when; t.after(() => { Puni.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(3, 100, 1)]; p.map = 108;
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; };
  /** 开打并直接判胜负；返回错误码或 0。 */
  const fight = (id, won = true) => { const got = call(41129, id); if (got[0]?.result) return got[0].result; const b = s.battle; assert.ok(b, '没开打'); b.over = won ? 'win' : 'lose'; if (won) b.foe.pet.hp = 0; s.endBattle(won ? p.id : 0, 0, won); return 0; };
  return { s, p, fight, seal: n => Puni.Rule.first + n - 1, nextDay: () => { when += 86400; } };
}
const attack = (b, m) => ({ b, self: b.me, foe: b.foe, id: m.id, m, first: true, power: m.power, mult: 1, flat: 0, plus: 0, crit: 0, times: 1, damage: 0 });
/** 用一招打一下，返回伤害。类型、威力、是否必中自己定。 */
function hit(b, over = {}) { const m = { id: 1, type: 8, category: 1, power: 40, crit: 0, mustHit: false, effects: [], args: [], ...over }, out = { side: b.me, damage: 0 }; b.strike(attack(b, m), out); return out.damage; }
const mine = P.create(3, 100, 1);
const fightWith = door => { const boss = Puni.boss(door); P.heal(mine); return new Battle({ userId: 1, bag: [mine], enemy: Bosses.create(boss), boss, random: () => .5 }); };
test('按顺序解封印；打赢给裂片，真身首胜给真身裂片和精元，精元能转化出谱尼', t => {
  const { p, fight, seal, nextDay } = setup(t); assert.equal(fight(seal(2)), Puni.SEALED); assert.equal(fight(seal(8)), Puni.SEALED);
  for (let door = 1; door <= 7; door++) { assert.equal(fight(seal(door)), 0); assert.equal(p.puni.level, door); assert.equal(p.items[400650 + door], 1); }
  assert.equal(p.items[400150], undefined); assert.equal(fight(seal(8)), 0); assert.equal(p.items[400658], 1); assert.equal(p.items[400150], 1); assert.equal(fight(seal(8)), Puni.CLOSED, '真身每天 1 次');
  const real = Date.now; t.after(() => { Date.now = real; }); assert.equal(Hatch.put(p, 400150, 1), 0); Date.now = () => real() + 604800e3 + 5000; const got = Hatch.take(p, 1, () => 99); assert.equal(got.code, 0); assert.equal(got.pet.id, 300);
  nextDay(); assert.equal(fight(seal(8)), 0); assert.equal(p.items[400150], 0, '再胜没有奖励');
});
test('输了不解封；封印每道每天 10 次，第二天重开；别的地图上这些编号不归这里', t => {
  const { p, fight, seal, nextDay } = setup(t); for (let i = 0; i < 10; i++) assert.equal(fight(seal(1), false), 0); assert.equal(fight(seal(1)), Puni.CLOSED); assert.equal(Puni.level(p), 0); nextDay(); assert.equal(fight(seal(1)), 0);
  assert.equal(Puni.challenge(p, 6736).boss.puni.door, 0); for (const map of [10032, 1153]) { p.map = map; assert.ok(Puni.challenge(p, seal(2))); } assert.equal(Puni.challenge(p, 1), null); p.map = 1; assert.equal(Puni.challenge(p, seal(1)), null);
});
test('封印特性：必中、属性、反杀、回血、两条命、回满、减伤', () => {
  assert.equal(fightWith(2).foe.stats[0], 8000);
  const b2 = fightWith(2); assert.equal(hit(b2), 0); assert.ok(hit(b2, { type: 12 }) > 0); assert.equal(b2.direct(b2.foe, 500), 0); assert.equal(b2.direct(b2.foe, 500, true), 0);
  const b3 = fightWith(3); b3.me.pet.hp = 300; assert.ok(hit(b3) <= 1000); assert.equal(b3.me.pet.hp, 300); hit(b3, { power: 3000 }); assert.equal(b3.me.pet.hp, 0);
  const b7 = fightWith(7), plain = fightWith(7); plain.foe.rules = { ...plain.foe.rules, shrink: 0 }; assert.equal(hit(b7), Math.floor(hit(plain) * .25));
  const b5 = fightWith(5); b5.foe.pet.hp = 0; b5.foe.pet.moves.forEach(m => { m.pp = 0; }); b5.revive(b5.foe); assert.equal(b5.foe.pet.hp, 10000); assert.ok(b5.foe.pet.moves.every(m => m.pp > 0)); b5.foe.pet.hp = 0; b5.revive(b5.foe); assert.equal(b5.foe.pet.hp, 0);
  const b6 = fightWith(6); b6.foe.pet.hp = 999; b6.mend(b6.foe); assert.equal(b6.foe.pet.hp, 12000); b6.foe.pet.hp = 999; b6.mend(b6.foe); assert.equal(b6.foe.pet.hp, 999, '只回一次');
});
test('虚无：不必中的攻击全部落空', () => {
  const boss = Puni.boss(1), bag = [P.create(3, 100, 1)], b = new Battle({ userId: 1, bag, enemy: Bosses.create(boss), boss, random: () => .5 });
  const move = P.movesOf(bag[0]).find(m => P.moves[m.id].category !== 4 && !P.moves[m.id].mustHit); const acts = b.turn(move.id); assert.equal(acts.find(a => a.side === b.me).hit, false); assert.deepEqual(b.foe.stages.slice(0, 3), [2, 0, 2]);
});
test('真身：六条命，逐条换成对应封印的特性', () => {
  const b = fightWith(8); assert.equal(b.foe.stats[0], 7000); assert.ok(b.foe.rules.mustHitOnly);
  const expect = [[8000, 'onlyTypes'], [9000, 'killOver'], [12000, 'regen'], [20000, 'refill'], [65000, 'mend']];
  for (const [hp, rule] of expect) { b.foe.pet.hp = 0; b.revive(b.foe); assert.equal(b.foe.pet.hp, hp); assert.ok(b.foe.rules[rule], rule); assert.equal(b.foe.rules.priority, 4); }
  b.foe.pet.hp = 0; b.revive(b.foe); assert.equal(b.foe.pet.hp, 0);
});
