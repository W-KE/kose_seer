'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
/** 用到这种关卡的活动。别的关卡还没做完的活动也在这里放行，只测这一关。 */
const USING = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 13));
function setup(t, id) {
  S.playable[id] ??= S.designs[id];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id], task = d.tasks.find(x => x.mould === 13); p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const call = (op, arg = 0) => { const b = Buffer.alloc(16); [+id, task.id, op, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: S.moulds[13].cmd, body: b }); return sent.find(m => m.cmd === S.moulds[13].cmd); }, code = (...v) => call(...v).result;
  const forever = () => S.moulds[13].forever(S.context(p, id, task, false)), state = () => p.sact[id].tasks[task.id], done = () => p.sact[id].done >= task.id, nextDay = () => { if (p.sact[id].day) p.sact[id].day.n -= 1; };
  /** 发一条开打的命令并直接分出胜负。次数用完就当过了一天。 */
  const fight = (op, arg, won = true, before = () => {}) => { let m = call(op, arg); if (m.result === S.LIMIT) { nextDay(); m = call(op, arg); } if (!s.battle) return m.result; const b = s.battle; b.round = 1; before(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, d, task, sent, call, code, forever, state, done, nextDay, fight };
}
/** 按这场的规则摆出打赢时的情形。 */
const obey = (s, args) => b => {
  const { kind, rule } = b.boss.sact.tag; if (kind !== 3) return; const h = b.foe.eff.level, m = { type: args[13] };
  for (let i = 1; i < args[14]; i++) h.hurt(b, b.foe, b.me, { m, crit: true }); h.slain(b, b.foe, b.me, { m, crit: true }); b.round = rule === 3 ? args[15] : args[16];
};
const read = f => ({ choice: f[0] & 255, spot: f[0] >> 8 & 255, searched: f[0] >> 16 & 63, chart: f[0] >> 23 & 1, pos: (f[5] & 255) - 1, event: f[5] >> 8 & 255, guard: f[5] >> 16 & 1, foe: f[6] & 255, rule: f[6] >> 8 & 255, left: f[6] >> 16 & 255, gold: f[7] & 65535, gain: f[7] >>> 16 });
/** 打到拿到藏宝图。 */
function hunt({ task, call, forever, fight }) {
  for (let i = 0; i < 12 && !read(forever()).chart; i++) { const spot = [1, 2, 3, 4, 5, 6].find(n => !(read(forever()).searched >> n - 1 & 1)); assert.ok(spot); call(26, spot); const v = read(forever()); assert.equal(v.choice, spot); assert.ok(v.spot >= 1 && v.spot <= 4); assert.equal(fight(27, spot), 0); }
  assert.ok(read(forever()).chart, `${task.id}`);
}
test('藏宝图：找图、掷骰子走到终点、攒金币兑换过关（每个用它的活动）', t => {
  for (const id of USING) {
    const api = setup(t, id), { s, task, call, code, forever, done, fight } = api, args = task.args;
    assert.equal(code(29, 1), S.UNMET); assert.equal(code(25, 2), 0); assert.equal(code(28, 1), 0); assert.equal(forever()[0], 1 << 22 | 1 << 24);
    call(26, 2); const first = read(forever()).spot; call(27, 2); assert.equal(s.battle.foe.pet.id, task.bosses[first - 1]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.equal(read(forever()).choice, 2); assert.equal(code(26, 3), S.UNMET); assert.equal(fight(27, 2), 0); assert.equal(read(forever()).searched, 2);
    for (let i = 0; i < 2000 && !done(); i++) {
      if (!read(forever()).chart) { hunt(api); continue; }
      const v = read(forever());
      if (v.event === 0) { const n = nums(call(29, 1).body)[0]; assert.ok(n >= 1 && n <= 6); const after = read(forever()); assert.ok(after.pos >= v.pos && after.pos <= 30 || v.pos === 30); }
      else if (v.event === 1 || v.event === 3) { assert.equal(code(29, 1), S.UNMET); assert.equal(fight(30, 1, true, obey(s, args)), 0); const after = read(forever()); assert.deepEqual([after.event, after.foe], [0, 0]); assert.equal(after.gold, v.gold + args[v.event === 3 ? 12 : 11]); }
      else if (v.event === 2) { assert.equal(v.pos, 15); assert.equal(code(31, i % 2 + 1), 0); if (v.left) assert.notEqual(read(forever()).pos, 15); }
      else if (v.event === 4) { assert.equal(code(32, 1), 0); assert.ok(args.slice(1, 7).includes(read(forever()).gold - v.gold)); assert.equal(read(forever()).event, 0); }
      else if (v.event === 5) { assert.equal(code(33, 1), 0); assert.equal(read(forever()).pos, v.pos - 2); }
      else {
        assert.deepEqual([v.event, v.pos], [6, 29]);
        if (!v.guard) { assert.equal(fight(34, 1), 0); assert.equal(read(forever()).guard, 1); continue; }
        assert.equal(code(34, 1), S.UNMET);
        if (v.gold >= args[17]) { assert.equal(code(34, 2), 0); assert.equal(read(forever()).gold, v.gold - args[17]); }
        else { assert.equal(code(34, 2), S.UNMET); assert.equal(code(34, 3), 0); const after = read(forever()); assert.deepEqual([after.chart, after.searched, after.gold, after.gain], [0, 0, v.gold, 0]); }
      }
    }
    assert.ok(done(), id);
  }
});
test('规则精灵：没按规则打赢不算，换一条规则', t => {
  const api = setup(t, USING[0]), { task, call, forever, state, fight, s } = api, args = task.args; hunt(api);
  for (const rule of [1, 2, 3, 4]) {
    Object.assign(state().walk, { pos: 3, event: 3, foe: 1, rule, pets: [3] }); const before = read(forever()).gold;
    assert.equal(fight(30, 1, true, b => { b.round = rule === 3 ? args[15] + 1 : rule === 4 ? args[16] + 1 : 1; }), 0); assert.deepEqual([read(forever()).event, read(forever()).gold], [3, before]);
    state().walk.rule = rule; assert.equal(fight(30, 1, true, obey(s, args)), 0); assert.deepEqual([read(forever()).event, read(forever()).gold], [0, before + args[12]]);
  }
  Object.assign(state().walk, { event: 3, foe: 1, rule: 2 }); call(30, 1); assert.equal(s.battle.foe.pet.id, task.bosses[4]); assert.ok(s.battle.foe.eff.level.cap > 0);
});
