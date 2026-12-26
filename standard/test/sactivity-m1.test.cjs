'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
function setup(t, id, mould) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === mould); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  S.playable[id] = d; p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const code = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd: 45761, body: b }); return sent.find(m => m.cmd === 45761).result; };
  const fight = (args, won = true) => { const result = code(...args); if (!s.battle) return result; const b = s.battle; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, d, task, code, fight, state: () => p.sact[id].tasks[task.id], forever: () => S.moulds[mould].forever(S.context(p, id, task, false))[0] };
}
test('种类 1：左右两边打胜游标移动，次数和区间都对上过关', t => {
  const { s, p, d, task, code, fight, state, forever } = setup(t, 2, 1), args = task.args, op = (what, arg) => [2, task.id, what, arg];
  assert.equal(code(...op(2, 1)), S.UNMET); assert.equal(code(...op(1, 1)), 0); assert.equal(forever(), 10 | 1 << 16);
  assert.equal(code(...op(2, 1)), 0); assert.equal(s.battle.foe.pet.id, task.bosses[0]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.equal(forever(), 10 | 1 << 16);
  assert.equal(fight(op(2, 1)), 0); let v = forever(); assert.ok((v & 255) >= 5 && (v & 255) <= 9); assert.equal(v >> 8 & 255, 1);
  state().cursor = 0; assert.equal(code(...op(2, 1)), S.UNMET); state().cursor = 20; assert.equal(code(...op(2, 2)), S.UNMET);
  S.context(p, 2, task, true).use(args[0]); state().cursor = 10; assert.equal(code(...op(2, 1)), S.LIMIT); p.sact[2].day.n--;
  // 第 13 次战胜还不在区间里就清零
  Object.assign(state(), { cursor: 0, wins: 12 }); fight(op(2, 2)); assert.equal(forever(), 10 | 1 << 16); assert.equal(p.sact[2].done, task.id - 1);
  Object.assign(state(), { cursor: 13, wins: 7 }); fight(op(2, 1)); if (p.sact[2].done < task.id) { const c = forever() & 255; assert.ok(c < 9 || c > 11); }
  // 一直往中间打，几天内能过关
  for (let i = 0; i < 2000 && p.sact[2].done < task.id; i++) { if (i % args[0] === 0 && p.sact[2].day) p.sact[2].day.n--; assert.equal(fight(op(2, (forever() & 255) > 10 ? 1 : 2)), 0); }
  assert.equal(p.sact[2].done, task.id); v = forever(); assert.ok((v >> 8 & 255) >= args[8] && (v >> 8 & 255) <= args[9] && (v & 255) >= args[10] && (v & 255) <= args[11]);
});
