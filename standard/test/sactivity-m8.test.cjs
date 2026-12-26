'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 8); p.bag = [3, 6, 9].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); S.playable[id] ??= d; (p.sact ??= {})[id] = { done: task.id - 1, gain: 0, tasks: {} };
  const call = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd: 45762, body: b }); return [...sent]; }, code = (op, arg) => call(id, task.id, op, arg).find(m => m.cmd === 45762).result;
  const forever = () => S.moulds[8].forever(S.context(p, id, task, false));
  const fight = (op, arg, won = true, before) => { const st = p.sact[id]; if (st.day) st.day.used = {}; assert.equal(code(op, arg), 0); const b = s.battle; before?.(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); };
  return { p, task, code, forever, fight, state: () => p.sact[id] };
}
for (const id of [7, 13, 23]) test(`种类 8（活动 ${id}）：种子、培育、按规则打果子、采摘兑换到过关`, t => {
  const { p, task, code, forever, fight, state } = setup(t, id), items = S.moulds[8].items[id], args = task.args, random = Math.random; t.after(() => { Math.random = random; });
  assert.equal(code(18, 1), S.NO_ITEM); fight(17, 1); assert.equal(p.items[items[0]], 1); assert.equal(code(18, 1), 0); assert.equal(code(17, 1), S.UNMET); assert.equal(code(18, 2), S.NO_ITEM); assert.equal(code(19, 0), S.UNMET);
  fight(22, 1); assert.ok(p.items[items[1]] >= args[17] && p.items[items[1]] <= args[18]); assert.equal(code(22, 1), S.UNMET); assert.equal(forever()[3] >>> 16, 1); fight(22, 2); assert.equal(forever()[3] >>> 16, 0);
  p.items[items[1]] = p.items[items[2]] = 1000; while (code(18, 2) === 0); while (code(18, 3) === 0);
  assert.equal(forever()[0], (2 | 100 << 8 | 100 << 16) >>> 0); const count = forever()[2] >>> 12 & 15; assert.ok(count >= 1 && count <= args[19], '果子 1～3 个'); assert.ok([2, 3].includes(forever()[2] >>> 28), '背包里没有那个属性的技能时不出属性规则');
  const meet = b => { const rule = forever()[2] >>> 28; b.round = rule === 2 ? 1 : 99; b.me.pet.hp = rule === 3 ? 1 : 9999; if (rule === 1) b.finisher = args[13]; };
  const word = forever()[2] >>> 16; fight(19, 0, true, b => { b.round = 99; b.me.pet.hp = 9999; }); assert.equal(forever()[2] >>> 16 & 0xfff, word & 0xfff, '没按规则打赢，果子还不能采'); assert.equal(code(20, 0), S.UNMET);
  for (let i = 0; i < count; i++) { fight(19, i, true, meet); assert.equal(forever()[2] >>> 16 + 4 * i & 15, 1); assert.equal(code(20, i), 0); }
  assert.equal(forever()[0] & 255, 0); const [a, b] = [forever()[1] & 0xffff, forever()[1] >>> 16]; assert.equal(a + b, count);
  Math.random = () => 0; fight(21, 1); fight(21, 1); Math.random = random; assert.equal(forever()[3] & 255, 2); assert.equal(code(21, 1), S.UNMET);
  const s = state().tasks[task.id]; s.got = [0, 0]; assert.equal(code(21, 2), S.NO_ITEM); s.got = [args[12] - 1, args[23]]; assert.equal(state().done, task.id - 1); assert.equal(code(21, 2), 0); assert.deepEqual([forever()[1], state().done], [args[12], task.id]); assert.equal(forever()[3] & 255, 0, '换完降价从头算');
});
test('种类 8：每天的场数所有战斗共用', t => {
  const { task, code, fight, state } = setup(t, 7); fight(17, 1); state().day.used[task.id] = task.args[0]; assert.equal(code(17, 1), S.LIMIT); assert.equal(code(22, 1), S.LIMIT); assert.equal(code(21, 1), S.LIMIT);
});
