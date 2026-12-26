'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 11); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); S.playable[id] ??= d; (p.sact ??= {})[id] = { done: task.id - 1, gain: 0, tasks: {} };
  const call = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd: 45764, body: b }); return [...sent]; }, code = (...v) => call(...v).find(m => m.cmd === 45764).result;
  const word = () => S.moulds[11].forever(S.context(p, id, task, false))[0];
  const fight = won => { assert.equal(code(id, task.id, 21, 1), 0); const b = s.battle; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); };
  return { p, d, task, code, word, fight, state: () => p.sact[id] };
}
test('种类 11：打赢随机点亮，重复点到没锁定的熄灭，五个全亮过关', t => {
  const { task, code, word, fight, state } = setup(t, 24), id = 24, random = Math.random; t.after(() => { Math.random = random; });
  assert.deepEqual(task.args, [12, 4]); assert.equal(code(id, task.id, 21, 2), S.UNMET); assert.equal(code(id, task.id, 22, 1), S.UNMET);
  fight(false); assert.equal(word(), 0);
  const win = () => { if (state().day) state().day.used = {}; fight(true); };
  Math.random = () => 0; win(); assert.equal(word(), (1 | 1 << 25) >>> 0); win(); assert.equal(word(), 1); // 又点到第一个：熄灭，累计次数留着
  for (let i = 0; i < 5; i++) win(); assert.equal(word() & 15, 4); assert.equal(word() >>> 25, 1); // 累计四次后锁定，一直亮着
  for (const r of [0.3, 0.6, 0.9]) { Math.random = () => r; win(); } assert.equal(word() >>> 25, 0b11101); Math.random = () => 0; win(); assert.equal(state().done, task.id); assert.equal(word() >>> 25, 31);
});
test('种类 11：每天的场数', t => {
  const { task, code, fight } = setup(t, 12); for (let i = 0; i < task.args[0]; i++) fight(false); assert.equal(code(12, task.id, 21, 1), S.LIMIT);
});
