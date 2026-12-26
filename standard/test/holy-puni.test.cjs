'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), H = require('../src/holy-puni.cjs'), Marks = require('../src/marks.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
/** 2026-12-28 是周一；参数是第几天（1 是周一）和北京时间几点。 */
const at = (d, h = 12) => Date.UTC(2026, 11, 27 + d, h - 8) / 1000;
function setup(t, when = at(1)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-holy-')), now = H.clock.now; H.clock.now = () => when; t.after(() => { H.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(3, 100, 77)];
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; };
  const code = (cmd, ...v) => call(cmd, ...v)[0].result, read = (...ids) => nums(call(46046, ids.length, ...ids)[0].body).slice(1);
  /** 开打并直接判胜负；tweak 改结束时的场面。返回错误码或 0。 */
  const fight = (id, won = true, tweak) => {
    const lent = id >= 607 && id <= 609, got = call(lent ? 4517 : 41129, id, ...lent ? [0, 0, 0, 0] : [])[0]; if (got.result) return got.result; const b = s.battle;
    b.over = won ? 'win' : 'lose'; if (won) b.foe.pet.hp = 0; tweak?.(b); sent.length = 0; s.endBattle(won ? p.id : 0, 0, won); return 0;
  };
  return { s, p, sent, call, code, read, fight, go: w => { when = w; } };
}
const level = (p, n) => { p.holy = { level: n, offered: 0, memory: 0, points: 0, army: 0, lamps: 0, locks: 0, record: 0, rings: [0, 0, 0, 0, 0, 0, 0], unbound: 0, day: {} }; };
test('对手都是归档里有的精灵，带着技能', () => {
  for (const [id, f] of Object.entries(H.Rule.foes)) for (const pet of [f.pet].flat()) { assert.ok(P.pets[pet], id); assert.ok(P.defaultMoves(pet, 100).length, id); }
  const mine = H.lent(); assert.equal(P.statsOf(mine)[0], 1607); assert.equal(mine.hp, 1607);
});
test('第一关：四样东西按顺序奉上才过；不够不扣，不能跳过和重复', t => {
  const { p, code, read } = setup(t); p.coins = 100000; p.expPool = 29999; p.items = { 1400352: 50000, 300014: 100 };
  assert.equal(code(46342, 4, 1), 0); assert.equal(p.coins, 0); assert.equal(code(46342, 4, 1), H.UNMET); assert.equal(code(46342, 4, 3), H.UNMET); assert.equal(code(46342, 4, 2), 0); assert.equal(code(46342, 4, 3), H.NO_ITEM); assert.equal(p.expPool, 29999); p.expPool = 30000;
  assert.equal(code(46342, 4, 3), 0); assert.deepEqual(read(4946, 4947), [0, 3]); assert.equal(code(46342, 4, 4), 0); assert.deepEqual(read(4946, 4947), [1, 4]); assert.equal(p.items[300014], 0);
});
test('第二关：借谱尼打三场，每天 10 次；借来的精灵不拿经验，自己的背包不动', t => {
  const { p, fight, read, go } = setup(t); assert.equal(fight(607), H.UNMET); level(p, 1); const before = JSON.stringify(p.bag);
  assert.equal(fight(607), 0); assert.deepEqual(read(4946, 4948, 16649), [1, 1, 1]); for (let i = 0; i < 9; i++) fight(608, false); assert.equal(fight(608), H.LIMIT);
  go(at(2)); assert.deepEqual(read(16649), [0]); assert.equal(fight(608), 0); assert.equal(fight(609), 0); assert.deepEqual(read(4946, 4948), [2, 7]); assert.equal(JSON.stringify(p.bag), before); assert.equal(fight(607), H.UNMET);
});
test('第三关：每胜一场 500，满 3000 过关', t => {
  const { p, fight, read } = setup(t); level(p, 2); for (let i = 0; i < 5; i++) assert.equal(fight(10559), 0); assert.deepEqual(read(4946, 4949, 16650), [2, 2500, 5]); fight(10559); assert.deepEqual(read(4946, 4949), [3, 3000]);
});
test('第四关：赢了还要达成各自的条件', t => {
  const { p, fight, read } = setup(t); level(p, 3);
  fight(10560); assert.deepEqual(read(4950), [0]); fight(10560, true, b => { b.boss.hooks.slain(b, b.foe, b.me, { value: 1001, crit: false }); }); assert.deepEqual(read(4950), [1]);
  fight(10561, true, b => { b.me.pet.hp--; }); assert.deepEqual(read(4950), [1]); P.heal(p.bag[0]); fight(10561); assert.deepEqual(read(4950), [3]);
  fight(10562, true, b => { b.round = 6; }); assert.deepEqual(read(4950), [3]); fight(10562, true, b => { b.round = 5; }); assert.deepEqual(read(4950), [7]);
  fight(10563, true, b => { b.boss.hooks.slain(b, b.foe, b.me, { value: 10, crit: false }); }); assert.deepEqual(read(4950), [7]);
  fight(10563, true, b => { b.boss.hooks.slain(b, b.foe, b.me, { value: 10, crit: true }); }); assert.deepEqual(read(4946, 4950), [4, 15]);
});
test('第五关：打出两样东西启动，十次后可以锁一个，六个全亮过关', t => {
  const { p, fight, code, read } = setup(t); level(p, 4); assert.equal(code(46342, 9, 0), H.NO_ITEM); fight(10564); fight(10565);
  assert.ok(p.items[1714108] >= 1 && p.items[1714109] >= 1); assert.equal(code(46342, 8, 11), H.UNMET); p.items[1714108] = p.items[1714109] = 100;
  H.activate(p, () => 0); assert.deepEqual(read(4951, 121830), [3, 1]); for (let i = 0; i < 9; i++) H.activate(p, () => 0); p.holy.lamps = 7; assert.equal(code(46342, 8, 14), H.UNMET, '没亮的不能锁'); assert.equal(code(46342, 8, 13), 0); assert.deepEqual(read(4951, 4952, 121830), [3 | 4, 4, 0]);
  H.activate(p, () => .999); assert.deepEqual(read(4951), [7], '挑到的两个本来就没亮'); H.activate(p, () => .71); assert.equal(read(4951)[0] & 4, 4, '锁住的不会灭');
  for (let i = 0; i < 100 && read(4946)[0] === 4; i++) code(46342, 9, 0); assert.deepEqual(read(4946, 4951), [5, 63]);
});
test('第六关：每天首胜进一格，输了当天结束，24 个神圣之灵换一格；满了过关，不送谱尼', t => {
  const { p, fight, code, read, go } = setup(t); level(p, 5);
  fight(10566); fight(10566); assert.deepEqual(read(4960), [1], '周一是第四个环'); assert.equal(p.items[1714140], 2);
  fight(10566, false); assert.equal(fight(10566), H.LIMIT); go(at(2)); assert.equal(fight(10566), 0); assert.deepEqual(read(4961), [1]);
  assert.equal(code(46342, 12, 0), H.NO_ITEM); p.items[1714140] = 24; assert.equal(code(46342, 12, 0), 0); assert.deepEqual(read(4961), [2]); assert.equal(p.items[1714140], 0);
  p.holy.rings = [7, 7, 7, 7, 6, 7, 7]; p.items[1714140] = 24; code(46342, 12, 0); assert.deepEqual(read(4946), [6]); assert.ok(![...p.bag, ...p.reserve, ...p.storage].some(x => x.id === 300), '谱尼要玩家自己先有'); assert.equal(fight(10566), H.UNMET);
});
test('超进化：解绑后免费变成圣灵谱尼；过关前、没解绑都不行', t => {
  const { p, code, read, call } = setup(t); const puni = P.create(300, 100, 88); p.bag.unshift(puni); Marks.add(p, 40001); const mark = p.marks.at(-1); mark.mon = 300;
  assert.equal(code(43076, 88, 690), H.UNMET); level(p, 6); assert.equal(code(43076, 88, 690), H.UNMET);
  assert.equal(code(46343, 88, 0, 0, mark.t), 0); assert.equal(mark.mon, 0); assert.deepEqual(read(4945), [32]); assert.equal(code(43076, 88, 690), 0); assert.equal(puni.id, 5000); assert.deepEqual(read(4945), [33]);
  assert.equal(puni.locked, undefined); assert.ok(puni.fifth); assert.deepEqual(nums(call(42033, 1, 5000)[0].body.subarray(0, 4)), [1]);
});
