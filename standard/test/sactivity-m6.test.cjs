'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs');
/** 用到这种关卡的活动。别的关卡还没做完的活动也在这里放行，只测这一关。 */
const USING = Object.keys(S.designs).filter(id => S.designs[id].tasks.some(t => t.mould === 6));
function setup(t, id) {
  S.playable[id] ??= S.designs[id];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, task = S.designs[id].tasks.find(x => x.mould === 6);
  p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 })); p.sact = { [id]: { done: task.id - 1, gain: 0, tasks: {} } };
  const call = (op, arg = 0) => { const b = Buffer.alloc(16); [+id, task.id, op, arg].forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd: S.moulds[6].cmd, body: b }); return sent.find(m => m.cmd === S.moulds[6].cmd); }, code = (...v) => call(...v).result;
  const context = () => S.context(p, id, task, false), forever = () => S.moulds[6].forever(context()), done = () => p.sact[id].done >= task.id, nextDay = () => { if (p.sact[id].day) p.sact[id].day.n -= 1; };
  /** 发一条开打的命令并直接分出胜负。次数用完就当过了一天。 */
  const fight = (op, arg, won = true, round = 1) => { let m = call(op, arg); if (m.result === S.LIMIT) { nextDay(); m = call(op, arg); } if (!s.battle) return m.result; const b = s.battle; b.round = round; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, id: +id, task, call, code, context, forever, done, nextDay, fight };
}
const nibbles = (f, at) => Array.from({ length: 16 }, (_, i) => f[at + (i >> 3)] >>> i % 8 * 4 & 15);
const shiqi = f => Array.from({ length: 16 }, (_, i) => f[7 + (i >> 2)] >>> i % 4 * 8 & 255);
const ITEMS = { 5: 1720939, 6: 1720941, 15: 1721205, 33: 1721995 };
/** 占下所有空白领地。 */
function occupy({ fight, forever }) { nibbles(forever(), 1).forEach((v, i) => { if (!v) assert.equal(fight(4, i + 1), 0); }); }
test('领地争夺：占领、雇佣派驻、连胜首领、叛变重来、士气累加到过关（每个用它的活动）', t => {
  assert.ok(USING.length);
  for (const id of USING) {
    const x = setup(t, id), { s, p, task, code, call, context, forever, done, nextDay, fight } = x, args = task.args, mine = args[2], item = ITEMS[id];
    assert.equal(code(4, 1), S.UNMET); call(3, 1); assert.equal(forever()[0], 256); call(3, 2); assert.equal(forever()[0], 768);
    const cells = nibbles(forever(), 1); assert.equal(cells.filter(v => !v).length, 8); assert.equal(code(7, 1), S.UNMET); assert.equal(code(4, cells.indexOf(mine) + 1), S.UNMET); assert.equal(code(5, 1), S.NO_ITEM);
    // 两只金币精灵都打赢才给金币
    call(8, 1); assert.equal(s.battle.foe.pet.id, task.bosses[12]); s.battle.over = 'lose'; s.endBattle(0, 0, false);
    fight(8, 1); assert.equal(forever()[11], 1); assert.equal(code(8, 1), S.UNMET); assert.equal(p.items[item] || 0, 0); fight(8, 2); assert.equal(forever()[11], 0); assert.ok(p.items[item] >= args[29] && p.items[item] <= args[30]);
    p.items[item] = 100; const home = cells.indexOf(mine) + 1; assert.equal(code(6, home << 8 | 1), S.UNMET); call(5, 1); assert.equal(p.items[item], 100 - args[3]); assert.equal(code(5, 1), S.UNMET);
    call(6, home << 8 | 1); assert.equal(nibbles(forever(), 1)[home - 1], 3); assert.equal(forever()[5], 2); assert.equal(shiqi(forever())[home - 1], 100);
    const blank = nibbles(forever(), 1).indexOf(0); call(4, blank + 1); assert.equal(s.battle.foe.pet.id, task.bosses[9 + (forever()[3 + (blank >> 3)] >>> blank % 8 * 4 & 15)]); s.battle.over = 'lose'; s.endBattle(0, 0, false);
    occupy(x); call(7, 1); assert.equal(forever()[0] & 255, 1); assert.equal(code(4, 1), S.UNMET);
    // 中途输了重新连胜
    nextDay(); call(10, 1); assert.equal(s.battle.foe.pet.id, task.bosses[8]); assert.equal(s.battle.me.pets.length, +id === 15 || +id === 33 ? 1 : 6); s.battle.over = 'lose'; s.endBattle(0, 0, false);
    fight(10, 1, true, 3); assert.equal(forever()[6], (3 << 16 | 1) >>> 0); fight(10, 1, false); assert.equal(forever()[6], 0);
    // 回合很多：拿最低一档士气，随机数偏高时叛变
    const random = Math.random; t.after(() => { Math.random = random; }); Math.random = () => 0.999;
    for (let i = 0; i < args[20]; i++) assert.equal(fight(10, 1, true, 100), 0);
    Math.random = random; assert.ok(!done()); assert.equal(forever()[0], 768); assert.equal(forever()[5], 0); assert.ok(S.moulds[6].info(context())[1025] > 0);
    assert.deepEqual(p.sact[id].tasks[task.id].morale, Array(16).fill(args[25])); assert.equal(shiqi(forever())[nibbles(forever(), 1).indexOf(mine)], Math.min(100, args[31] + args[25]));
    // 士气累加，多来几次一定能过
    for (let round = 0; round < 20 && !done(); round++) { occupy(x); call(7, 1); for (let i = 0; i < args[20]; i++) assert.equal(fight(10, 1), 0); }
    assert.ok(done(), id); assert.equal(code(10, 1), S.UNMET);
  }
});
test('两个面板合着算每天的次数', t => { const { s, task, code, call, context, nextDay } = setup(t, USING[0]); call(3, 1); for (let i = 0; i < task.args[0]; i++) { call(8, 1); s.battle.over = 'lose'; s.endBattle(0, 0, false); } assert.equal(code(8, 2), S.LIMIT); assert.deepEqual(S.moulds[6].daily(context()), [task.args[0], task.args[0]]); nextDay(); call(8, 2); assert.ok(s.battle); });
