'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
test('通行证小关卡：两只都打赢给通行证，每天限次；种类 9、21 的活动给的正是它要的通行证', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player;
  p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  for (const [id, d] of Object.entries(S.playable)) {
    const need = d.tasks.find(x => x.mould === 9 || x.mould === 21); if (!need) continue; assert.equal(d.tickets?.item, S.moulds[need.mould].items[id][0], id);
  }
  const id = 8, x = S.designs[id].tickets, [times, low, high] = x.args;
  const code = (...v) => { const b = Buffer.alloc(16); v.forEach((n, i) => b.writeUInt32BE(n, i * 4)); sent.length = 0; s.handle({ cmd: 45763, body: b }); return sent.find(m => m.cmd === 45763)?.result; };
  const fight = (n, won = true) => { assert.equal(code(id, 1, 2, n), 0); const b = s.battle; assert.equal(b.foe.pet.id, x.bosses[n - 1]); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const y of p.bag) P.heal(y); };
  const count = () => S.value(p, x.forever[0]), used = () => S.value(p, x.daily[0]), have = () => p.items[x.item] || 0;
  assert.equal(code(id, 1, 2, 3), S.UNMET); fight(1, false); assert.deepEqual([count(), used(), have()], [0, 1, 0]); fight(1); assert.equal(count(), 1); assert.equal(code(id, 1, 2, 1), S.UNMET);
  fight(2); assert.equal(count(), 0); assert.ok(have() >= low && have() <= high);
  S.context(p, id, x, true).use(times - used()); assert.equal(code(id, 1, 2, 1), S.LIMIT);
});
