'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
/** 用到这种关卡的活动。别的关卡还没做完的活动也在这里放行，只测这一关。 */
const USING = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 5));
function setup(t, id) {
  S.playable[id] ??= S.designs[id];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 5); p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const call = (op, arg = 0) => { const b = Buffer.alloc(16); [+id, task.id, op, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: S.moulds[5].cmd, body: b }); return sent.find(m => m.cmd === S.moulds[5].cmd); }, code = (...v) => call(...v).result;
  const forever = () => S.moulds[5].forever(S.context(p, id, task, false)), state = () => p.sact[id].tasks[task.id], done = () => p.sact[id].done >= task.id, nextDay = () => { if (p.sact[id].day) p.sact[id].day.n -= 1; };
  /** 发一条开打的命令并直接分出胜负。次数用完就当过了一天。 */
  const fight = (op, arg, won = true, before = () => {}) => { let m = call(op, arg); if (m.result === S.LIMIT) { nextDay(); m = call(op, arg); } if (!s.battle) return m.result; const b = s.battle; b.round = 1; before(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, d, task, sent, call, code, forever, state, done, nextDay, fight };
}
const cell = (f, n) => ({ type: f[3 + Math.floor((n - 1) / 5)] >> (n - 1) % 5 * 4 & 15, done: f[3 + Math.floor((n - 1) / 5)] >> 24 + (n - 1) % 5 & 1 });
test('翻格子：打道具、翻开、打赢拿奖励，攒够过关（每个用它的活动）', t => {
  for (const id of USING) {
    const { s, task, call, code, forever, done, fight } = setup(t, id), args = task.args, items = () => forever()[2] & 65535, goal = () => forever()[2] >>> 16, boss = () => forever()[0] >> 8 & 255;
    assert.equal(code(26, 1), S.NO_ITEM, id); assert.equal(code(27, 1), S.UNMET);
    call(30, 1); assert.equal(s.battle.foe.pet.id, task.bosses[4]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.equal(items(), 0);
    for (let k = 1; k <= 3; k++) { const before = items(); assert.equal(fight(30, k), 0); const n = items() - before; assert.ok(n >= args[12 + 2 * k] && n <= args[13 + 2 * k], `${id} ${k} ${n}`); }
    let resets = 0;
    for (let i = 0; i < 3000 && !done(); i++) {
      if (items() < args[2] + args[3]) { fight(30, 3); continue; }
      if (boss()) { const n = forever()[0] & 255, have = items(); assert.equal(fight(27, 1), 0); if (!done() && cell(forever(), n).type) { assert.equal(cell(forever(), n).done, 1); if (cell(forever(), n).type !== 4) assert.equal(items(), have - args[3]); } continue; }
      const n = Array.from({ length: 40 }, (_, j) => j + 1).find(j => !cell(forever(), j).done), before = goal(); assert.equal(code(26, n), 0);
      if (boss()) { assert.ok(boss() <= 4); assert.equal(code(26, n === 40 ? 39 : n + 1), S.UNMET); } else if (goal() < before) { resets++; assert.equal(goal(), Math.floor(before * args[13] / 100)); }
    }
    assert.ok(done(), `${id} ${goal()} ${resets}`); assert.ok(goal() >= args[1]);
  }
});
test('整盘做完还没攒够就重置，通关道具按比例保留；打赢视野全开格看得到全部', t => {
  const { task, call, forever, state, fight } = setup(t, USING[0]); call(26, 1); const s = state(); Object.assign(s, { items: 500, goal: 50, boss: 0, open: [], done: Array.from({ length: 39 }, (_, i) => i + 1) }); s.cells[39] = 3;
  call(26, 40); assert.equal(forever()[2] >>> 16, Math.floor(50 * task.args[13] / 100)); assert.equal(forever().slice(3).join(), Array(8).fill(0).join());
  const n = state().cells.indexOf(1) + 1; call(26, n); fight(27, 1); assert.ok(Array.from({ length: 40 }, (_, j) => cell(forever(), j + 1).type).every(x => x >= 1 && x <= 4));
});
test('打道具精灵每天有次数', t => { const { task, code, fight, nextDay, call, s } = setup(t, USING[0]); for (let i = 0; i < task.args[0]; i++) { call(30, 1); s.battle.over = 'lose'; s.endBattle(0, 0, false); } assert.equal(code(30, 1), S.LIMIT); nextDay(); assert.equal(fight(30, 1), 0); });
