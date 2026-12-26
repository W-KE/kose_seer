'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
test('种类 26：打赢后按回合数走格子，十只都赢过过关', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player;
  const id = 31, d = S.designs[id], task = d.tasks.find(x => x.mould === 26); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); S.playable[id] = d; p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const code = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd: 45772, body: b }); return sent.find(m => m.cmd === 45772).result; };
  const forever = () => S.moulds[26].forever(S.context(p, id, task, false))[0], fight = (rounds, won = true) => { assert.equal(code(id, task.id, 12, 3), 0); const b = s.battle; assert.equal(b.foe.pet.id, task.bosses[(forever() >> 16 & 255) - 1]); b.round = rounds; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); };
  assert.equal(code(id, task.id, 12, 3), S.UNMET); assert.equal(code(id, task.id, 12, 1), 0); assert.equal(forever(), 1 << 16);
  fight(3, false); assert.equal(forever(), 1 << 16); fight(13); assert.equal(forever(), (1 | 4 << 16 | 13 << 24) >>> 0);
  fight(7); assert.equal(forever() & 0xffffff, 1 | 1 << 3 | 1 << 16);
  fight(1); assert.equal(forever() >> 16 & 255, 2); assert.equal(forever() & 1023, 1 | 1 << 3);
  S.context(p, id, task, true).use(task.args[0]); assert.equal(code(id, task.id, 12, 3), S.LIMIT);
  // 从第 2 只走到还没赢过的：打过的上面用回合数接着走
  for (let i = 0; i < 40 && p.sact[id].done < task.id; i++) { p.sact[id].day.n--; const pos = forever() >> 16 & 255, beaten = forever() & 1023; let to = 1; while (beaten >> (pos - 1 + to) % 10 & 1 && to < 10) to++; fight(to); }
  assert.equal(p.sact[id].done, task.id); assert.equal(forever() & 1023, 1023);
});
