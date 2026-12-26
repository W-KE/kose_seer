'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id]; p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, code = (cmd, ...v) => call(cmd, ...v).find(m => m.cmd === cmd).result;
  const forever = () => S.moulds[d.tasks[0].mould].forever(S.context(p, id, d.tasks[0], false));
  /** 发一条开打的命令并直接分出胜负。before 在定胜负前改对战里的数。 */
  const fight = (args, won = true, before) => { const result = code(...args); if (!s.battle) return result; const b = s.battle; before?.(b); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; sent.length = 0; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, d, call, code, forever, fight };
}
test('种类 4：借活动精灵打右边三只，三只都赢过过关', t => {
  S.playable[4] ??= S.designs[4]; // 这个活动别的关卡没做完时也能单独测这一关
  const { s, p, d, code, forever, fight, call } = setup(t, 4), [task] = d.tasks, args = n => [45761, 4, 1, 23, n];
  assert.equal(code(45761, 4, 1, 23, 4), S.UNMET); assert.equal(code(45761, 4, 1, 21, 1), S.UNMET);
  call(...args(2)); assert.deepEqual(s.battle.me.pets.map(x => x.id), [task.bosses[0]]); assert.equal(s.battle.foe.pet.id, task.bosses[2]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.deepEqual(forever(), [0]);
  assert.equal(fight(args(2)), 0); assert.deepEqual(forever(), [2]); assert.equal(code(...args(2)), S.UNMET); assert.equal(fight(args(1)), 0); assert.equal(code(...args(3)), S.LIMIT);
  p.sact[4].day.n -= 1; assert.equal(fight(args(3)), 0); assert.deepEqual([forever()[0], p.sact[4].done], [7, 1]);
});
