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
const Mould = require('../src/sactivity/m21.cjs');
const ID = 25, CMD = 45770;
const counts = v => [v[1] & 0xffff, v[1] >>> 16, v[2] & 0xffff, v[2] >>> 16, v[3]];
test('种类 21：打护符、选护符和地图、打赢三只拿通关道具，五种集齐过关', t => {
  const { s, p, d, code, forever, fight, call } = setup(t, ID), [ticket, ...rest] = Mould.items[ID], compass = rest.slice(0, 5), pass = rest.slice(5), need = d.tasks[0].args.slice(8, 13);
  const op = (what, arg) => [CMD, ID, 1, what, arg];
  assert.equal(code(...op(1, 5)), S.NO_ITEM); assert.equal(code(...op(12, 0)), S.NO_ITEM); p.items[ticket] = 500;
  call(...op(1, 5)); assert.equal(s.battle.foe.pet.id, d.tasks[0].bosses[4]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.deepEqual([p.items[ticket], p.items[compass[4]] || 0], [499, 0]);
  assert.equal(fight(op(1, 5)), 0); assert.equal(p.items[compass[4]], 1);
  assert.equal(code(...op(12, 6)), S.UNMET); assert.equal(code(...op(12, 0)), 0); assert.equal(code(...op(12, 1)), S.NO_ITEM); assert.equal(code(...op(12, 5)), 0); assert.deepEqual([forever()[0], p.items[compass[4]]], [2 | 5 << 4, 0]);
  assert.equal(code(...op(14, 1)), S.UNMET); assert.equal(code(...op(12, 7)), 0); assert.equal(forever()[0], 2 | 5 << 4 | 2 << 8);
  // 绿洲免疫特殊攻击；取消规则后没有限制
  call(...op(14, 1)); assert.equal(s.battle.foe.pet.id, d.tasks[0].bosses[5]); const hooks = s.battle.foe.eff.level; assert.equal(hooks.filter(s.battle, s.battle.foe, 100, { m: { category: 2 } }), 0); assert.equal(hooks.filter(s.battle, s.battle.foe, 100, { m: { category: 1 } }), 100); s.battle.over = 'lose'; s.endBattle(0, 0, false);
  const held = p.items[ticket]; assert.equal(code(...op(13, 2)), 0); assert.deepEqual([p.items[ticket], forever()[0] >> 19 & 1], [held - d.tasks[0].args[13], 1]); assert.equal(code(...op(13, 2)), S.UNMET);
  assert.equal(fight(op(14, 1)), 0); assert.equal(forever()[0] >> 16 & 7, 1); assert.equal(code(...op(14, 1)), S.UNMET); fight(op(14, 3)); fight(op(14, 2)); assert.deepEqual([forever()[0], counts(forever())], [0, [0, 8, 0, 0, 0]]); assert.equal(p.items[pass[1]], 1);
  assert.equal(code(...op(12, 0)), S.NO_ITEM); // 护符用掉了
  for (let map = 1; map <= 5; map++) while (counts(forever())[map - 1] < need[map - 1]) {
    fight(op(1, 5)); for (const [what, arg] of [[12, 0], [12, 5], [12, 5 + map]]) assert.equal(code(...op(what, arg)), 0); for (const n of [1, 2, 3]) assert.equal(fight(op(14, n)), 0);
  }
  assert.equal(p.sact[ID].done, 1);
});
test('种类 21：放弃后进度清零；每个放行种类 21 的活动都有道具表', t => {
  const { p, code, forever } = setup(t, ID), [, ...rest] = Mould.items[ID]; p.items[rest[0]] = 1; code(CMD, ID, 1, 12, 0); code(CMD, ID, 1, 12, 1); code(CMD, ID, 1, 12, 8); assert.equal(code(CMD, ID, 1, 13, 1), 0); assert.equal(forever()[0], 0);
  for (const [id, d] of Object.entries(S.designs)) if (d.tasks.some(x => x.mould === 21)) assert.equal(Mould.items[id]?.length, 11, id);
});
