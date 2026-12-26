'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/sactivity.cjs'), Marks = require('../src/marks.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t, id) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-sact-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, d = S.designs[id]; p.bag = [3, 6, 9, 393, 2189, 2220].map((n, i) => P.create(n, 100, 70 + i, { dv: 31, nature: 0 }));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, reply = (cmd, ...v) => call(cmd, ...v).find(m => m.cmd === cmd), code = (...v) => reply(...v).result;
  const read = (...ids) => nums(call(46046, ids.length, ...ids)[0].body).slice(1), forever = n => read(...d.tasks[n - 1].forever);
  /** 发一条开打的命令并直接分出胜负。round 是打赢时的回合数。 */
  const fight = (args, won = true, round = 1) => { const m = reply(...args); if (!s.battle) return m.result; const b = s.battle; b.round = round; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; sent.length = 0; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  return { s, p, d, sent, call, reply, code, read, forever, fight };
}
const nextDay = (p, id) => { p.sact[id].day.n -= 1; };
test('配置：放行的活动每一关都做好了，对手、道具、精灵都在', () => {
  for (const id of S.Rule.open) {
    const d = S.playable[id]; assert.ok(d, `${id}`); assert.ok(P.pets[d.power.pet]); if (d.power.item) { assert.equal(d.power.count.length, 3); assert.ok(S.probs[d.power.prob]); } if (d.origin) assert.ok(P.pets[d.origin]);
    for (const t of d.tasks) { assert.ok(S.moulds[t.mould], `${id} 第 ${t.id} 关种类 ${t.mould}`); assert.ok(t.forever.length); for (const b of t.bosses) assert.ok(P.pets[b] && S.movesOf(b, 1).length, `${b}`); }
  }
  for (const v of Object.values(S.Rule.foes)) assert.ok(v.hp > 0 && v.hit > 0);
});
test('查梅洛第一关：抽两边、用借来的精灵打；右边三只都赢过就过关', t => {
  const { s, p, d, code, forever, fight, call, reply, read } = setup(t, 54), [task] = d.tasks; assert.equal(code(45772, 54, 1, 3, 1), S.UNMET);
  const draw = side => nums(reply(45772, 54, 1, 2, side).body)[0]; const left = draw(1), right = draw(2); assert.deepEqual(forever(1), [left | right << 8]); assert.equal(draw(1), left);
  const mine = p.bag[0].exp; call(45772, 54, 1, 3, 1); assert.deepEqual(s.battle.me.pets.map(x => x.id), [task.bosses[left - 1]]); assert.equal(s.battle.foe.pet.id, task.bosses[2 + right]); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.equal(p.bag[0].exp, mine); assert.deepEqual(forever(1), [0]);
  for (let won = 0, i = 0; won < 3; i++) { assert.ok(i < 9); draw(1); draw(2); if (fight([45772, 54, 1, 3, 1], true) === S.LIMIT) { nextDay(p, 54); continue; } won++; }
  assert.deepEqual(read(d.value), [1]);
});
test('每天次数读得到，用完回提示', t => { const { d, p, code, fight, reply, read } = setup(t, 54); for (let i = 0; i < 3; i++) { reply(45772, 54, 1, 2, 1); reply(45772, 54, 1, 2, 2); assert.equal(fight([45772, 54, 1, 3, 1], false), 0); } assert.deepEqual(read(...d.tasks[0].daily), [3]); reply(45772, 54, 1, 2, 1); reply(45772, 54, 1, 2, 2); assert.equal(code(45772, 54, 1, 3, 1), S.LIMIT); nextDay(p, 54); assert.deepEqual(read(...d.tasks[0].daily), [0]); });
test('没轮到的关卡不能打', t => { const { code } = setup(t, 54); assert.equal(code(45778, 54, 2, 11, 1), S.UNMET); assert.equal(code(45778, 54, 3, 13, 1), S.UNMET); });
test('查梅洛第二关：正好在抽到的回合打赢才算，胜五场过关', t => {
  const { p, d, code, forever, fight, call, s, read } = setup(t, 54); p.sact = { 54: { done: 1, gain: 0, tasks: {} } };
  const draw = () => { call(45778, 54, 2, 11, 1); const v = forever(2)[0]; return { boss: v & 255, need: v >> 8 & 255, wins: v >> 16 }; };
  let v = draw(); assert.ok(v.boss >= 1 && v.boss <= 8 && v.need >= d.tasks[1].args[2] && v.need <= d.tasks[1].args[3]); call(45778, 54, 2, 11, 2); assert.equal(s.battle.foe.pet.id, d.tasks[1].bosses[v.boss - 1]); assert.equal(s.battle.boss.limit, v.need); s.battle.over = 'lose'; s.endBattle(0, 0, false);
  v = draw(); fight([45778, 54, 2, 11, 2], true, v.need - 1); assert.equal(draw().wins, 0);
  for (let i = 0; i < 12 && read(d.value)[0] < 2; i++) { v = draw(); if (fight([45778, 54, 2, 11, 2], true, v.need) === S.LIMIT) nextDay(p, 54); }
  assert.deepEqual(read(d.value), [2]); assert.ok(code(45778, 54, 2, 11, 2) !== 0);
});
test('查梅洛第三关：线索、开锁、挖格子、加攻击，最后沿对的路逃出去', t => {
  const { p, d, forever, fight, call, reply, code, read, s } = setup(t, 54); p.sact = { 54: { done: 2, gain: 0, tasks: {} } }; assert.deepEqual(forever(3), Array(8).fill(0)); call(45778, 54, 3, 13, 1);
  const state = () => p.sact[54].tasks[3], again = args => { if (fight(args, true) === S.LIMIT) { nextDay(p, 54); fight(args, true); } };
  assert.ok(forever(3)[0] >> 21 & 1); for (let i = 0; i < 60 && (forever(3)[2] >> 4 & 63) !== 63; i++) again([45778, 54, 3, 14, 1]); assert.equal(forever(3)[2] >> 4 & 63, 63);
  const right = [12, 16, 20].map(n => forever(3)[2] >> n & 15), wrong = [1, 2, 3, 4, 5, 6].filter(x => !right.includes(x)), guess = a => nums(reply(45778, 54, 3, 16, a[0] | a[1] << 4 | a[2] << 8).body)[0];
  assert.equal(guess(wrong), 0); assert.equal(forever(3)[2] >> 24 & 15, 1); assert.equal(forever(3)[1] & 0xfff, wrong[0] | wrong[1] << 4 | wrong[2] << 8); assert.equal(guess(right), 1); assert.equal(forever(3)[0] & 1, 1);
  nextDay(p, 54); assert.equal(fight([45778, 54, 3, 17, 1], true, 3), 0); const steps = state().steps; assert.equal(steps, 3); assert.equal(code(45778, 54, 3, 17, 1), 0); assert.ok(s.battle.boss.limit >= 6 && s.battle.boss.limit <= 9, '步数战对手 6～9 回合逃跑'); s.battle.over = 'lose'; s.endBattle(0, 0, false); assert.equal(state().steps, steps); const next = state().cur % 10 === 0 ? state().cur - 1 : state().cur + 1; assert.equal(code(45778, 54, 3, 18, next), 0); assert.deepEqual([state().cur, state().steps], [next, steps - 1]); assert.equal(code(45778, 54, 3, 18, next + 25), S.UNMET);
  state().found = 3; again([45778, 54, 3, 19, 1]); assert.equal(forever(3)[0] >> 8 & 255, 10);
  const wrongRoad = state().right % 3 + 1; call(45778, 54, 3, 20, wrongRoad); for (let i = 0; i < 12 && state().road; i++) again([45778, 54, 3, 21, 1]); assert.equal(state().road, 0); assert.equal(nums(reply(41206, 1, 1025).body)[1] & 255, 1); assert.deepEqual(read(d.value), [2]);
  call(45778, 54, 3, 20, state().right); nextDay(p, 54); call(45778, 54, 3, 21, 1); assert.equal(s.battle.me.pets.length, 3); s.battle.over = 'lose'; s.endBattle(0, 0, false); for (let i = 0; i < 12 && read(d.value)[0] < 3; i++) again([45778, 54, 3, 21, 1]); assert.deepEqual(read(d.value), [3]);
});
test('输得太多会被追上', t => { const { p, fight, call, reply } = setup(t, 54); p.sact = { 54: { done: 2, gain: 0, tasks: {} } }; call(45778, 54, 3, 13, 1); call(45778, 54, 3, 20, 1); for (let i = 0; i < 4 && p.sact[54].tasks[3].road; i++) fight([45778, 54, 3, 21, 1], i === 0); assert.equal(p.sact[54].tasks[3].road, 0); assert.equal(nums(reply(41206, 1, 1025).body)[1] & 255, 2); });
test('通关领查梅洛，特性、第五技能锁着；打能力提升攒道具开刻印、第五技能、特性', t => {
  const { s, p, d, code, call, read, fight } = setup(t, 54), w = d.power; assert.equal(code(45759, 54, 10), S.UNMET); p.sact = { 54: { done: 3, gain: 0, tasks: {} } }; assert.equal(code(45759, 54, 4, 0), S.UNMET);
  const got = call(45759, 54, 10); assert.ok(got.some(m => m.cmd === 8004)); const pet = p.storage.at(-1); assert.deepEqual([pet.id, pet.locked, pet.fifth], [4119, { trait: 1, fifth: 1 }, undefined]); assert.equal(code(45759, 54, 10), S.TAKEN); assert.deepEqual(read(w.gain), [1]);
  assert.equal(code(45759, 54, 1), S.UNMET); pet.level = 100; p.bag[0] = pet; assert.equal(code(45759, 54, 1), S.NO_ITEM);
  for (const [i, low, high] of [[0, 1, 1], [1, 2, 4], [2, 4, 6]]) { const before = p.items[w.item] || 0; assert.equal(fight([45759, 54, 4 + i, 0]), 0); const n = p.items[w.item] - before; assert.ok(n >= low && n <= high, `${i}: ${n}`); }
  assert.deepEqual(read(w.times), [3]); assert.equal(code(45759, 54, 4, 0), S.LIMIT);
  p.items[w.item] = 45; for (const op of [1, 2, 3]) assert.equal(code(45759, 54, op), 0); assert.deepEqual([p.items[w.item], pet.locked, !!pet.fifth, read(w.gain)[0]], [0, undefined, true, 15]); assert.ok(Marks.list(p).some(m => m.id === w.mark)); assert.equal(code(45759, 54, 1), S.TAKEN);
});
test('没有能力提升的活动：领到的精灵直接开好，兑换和提升对战都拒绝', t => {
  const { p, d, code, call } = setup(t, 98); assert.ok(!d.power.item); p.sact = { 98: { done: 3, gain: 0, tasks: {} } }; call(45759, 98, 10); const pet = p.storage.at(-1); assert.deepEqual([pet.id, pet.locked], [d.power.pet, undefined]); p.bag[0] = pet;
  for (const op of [1, 2, 3, 4]) assert.equal(code(45759, 98, op, 0), S.UNMET); assert.ok(Object.values(p.items).every(Number.isFinite));
});
