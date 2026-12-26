'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
const M = S.moulds[27], IDS = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 27)).map(Number);
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 27); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); S.playable[id] ??= d; (p.sact ??= {})[id] = { done: task.id - 1, gain: 0, tasks: {} };
  const call = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd: 45772, body: b }); return sent.find(m => m.cmd === 45772); }, code = (op, arg) => call(id, task.id, op, arg).result;
  const context = () => S.context(p, id, task, false), forever = () => M.forever(context()), used = () => context().used(), save = () => p.sact[id].tasks[task.id], fresh = () => { const st = p.sact[id]; if (st.day) st.day.used = {}; };
  const fight = (op, arg, won = true, before) => { assert.equal(code(op, arg), 0); const b = s.battle; before?.(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); };
  return { s, p, task, call, code, forever, used, save, fight, fresh, state: () => p.sact[id] };
}
for (const id of IDS) test(`种类 27（活动 ${id}）：走到最右打首领，打够次数过关`, t => {
  const { task, call, code, forever, save, fight, fresh, state } = setup(t, id), args = task.args;
  for (let wins = 0; wins < args[0];) {
    fresh(); const [word] = forever(), pos = word & 255, node = word >>> 16 & 255;
    if (node === 0) assert.equal(code(16, M.NEXT[pos][0]), 0);
    else if (node === 1) fight(17, 1);
    else if (node === 2) assert.equal(call(id, task.id, 18, 1).body.length, 4);
    else if (node === 3) assert.equal(code(19, 7), 0);
    else if (node === 5) assert.equal(code(21, 2), 0);
    else { assert.equal(pos, 34); fight(20, 1); wins++; assert.equal(forever()[0] & 0xffff, wins << 8); }
    assert.ok(save());
  }
  assert.equal(state().done, task.id);
});
test('种类 27：次数和耐力、商店、休息、能力加成、输给终点首领后退、全部重来', t => {
  const { s, p, task, code, call, forever, used, save, fight, fresh } = setup(t, 34), args = task.args, random = Math.random; t.after(() => { Math.random = random; });
  assert.equal(code(16, 2), S.UNMET); Math.random = () => 0; code(16, 1); Math.random = random; assert.equal(forever()[0], (1 | 1 << 16 | 1 << 24) >>> 0); assert.equal(used(), 1); assert.equal(code(16, 2), S.UNMET, '这一格没打完不能走');
  Math.random = () => 0; fight(17, 2, false); Math.random = random; assert.equal(used() >>> 16, args[3]); assert.equal(forever()[0] >>> 16 & 255, 1); fight(17, 2); assert.equal(forever()[1], args[5]);
  Object.assign(save(), { node: 3, coins: 500 }); assert.equal(code(19, 1), S.UNMET); code(19, 8); assert.equal(forever()[2] >>> 28, 1);
  for (let arg = 1; arg <= 6; arg++) assert.equal(code(19, arg), 0); assert.equal(code(19, 1), S.UNMET); assert.equal(forever()[2], (0x11111 | 1 << 20 | 1 << 28) >>> 0); assert.equal(forever()[1], 500 - 5 * args[12] - args[17]); code(19, 9); assert.equal(forever()[0] >>> 16 & 255, 0);
  save().node = 5; const before = used() >>> 16; assert.equal(code(21, 1), 0); assert.ok(used() >>> 16 <= before - args[25]); save().node = 5; const moves = used() & 0xffff; code(21, 2); assert.equal(used() & 0xffff, moves - 1);
  Object.assign(save(), { node: 4, pos: 34 }); assert.equal(code(20, 1), 0); const b = s.battle; assert.equal(b.me.pets.length, 2); const stats = [...b.me.stats]; b.refresh(); b.refresh(); assert.deepEqual(b.me.stats.slice(1), P.statsOf(b.me.pet).slice(1).map(v => Math.floor(v * 1.2))); assert.equal(b.me.stats[0], stats[0]); b.over = 'lose'; s.endBattle(0, 0, false); assert.equal(forever()[0] & 0xffffff, 23, '退 5 格');
  fresh(); save().pos = 0; const st = p.sact[34]; st.day = { n: st.day.n, used: { [task.id]: args[1] } }; assert.equal(code(16, 1), S.LIMIT); st.day.used[task.id] = (args[2] - args[3] + 1) * 0x10000; save().node = 1; save().small = 1; assert.equal(code(17, 1), S.LIMIT);
  assert.equal(code(15, 2), 0); assert.deepEqual(forever(), [0, 0, 0]);
});
