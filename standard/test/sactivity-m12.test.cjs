'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
/** 用到这种关卡的活动。别的关卡还没做完的活动也在这里放行，只测这一关。 */
const USING = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 12));
function setup(t, id) {
  S.playable[id] ??= S.designs[id];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 12); p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const call = (op, arg = 0) => { const b = Buffer.alloc(16); [+id, task.id, op, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: S.moulds[12].cmd, body: b }); return sent.find(m => m.cmd === S.moulds[12].cmd); }, code = (...v) => call(...v).result;
  const forever = () => S.moulds[12].forever(S.context(p, id, task, false)), state = () => p.sact[id].tasks[task.id], done = () => p.sact[id].done >= task.id, nextDay = () => { if (p.sact[id].day) p.sact[id].day.n -= 1; };
  /** 发一条开打的命令并直接分出胜负。次数用完就当过了一天。 */
  const fight = (op, arg, won = true, before = () => {}) => { let m = call(op, arg); if (m.result === S.LIMIT) { nextDay(); m = call(op, arg); } if (!s.battle) return m.result; const b = s.battle; b.round = 1; before(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, d, task, sent, call, code, forever, state, done, nextDay, fight };
}
test('能量：打赢按对手给能量，满 100 过关（每个用它的活动）', t => {
  for (const id of USING) {
    const { s, task, code, call, forever, done, fight } = setup(t, id), args = task.args;
    assert.equal(code(24, 4), S.UNMET); assert.equal(code(24, 0), S.UNMET);
    call(24, 2); assert.equal(s.battle.foe.pet.id, task.bosses[1]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.deepEqual(forever(), [0]);
    for (let k = 1; k <= 3; k++) { const before = forever()[0]; assert.equal(fight(24, k), 0); assert.equal(forever()[0], before + args[k]); }
    for (let i = 0; i < 40 && !done(); i++) fight(24, 3);
    assert.ok(done(), id); assert.deepEqual(forever(), [100]); assert.equal(code(24, 1), S.UNMET);
  }
});
test('每天次数用完回提示', t => { const { task, code, call, nextDay, s } = setup(t, USING[0]); for (let i = 0; i < task.args[0]; i++) { call(24, 1); s.battle.over = 'lose'; s.endBattle(0, 0, false); } assert.equal(code(24, 1), S.LIMIT); nextDay(); assert.equal(code(24, 1), 0); });
