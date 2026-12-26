'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
const M = S.moulds[19], IDS = Object.keys(M.items).map(Number);
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 19); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); S.playable[id] ??= d; (p.sact ??= {})[id] = { done: task.id - 1, gain: 0, tasks: {} };
  const call = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd: 45769, body: b }); return sent.find(m => m.cmd === 45769); }, code = (op, arg) => call(id, task.id, op, arg).result;
  const walk = i => { const m = call(id, task.id, 22, i + 1); assert.equal(m.result, 0); return m.body.readUInt32BE(0); };
  const forever = () => M.forever(S.context(p, id, task, false)), save = () => p.sact[id].tasks[task.id];
  const fight = (op, arg, won = true) => { const st = p.sact[id]; if (st.day) st.day.used = {}; assert.equal(code(op, arg), 0); const b = s.battle; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); };
  return { p, task, code, walk, forever, fight, save, state: () => p.sact[id] };
}
/** 从当前位置走到终点的一条最短路（只能前进）。 */
function route(map) {
  const queue = [[map.pos]], seen = new Set([map.pos]);
  for (const way of queue) { const at = way.at(-1); if (at === map.goal) return way.slice(1); for (let i = 0; i < 21; i++) if (M.adjacent(at, i) && M.SPOTS[i][0] >= M.SPOTS[at][0] && !seen.has(i)) { seen.add(i); queue.push([...way, i]); } }
}
for (const id of IDS) test(`种类 19（活动 ${id}）：探到终点打赢，通关道具够数过关`, t => {
  const { task, code, walk, forever, fight, save, state } = setup(t, id), args = task.args;
  assert.equal(forever()[0], 0); assert.equal(code(16, 1), 0); assert.equal(forever()[0], (1 << 21 | 2 << 24) >>> 0); assert.equal(forever().length, 13); assert.ok(forever()[1] >= 1 && forever()[1] <= 3);
  for (let round = 0; state().done < task.id; round++) {
    assert.ok(round < 200); if (!save().map) assert.equal(code(16, 1), 0); const way = route(save().map);
    for (const i of way) {
      let r = walk(i); if (r === 4) { fight(19, 1); r = walk(i); }
      if (r === 1) fight(17, i + 1);
      if (r === 5) { const before = (save().owned || [0, 0])[0], pending = save().map.pending[0]; fight(19, 1); assert.equal(forever()[12] & 0xffff, before + pending); assert.equal(forever()[0], 0); }
    }
  }
  assert.ok((forever()[12] & 0xffff) >= args[11]);
});
test('种类 19：相邻、不回头、次数、重新探索、兑换、守卫战输了可以再打', t => {
  const { task, code, walk, forever, fight, save } = setup(t, 21), args = task.args, random = Math.random; t.after(() => { Math.random = random; });
  Math.random = () => 0; code(16, 1); Math.random = random; // 全是通关道具格
  assert.equal(walk(20), 7); assert.equal(code(16, 2), S.UNMET); assert.equal(walk(4), 1); assert.equal(forever()[0] & 0x1fffff, 1 << 4); assert.equal(walk(1), 6);
  assert.equal(code(19, 1), S.UNMET); fight(17, 5, false); assert.equal(forever()[0] & 0x1fffff, 0); assert.equal(walk(4), 1); fight(17, 5); assert.equal(forever()[11], args[1]); assert.equal(code(17, 5), S.UNMET);
  for (const i of [5, 4, 3]) walk(i); save().map.seen = 0b111111111100000000000; assert.equal(walk(7), 3, '一轮只能探这么多格');
  assert.equal(code(16, 2), 0); assert.equal(forever()[12] >>> 16, args[9]); assert.equal(forever()[0], 0); assert.equal(forever()[11], 0, '没到终点，路上拿的不算');
  assert.equal(code(20, 1), S.NO_ITEM); save().owned = [0, args[12]]; assert.equal(code(20, 1), 0); assert.equal(forever()[12], 1);
});
