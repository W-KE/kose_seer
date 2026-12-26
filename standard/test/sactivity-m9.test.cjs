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
const Mould = require('../src/sactivity/m9.cjs');
const ID = 8, CMD = 45764;
const counts = v => [v[1] & 0xffff, v[1] >>> 16, v[2] & 0xffff, v[2] >>> 16, v[3]];
test('种类 9：打导航道具、抽地图、按规则打赢三只拿通关道具，五种集齐过关', t => {
  const { s, p, d, code, forever, fight, call } = setup(t, ID), [ticket, ...rest] = Mould.items[ID], compass = rest.slice(0, 5), args = d.tasks[0].args, need = args.slice(80, 85);
  const op = (what, arg) => [CMD, ID, 1, what, arg], held = () => compass.map(id => p.items[id] || 0); p.items[ticket] = 100000;
  assert.equal(fight(op(1, 1)), 0); assert.deepEqual(held(), [1, 0, 0, 0, 0]);
  assert.equal(code(...op(12, 6)), S.UNMET); assert.equal(code(...op(12, 0)), 0); assert.equal(code(...op(12, 1)), 0); assert.equal(code(...op(12, 6)), 0);
  let v = forever()[0]; assert.equal(v >> 4 & 15, 1); assert.ok([1, 2, 3].includes(v >> 8 & 15)); assert.equal(v >>> 24, args[68] + args[69]);
  const state = () => p.sact[ID].tasks[1];
  // 三种规则：不符合的打赢了也不记
  p.bag[0] = P.create(3, 100, 90, { dv: 31, nature: 0 }); state().rule = 1; assert.notEqual(P.pets[3].type, args[85]); assert.equal(fight(op(14, 1)), 0); assert.equal(forever()[0] >> 16 & 7, 0);
  state().rule = 2; assert.equal(fight(op(14, 1), true, b => { b.me.dealt = args[86] + 1; }), 0); assert.equal(forever()[0] >> 16 & 7, 0);
  state().rule = 3; call(...op(14, 1)); const { filter } = s.battle.foe.eff.level; for (let i = 0; i < args[87]; i++) filter(s.battle, s.battle.foe, 1, { crit: true }); s.battle.foe.pet.hp = 0; s.battle.over = 'win'; s.endBattle(p.id, 0, true); assert.equal(forever()[0] >> 16 & 7, 1);
  const before = p.items[ticket]; assert.equal(code(...op(13, 2)), 0); assert.deepEqual([p.items[ticket], forever()[0] >> 12 & 15], [before - args[52], 0]); assert.equal(code(...op(13, 2)), S.UNMET);
  fight(op(14, 2)); fight(op(14, 3)); assert.equal(forever()[0] & 0xffffff, 0); assert.equal(counts(forever()).reduce((a, b) => a + b), 1);
  for (let i = 0; i < 3000 && !p.sact[ID].done; i++) {
    let c = held().findIndex(n => n > 0);
    if (c < 0) { fight(op(1, 1 + i % 5)); c = held().findIndex(n => n > 0); }
    for (const [what, arg] of [[12, 0], [12, c + 1], [12, 6]]) assert.equal(code(...op(what, arg)), 0); state().rule = 0; for (const n of [1, 2, 3]) assert.equal(fight(op(14, n)), 0);
  }
  assert.equal(p.sact[ID].done, 1); assert.ok(counts(forever()).every((n, i) => n >= need[i]));
});
test('种类 9：沙漠通关一次，稀有道具概率加 5；每个种类 9 的活动都有道具表', t => {
  const { p, d, forever } = setup(t, ID); p.sact = { [ID]: { done: 0, gain: 0, tasks: { 1: { deserts: 2 } } } }; assert.equal(forever()[0] >>> 24, d.tasks[0].args[68] + d.tasks[0].args[69] + 10);
  for (const [id, x] of Object.entries(S.designs)) if (x.tasks.some(y => y.mould === 9)) assert.equal(Mould.items[id]?.length, 11, id);
});
