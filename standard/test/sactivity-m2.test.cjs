'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 2); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  S.playable[id] = d; p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const code = (what, arg) => { const b = Buffer.alloc(16); [id, task.id, what, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: 45761, body: b }); return sent.find(m => m.cmd === 45761).result; };
  const c = () => S.context(p, id, task, false), forever = () => S.moulds[2].forever(c()), daily = () => S.moulds[2].daily(c());
  const newDay = () => { if (p.sact[id].day) p.sact[id].day.n--; };
  /** 开打并直接分出胜负。before 在定胜负前改对战。 */
  const fight = (what, arg, won = true, before) => { assert.equal(code(what, arg), 0); const b = s.battle; before?.(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); };
  return { s, p, id, d, task, code, forever, daily, newDay, fight, state: () => p.sact[id].tasks[task.id], escape: () => S.info(p, 1025) };
}
test('种类 2：翻格子、断头路、返回第一列', t => {
  const { s, p, id, task, code, forever, daily, newDay, fight, state, escape } = setup(t, 12);
  assert.equal(code(9, 4), S.UNMET); assert.equal(code(10, 1), S.UNMET); assert.equal(code(9, 1), 0); assert.equal(code(9, 2), S.UNMET, '一列只能翻一个'); assert.deepEqual(forever(), [1, 1, 0, 0]);
  fight(10, 1); assert.deepEqual(forever().slice(0, 3), [1, 1, 1]); assert.equal(code(10, 1), S.UNMET); assert.equal(code(9, 4), S.UNMET, '还没进阶到第二列');
  state().stage = 3; assert.equal(code(9, 6), S.UNMET, '不在路线上'); assert.equal(code(9, 4), 0); fight(10, 4); assert.equal(code(9, 8), 0); fight(10, 8); assert.equal(code(9, 12), 0);
  fight(10, 12, false); assert.equal(forever()[0], 12); fight(10, 12); assert.deepEqual(forever(), [0, 0, 0, 3], '1 4 8 12 是断头路'); assert.equal(escape(), 1);
  assert.equal(code(8, 1), S.UNMET); assert.equal(code(9, 2), 0); assert.equal(code(8, 1), 0); assert.equal(forever()[0], 0); assert.equal(daily()[1] >> 8, 1); assert.equal(daily()[0] & 255, daily()[1] & 255);
  for (let i = 1; i < task.args[1]; i++) { code(9, 1); assert.equal(code(8, 1), 0); } code(9, 1); assert.equal(code(8, 1), S.LIMIT);
  S.context(p, id, task, true).use(task.args[0]); assert.equal(code(10, 1), S.LIMIT); newDay(); assert.equal(code(10, 1), 0); assert.equal(escape(), 0); s.battle.over = 'lose'; s.endBattle(0, 0, false);
});
test('种类 2：四个阶段的规则、进阶、走到最后一列过关', t => {
  const { s, p, id, task, code, forever, newDay, fight, state } = setup(t, 12), a = task.args;
  const power = () => forever()[3] >> 8, challenge = (won, before) => { newDay(); fight(11, 1, won, before); };
  const gather = (stage, before) => { while (power() < a[8 + stage]) challenge(true, before); assert.equal(code(11, 1), S.UNMET); assert.equal(code(12, 1), 0); assert.deepEqual([forever()[3] & 255, power()], [stage + 1, 0]); };
  assert.equal(code(12, 1), S.UNMET);
  challenge(false, b => { assert.equal(b.foe.pet.id, task.bosses[17]); b.round = a[12]; }); assert.equal(power(), 0); challenge(false, b => { b.round = a[12] + 1; }); assert.ok(power() >= a[5] && power() <= a[6]);
  gather(0, b => { b.round = a[12] + 1; });
  const crits = n => b => { const { begin, filter } = b.foe.eff.level; begin(b); for (let i = 0; i < n; i++) filter(b, b.foe, 1, { crit: true }); };
  challenge(true, crits(a[13] - 1)); assert.equal(power(), 0); challenge(false, crits(a[13])); assert.equal(power(), 0); gather(1, crits(a[13]));
  challenge(true, b => { b.round = 2; b.me.first = false; b.foe.eff.level.begin(b); b.me.first = true; }); challenge(true, b => { b.me.first = false; }); assert.equal(power(), 0); gather(2, b => { b.me.first = true; });
  newDay(); assert.equal(code(11, 1), 0); assert.equal(s.battle.foe.lives, 2); s.battle.over = 'lose'; s.endBattle(0, 0, false); gather(3); assert.equal(code(11, 1), S.UNMET);
  newDay(); for (const n of [1, 7, 10, 14, 16]) { assert.equal(code(9, n), 0); fight(10, n); }
  assert.equal(p.sact[id].done, task.id);
});
