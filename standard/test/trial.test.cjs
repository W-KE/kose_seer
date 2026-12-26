'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), T = require('../src/trial.cjs'), Marks = require('../src/marks.cjs'), Daily = require('../src/daily.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), DAY = 86400, FIRE = 1721743;
/** 2026-12-28 是周一；参数是北京时间周几（1～7）和几点。 */
const at = (d, h = 12) => Date.UTC(2026, 11, 27 + d, h - 8) / 1000;
function setup(t, when = at(1)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-trial-')), now = T.clock.now; T.clock.now = () => when; t.after(() => { T.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [3, 6].map((id, i) => P.create(id, 100, i + 1));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, reply = (...v) => call(...v).find(m => m.cmd === v[0]), code = (...v) => reply(...v).result;
  const read = (...ids) => nums(reply(46046, ids.length, ...ids).body).slice(1), bits = () => [...reply(42023, 2, 2000037, 2000038).body.subarray(4)];
  const fight = (king, lv, won = true) => { const c = code(42396, 106, king, lv); if (c) return c; const b = s.battle; b.over = won ? 'win' : 'lose'; if (won) b.foe.pet.hp = 0; s.endBattle(won ? p.id : 0, 0, won); return 0; };
  return { s, p, sent, call, reply, code, read, bits, fight, go: w => { when = w; } };
}
test('配置：18 位精灵王各三档，18 种兑换精灵、13 种刻印，对手都带四个技能', () => {
  assert.equal(Object.keys(T.kings).length, 18); const all = Object.values(T.swaps); assert.equal(all.filter(x => x.pet).length, 18); assert.equal(all.filter(x => !x.pet).length, 13);
  for (const [k, v] of Object.entries(T.kings)) { assert.equal(v.levels.length, 3); assert.ok(all.some(x => x.pet === v.pet && x.item === v.levels[0].base[0])); for (const lv of [1, 2, 3]) { const m = T.boss(+k, lv).moves; assert.equal(m.length, 4); assert.equal(m.filter(id => P.moves[id].category === 4).length, T.Rule.foes[lv - 1].status); } }
  for (const x of all) assert.ok(Marks.isMark(x.mark));
});
test('逐档解锁，前九位和后九位的进度分在两个数里', t => {
  const { fight, read } = setup(t); assert.equal(fight(2, 2), T.UNMET); assert.equal(fight(2, 1), 0); assert.equal(fight(2, 3), T.UNMET); fight(2, 2, false); assert.equal(fight(2, 3), T.UNMET); fight(2, 2); fight(11, 1); assert.deepEqual(read(108105, 108106, 18745, 20134), [0b011 << 3, 1 << 3, 4, 4]); assert.equal(fight(19, 1), T.UNMET); assert.equal(fight(1, 4), T.UNMET);
});
test('每天六次，输了也算；北京时间零点恢复，周次数留到周一', t => {
  const { fight, read, go } = setup(t); for (let i = 0; i < 6; i++) fight(1, 1, i > 2); assert.equal(fight(1, 1), T.LIMIT); go(at(1, 23.9)); assert.equal(fight(1, 1), T.LIMIT); go(at(2, 0)); assert.equal(fight(1, 1), 0); assert.deepEqual(read(18745, 20134), [1, 7]); go(at(7, 23)); assert.deepEqual(read(18745, 20134), [0, 7]); go(at(8, 0)); assert.deepEqual(read(20134), [0]);
});
test('产出：平日 9，对应的日子和周六多 15；输了没有', t => {
  const { p, fight, go } = setup(t); fight(1, 1, false); assert.equal(p.items[FIRE] || 0, 0); fight(1, 1); assert.equal(p.items[FIRE], 9); go(at(7)); fight(1, 1); assert.equal(p.items[FIRE], 33); go(at(6)); fight(1, 1); assert.equal(p.items[FIRE], 57); go(at(1)); fight(4, 1); assert.equal(p.items[1721746], 24); assert.equal(p.items[T.SPIRIT] || 0, 0);
});
test('有这位精灵王才另得精魄，数量按表里的几率', t => {
  const { p, fight } = setup(t); p.storage.push(P.create(2739, 1, 99)); fight(1, 1); assert.equal(p.items[T.SPIRIT], 3); fight(2, 1); assert.equal(p.items[T.SPIRIT], 3); const boss = { trial: { king: 1, lv: 3 } }; assert.deepEqual(T.ended(p, boss, true, true, () => .59)[1], [T.SPIRIT, 3]); assert.deepEqual(T.ended(p, boss, true, true, () => .61)[1], [T.SPIRIT, 6]);
});
test('战胜计入每日、每周目标“精灵王试炼”，输了不算', t => {
  const { p, fight } = setup(t); fight(1, 1, false); assert.ok(!p.week?.count[9]); fight(1, 1); assert.equal(p.week.count[9], 1); for (const [period, id] of [[Daily.DAY, 9], [Daily.WEEK, 109]]) assert.ok(JSON.stringify(Daily.view(p, period)).includes(String(id)));
});
test('900 晶石换精灵王，附带专属刻印，第五技能不上锁，可以重复换', t => {
  const { p, code, reply } = setup(t); p.items[FIRE] = 899; assert.equal(code(42395, 109, 39, 1, 0), T.NO_ITEM); p.items[FIRE] = 1800; for (let i = 0; i < 2; i++) assert.equal(code(42395, 109, 39, 1, 0), 0); assert.equal(p.items[FIRE], 0);
  const got = p.storage.filter(x => x.id === 2739); assert.equal(got.length, 2); got[0].level = 75; P.learnFifth(got[0]); assert.equal(got[0].fifth.id, 17299); assert.equal(got[0].locked, undefined); assert.equal(p.marks.filter(m => m.id === 40357).length, 2); assert.equal(code(42395, 109, 999, 1, 0), T.UNMET);
  assert.deepEqual([...reply(42033, 2, 2739, 2787).body], [0, 0, 0, 2, 1, 0]);
});
test('刻印 400 精魄；本期特惠 250，每期一次，周五零点换下一种', t => {
  const { p, code, bits, go } = setup(t, at(4, 23)); p.items[T.SPIRIT] = 5000; const sale = T.offer(), swap = id => { const n = p.items[T.SPIRIT]; assert.equal(code(42395, 109, id, 1, 0), 0); return n - p.items[T.SPIRIT]; }, other = sale === 65 ? 66 : 65;
  assert.equal(swap(other), 400); assert.deepEqual(bits(), [0, 0]); assert.equal(swap(sale), 250); assert.deepEqual(bits(), [0, 1]); assert.equal(swap(sale), 400); go(at(5, 0)); assert.deepEqual(bits(), [0, 0]); assert.equal(T.offer(), sale === 77 ? 65 : sale + 1); assert.equal(swap(T.offer()), 250);
});
test('本周打满 30 次领一次宝箱，下周重来', t => {
  const { p, code, bits, fight, go } = setup(t); for (let d = 1; d <= 5; d++) { go(at(d)); assert.equal(code(42395, 106, 3, 0, 0), T.UNMET); for (let i = 0; i < 6; i++) fight(1, 1, false); } assert.equal(code(42395, 106, 3, 0, 0), 0); assert.equal(p.items[T.SPIRIT], T.Rule.box); assert.deepEqual(bits(), [1, 0]); assert.equal(code(42395, 106, 3, 0, 0), T.TAKEN); go(at(8)); assert.deepEqual(bits(), [0, 0]); assert.equal(code(42395, 106, 3, 0, 0), T.UNMET);
});
test('对战中不能再开战或兑换，全倒下了不能开战也不扣次数', t => {
  const { s, p, code, read } = setup(t); for (const x of p.bag) x.hp = 0; assert.equal(code(42396, 106, 1, 1), 11001); assert.deepEqual(read(18745), [0]); p.bag.forEach(P.heal); assert.equal(code(42396, 106, 1, 1), 0); assert.equal(code(42396, 106, 1, 1), T.UNMET); assert.equal(code(42395, 109, 39, 1, 0), T.UNMET); assert.ok(s.battle);
});
