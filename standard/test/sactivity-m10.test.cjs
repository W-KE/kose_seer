'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
/** 用到这种关卡的活动。别的关卡还没做完的活动也在这里放行，只测这一关。 */
const USING = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 10));
function setup(t, id) {
  S.playable[id] ??= S.designs[id];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, task = S.designs[id].tasks.find(x => x.mould === 10);
  p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const call = (op, arg = 0) => { const b = Buffer.alloc(16); [+id, task.id, op, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: S.moulds[10].cmd, body: b }); return sent.find(m => m.cmd === S.moulds[10].cmd); }, code = (...v) => call(...v).result;
  const context = () => S.context(p, id, task, false), forever = () => S.moulds[10].forever(context()), done = () => p.sact[id].done >= task.id, nextDay = () => { if (p.sact[id].day) p.sact[id].day.n -= 1; };
  /** 发一条开打的命令并直接分出胜负。次数用完就当过了一天。 */
  const fight = (op, arg, won = true, round = 1) => { let m = call(op, arg); if (m.result === S.LIMIT) { nextDay(); m = call(op, arg); } if (!s.battle) return m.result; const b = s.battle; b.round = round; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, id: +id, task, call, code, context, forever, done, nextDay, fight };
}
test('寻物答题：出题、答题、打赢掉道具，攒够过关（每个用它的活动）', t => {
  assert.ok(USING.length);
  for (const id of USING) {
    const { s, p, task, code, call, context, forever, done, fight } = setup(t, id), args = task.args, quiz = () => Object.values(S.moulds[10].info(context()))[0];
    assert.equal(code(18, 1), S.UNMET); assert.equal(quiz(), undefined);
    call(17, 0); const v = quiz(), q = v & 255, boss = v >> 16 & 255; assert.ok(q >= 1 && q <= args[4] && boss >= 1 && boss <= 4); call(17, 0); assert.equal(quiz(), v);
    assert.equal(code(18, 1), S.UNMET); const right = args[4 + q]; assert.ok(right >= 1 && right <= 3);
    call(17, right); call(17, right % 3 + 1); call(18, 1); assert.equal(s.battle.foe.pet.id, task.bosses[boss - 1]); const easy = s.battle.boss.hooks.boost; s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.equal(forever()[0], 0); assert.equal(quiz(), undefined);
    call(17, 0); call(17, args[4 + (quiz() & 255)] % 3 + 1); call(18, 1); assert.ok(s.battle.boss.hooks.boost > easy); s.battle.over = 'lose'; s.endBattle(0, 0, false);
    for (let i = 0; i < 20 && !done(); i++) { const before = forever()[0]; if (code(17, 0) === S.LIMIT) { p.sact[id].day.n -= 1; call(17, 0); } call(17, 1); assert.equal(fight(18, 1), 0); const n = forever()[0] - before; assert.ok(done() || n >= args[2] && n <= args[3], `${id} ${n}`); }
    assert.ok(done(), id); assert.equal(forever()[0], args[1]); assert.equal(code(17, 0), S.UNMET);
  }
});
test('共用资料编号的活动，出新题时清掉别的没打完的题', t => {
  const a = setup(t, '37'), task = S.designs[88].tasks.find(x => x.mould === 10); S.playable[88] ??= S.designs[88]; a.call(17, 0);
  a.p.sact[88] = { done: 0, gain: 0, tasks: {} }; const b = Buffer.alloc(16); [88, task.id, 17, 0].forEach((x, i) => b.writeUInt32BE(x, i * 4)); a.s.handle({ cmd: 45764, body: b });
  assert.deepEqual(S.moulds[10].info(a.context()), {}); assert.ok(S.moulds[10].info(S.context(a.p, '88', task, false))[1193]);
});
