'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
/** 用到这种关卡的活动。别的关卡还没做完的活动也在这里放行，只测这一关。 */
const USING = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 7));
function setup(t, id) {
  S.playable[id] ??= S.designs[id];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, task = S.designs[id].tasks.find(x => x.mould === 7);
  p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const call = (op, arg = 0) => { const b = Buffer.alloc(16); [+id, task.id, op, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: S.moulds[7].cmd, body: b }); return sent.find(m => m.cmd === S.moulds[7].cmd); }, code = (...v) => call(...v).result;
  const context = () => S.context(p, id, task, false), forever = () => S.moulds[7].forever(context()), done = () => p.sact[id].done >= task.id, nextDay = () => { if (p.sact[id].day) p.sact[id].day.n -= 1; };
  /** 发一条开打的命令并直接分出胜负。次数用完就当过了一天。 */
  const fight = (op, arg, won = true, round = 1) => { let m = call(op, arg); if (m.result === S.LIMIT) { nextDay(); m = call(op, arg); } if (!s.battle) return m.result; const b = s.battle; b.round = round; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, id: +id, task, call, code, context, forever, done, nextDay, fight };
}
const state = f => ({ mode: f[0] & 255, step: f[0] >> 8 & 255, wins: f[0] >> 16 & 255 });
test('挑战模式：稳定模式每只胜三场、输了不清；快速模式输了重来（每个用它的活动）', t => {
  assert.ok(USING.length);
  for (const id of USING) {
    const { s, task, code, call, forever, done, fight } = setup(t, id), now = () => state(forever()), need = task.args[1];
    assert.equal(code(14, 1), S.UNMET); call(13, 1); call(14, 1); assert.equal(s.battle.foe.pet.id, task.bosses[0]); s.battle.over = 'lose'; s.endBattle(0, 0, false);
    fight(14, 1); fight(14, 1, false); assert.deepEqual(now(), { mode: 1, step: 0, wins: 1 });
    call(13, 3); assert.deepEqual(now(), { mode: 0, step: 0, wins: 0 }); call(13, 2); fight(14, 1); fight(14, 1); assert.equal(now().step, 2); fight(14, 1, false); assert.deepEqual(now(), { mode: 2, step: 0, wins: 0 });
    for (let i = 0; i < task.bosses.length; i++) { assert.ok(!done()); assert.equal(fight(14, 1), 0); }
    assert.ok(done(), id); assert.equal(now().step, task.bosses.length); assert.equal(code(14, 1), S.UNMET); assert.equal(code(13, 3), S.UNMET);
    const steady = setup(t, id); steady.call(13, 1); for (let i = 0; i < task.bosses.length * need; i++) { assert.ok(!steady.done()); assert.equal(steady.fight(14, 1), 0); } assert.ok(steady.done());
  }
});
test('每天几场', t => { const { s, task, code, call, nextDay } = setup(t, USING[0]); call(13, 1); for (let i = 0; i < task.args[0]; i++) { call(14, 1); s.battle.over = 'lose'; s.endBattle(0, 0, false); } assert.equal(code(14, 1), S.LIMIT); nextDay(); call(14, 1); assert.ok(s.battle); });
