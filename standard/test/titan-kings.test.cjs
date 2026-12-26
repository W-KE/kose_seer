'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), T = require('../src/titan.cjs'), K = require('../src/kings.cjs'), Marks = require('../src/marks.cjs'), Daily = require('../src/daily.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), DUST = 1400352, DOUBLE = 1400152, MODULE = 1400153;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-titan-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [3, 6].map((id, i) => P.create(id, 100, i + 1));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, code = (...v) => call(...v).find(m => m.cmd === v[0])?.result, read = (...ids) => nums(call(46046, ids.length, ...ids)[0].body).slice(1);
  /** 直接判胜负。kills 打倒几只，held 是坚持到最后。 */
  const over = (won, { round = 3, kills, held = false, final = {} } = {}) => { const b = s.battle; b.over = won ? 'win' : 'lose'; b.round = round; b.held = held; b.final = final; b.foe.pets.forEach((x, i) => { if (i < (kills ?? (won && !held ? 99 : 0))) x.hp = 0; }); sent.length = 0; s.endBattle(won ? p.id : 0, 0, won && !held); };
  return { s, p, sent, call, code, read, over };
}
/** 从第一阶段打到 step，每场都赢。 */
function advance(x, mode, step) { assert.equal(x.code(42395, 104, 1, mode, 0), 0); if (step > 1) { assert.equal(x.code(42396, 104, mode, 1), 0); x.over(true); } if (step > 2) { assert.equal(x.code(42396, 104, mode, 2), 0); x.over(true); } if (step > 3) T.run(x.p).step = 4; }
test('矿洞配置：三种难度，奖励都认得，攒满也装得进面板的 20 格', () => {
  assert.equal(T.modes.length, 3); for (const m of T.modes) { const ids = [m.guard, m.miners.out, m.last].flatMap(([a, b]) => [a, ...b]).concat(m.map.show.map(v => v[1])); for (const id of ids) { const [kind, real] = T.rewards[id]; assert.equal(Marks.isMark(real), kind === 2); } assert.ok(m.map.show.length < 16 && m.map.show.reduce((n, v) => n + v[0], 0) < m.map.size); assert.ok(m.map.show.reduce((n, [c, id]) => n + (T.rewards[id][1] === DUST ? 0 : c), 3) <= 20); }
});
test('矿洞：逐级解锁，按阶段走，不能跳', t => {
  const x = setup(t); assert.equal(x.code(42395, 104, 1, 2, 0), T.UNMET); assert.equal(x.code(42396, 104, 1, 1), T.UNMET); advance(x, 1, 1); assert.equal(x.code(42395, 104, 1, 1, 0), T.UNMET); assert.deepEqual(x.read(18724, 18725), [0, 1 | 1 << 8]); assert.equal(x.code(42396, 104, 1, 2), T.UNMET);
  x.code(42396, 104, 1, 1); assert.equal(x.s.battle.foe.pets.length, 2); x.over(false); assert.deepEqual(x.read(18725), [257]); x.code(42396, 104, 1, 1); x.over(true); assert.deepEqual(T.run(x.p).got, [1]); assert.deepEqual(x.read(18725, 18737), [1 | 2 << 8, 160000]); // 第二次才赢，没有额外奖励
  assert.ok(!x.p.items[DUST] || x.p.items[DUST] < 160000, '战利品先攒着');
});
test('矿工：打几只算几只，剩下的回合接着打，用完就进下一阶段', t => {
  const x = setup(t); advance(x, 1, 2); x.code(42396, 104, 1, 2); assert.equal(x.s.battle.foe.pets.length, 6); assert.equal(x.s.battle.boss.limit, 15); x.over(false, { round: 5, kills: 2 }); assert.deepEqual(x.read(18725, 18726), [1 | 2 << 8, 5 | 2 << 8]);
  x.code(42396, 104, 1, 2); assert.equal(x.s.battle.foe.pets.length, 4); assert.equal(x.s.battle.boss.limit, 10); x.over(false, { round: 10, kills: 1 }); assert.deepEqual(x.read(18725), [1 | 3 << 8]); assert.equal(T.run(x.p).got.filter(id => id === 6).length, 3); assert.ok(!T.run(x.p).got.some(id => id > 6));
});
test('采矿：只能走相邻没走过的格子，不能横穿到下一行；步数用完或走不通就结束', t => {
  const x = setup(t); advance(x, 1, 3); const r = T.run(x.p); assert.deepEqual(x.read(18727, 18728, 18729), [1 << 8, 1, 0]); assert.equal(x.code(42395, 104, 2, 3, 0), T.UNMET); r.at = 5; r.seen = [5]; assert.ok(!T.exits(r).includes(6)); r.at = 0; r.seen = [0]; r.cells[1] = 2; const before = r.got.length;
  assert.equal(x.code(42395, 104, 2, 2, 0), 0); assert.deepEqual(r.got.slice(before), [46]); assert.equal(x.code(42395, 104, 2, 1, 0), T.UNMET); assert.deepEqual(x.read(18727, 18728), [1 | 2 << 8, 3]); assert.equal(x.read(18739 + Math.floor((r.got.filter(id => T.rewards[id][1] !== DUST).length - 1) / 4))[0] !== 0, true);
  assert.equal(x.read(18730)[0] >>> 4 & 15, 2); r.seen = [0, 1, 7, 8, 3, 2].filter(c => c !== 2); r.at = 1; assert.equal(x.code(42395, 104, 2, 3, 0), 0); assert.equal(r.step, 4, '四面都走过了');
});
test('采矿：真的走完步数', t => { const x = setup(t); advance(x, 1, 3); const r = T.run(x.p); for (let i = 1; i < 30 && r.step === 3; i++) { const row = Math.floor(i / 6), c = row % 2 ? row * 6 + 5 - i % 6 : i; assert.equal(x.code(42395, 104, 2, c + 1, 0), 0); } assert.equal(r.walked, 25); assert.equal(r.step, 4); });
test('首领：坚持到最后也算过关，战利品一次发完，记一次、解锁下一档', t => {
  const x = setup(t); advance(x, 1, 4); T.run(x.p).got = [1, 46, 2]; const dust = x.p.items[DUST] || 0, wins = x.p.week.count[14]; x.code(42396, 104, 1, 4); assert.ok(x.s.battle.boss.hold); x.over(true, { held: true, round: 10 }); assert.equal(x.p.week.count[14], wins, '没打倒不算击败');
  assert.equal(x.p.items[DUST] - dust, 380000); assert.equal(x.p.items[1800001], 2); assert.equal(x.p.marks.filter(m => m.id === 40911).length, 2); assert.equal(x.sent.filter(m => m.cmd === 8004).length, 1); assert.deepEqual(x.read(108059, 18724, 18725), [1, 1, 0]); assert.equal(x.p.week.count[2], 1); assert.equal(x.code(42395, 104, 1, 1, 0), T.LIMIT);
});
test('首领：两次都没坚持住，只剩泰坦之灵，不算通关', t => {
  const x = setup(t); advance(x, 1, 4); T.run(x.p).got = [1, 46, 2]; x.code(42396, 104, 1, 4); x.over(false); assert.deepEqual(x.read(201546, 18725), [1, 1 | 4 << 8]); const dust = x.p.items[DUST] || 0; x.code(42396, 104, 1, 4); x.over(false); assert.equal(x.p.items[DUST] - dust, 160000); assert.ok(!x.p.items[1800001] && !x.p.marks?.length); assert.deepEqual(x.read(108059, 18724), [0, 1]); assert.ok(!x.p.week.count[2]);
});
test('更换难度作废这一趟，不扣次数；过了零点也清空', t => { const x = setup(t); advance(x, 1, 2); assert.equal(x.code(42395, 104, 3, 0, 0), 0); assert.deepEqual(x.read(18724, 18725), [0, 0]); advance(x, 1, 1); x.code(42396, 104, 1, 1); x.p.titan.day.date = '2000-1-1'; x.over(true); assert.deepEqual(x.read(18725), [0]); });
test('矿洞扫荡：通关过才行，激励模组翻倍', t => {
  const x = setup(t); x.p.items[MODULE] = 1; assert.equal(x.code(42395, 104, 6, 1, 0), T.UNMET); x.p.titan.top = 1; x.p.items[DOUBLE] = 1; assert.equal(x.code(42395, 104, 4, 1, 0), 0); assert.equal(x.code(42395, 104, 7, 1, 0), 0); assert.deepEqual([...x.call(42023, 2, 640, 8830)[0].body.subarray(4)], [1, 1]);
  const got = x.call(42395, 104, 6, 1, 0); assert.ok(got.some(m => m.cmd === 8004)); assert.equal(x.p.items[MODULE], 0); assert.equal(x.p.items[DOUBLE], 0); assert.ok(x.p.items[DUST] >= 2 * (160000 + 240000 + 220000 + 9 * 60000)); assert.equal(x.p.marks.length, 12); assert.equal(x.p.week.count[2], 1); assert.equal(x.code(42395, 104, 6, 1, 0), T.LIMIT);
});
test('对战：坚持到规定回合判赢，但没有打倒', () => {
  const me = P.create(3, 100, 1), foe = P.create(6, 100, 0), b = new Battle({ userId: 1, bag: [me], enemy: foe, boss: { hp: 99999, limit: 2, hold: true }, random: () => .5 }); for (let i = 0; i < 2; i++) { me.hp = b.me.stats[0]; b.turn(me.moves[1].id); } assert.equal(b.over, 'win'); assert.ok(b.held); assert.equal(b.final.m, undefined);
});
test('对战：记下最后一击和当时的体力', () => {
  const me = P.create(3, 100, 1), foe = P.create(6, 5, 0), hit = me.moves.find(m => P.moves[m.id].category !== 4), b = new Battle({ userId: 1, bag: [me], enemy: foe, random: () => .5 }); b.me.stages[0] = 1; b.turn(hit.id); assert.equal(b.over, 'win'); assert.equal(b.final.m, b.moveOf(b.me, hit.id)); assert.equal(typeof b.final.crit, 'boolean'); assert.ok(b.final.raised);
});
test('神王殿：每天选一次难度，三条条件不重样，面板的数对得上', t => {
  const x = setup(t); assert.deepEqual(x.read(11410, 11411), [0, 0]); assert.equal(x.code(41129, 17423), K.UNMET); assert.equal(x.code(45767, 32, 4), K.UNMET); assert.equal(x.code(45767, 32, 1), 0); assert.equal(x.code(45767, 32, 2), K.UNMET); assert.notEqual(x.code(45767, 33, 1), 0);
  assert.equal(K.challenge({ bag: x.p.bag, kings: structuredClone(x.p.kings) }, 17423).boss.pet, 3045, '面板把六界神王排在第一个');
  const d = x.p.kings; for (const r of d.rules) assert.equal(new Set(r).size, 3); d.stars[1] = 2; d.rules[1] = [1, 10, 3]; const [state, a, , , last] = x.read(11410, 11411, 11412, 11413, 11414); assert.equal(state, 1); assert.equal(a >>> 16, 2 | 1 << 4 | 10 << 8 | 3 << 12); assert.equal(last >>> 16, 0); assert.ok(last > 0);
});
test('神王殿：照条件赢才亮星，三星给印记，全满另给；24 次用完为止', t => {
  const x = setup(t); x.code(45767, 32, 1); const d = x.p.kings; d.rules = d.rules.map(() => [1, 9, 6]); const win = (at, o) => { const c = x.code(41129, 17423 + at); if (c) return c; x.over(true, o); return 0; }, blow = m => ({ round: 5, final: { m } });
  win(0, blow({ category: 2 })); assert.equal(d.stars[0], 0); assert.equal(x.p.week.count[7], 1); win(0, blow({ category: 1 })); assert.equal(d.stars[0], 1); win(0, { round: 4 }); win(0, { round: 3 }); win(0, { final: { full: true } }); assert.equal(d.stars[0], 3); assert.equal(x.p.items[K.IMPRINT], 5); assert.equal(x.code(41129, 17423), K.UNMET); assert.equal(x.code(41129, 17430), K.UNMET); assert.equal(d.times, 5);
  d.stars = [3, 3, 3, 3, 3, 3, 2]; win(6, { final: { full: true } }); assert.equal(x.p.items[K.IMPRINT], 25); d.stars[0] = 0; d.times = 24; assert.equal(win(0), K.LIMIT); d.date = ''; assert.deepEqual(x.read(11410), [0]);
});
test('神王殿：十条条件', () => {
  const m = o => ({ m: { category: 1, priority: 0, ...o } }), ok = [m(), m({ category: 2 }), { ...m(), crit: true }, m({ priority: 1 }), m({ mustHit: true }), { full: true }, { raised: true }, { round: 7 }, { round: 3 }, { used: 3 }], no = [m({ category: 2 }), m(), m(), m(), m(), {}, {}, { round: 6 }, { round: 4 }, { used: 4 }]; K.RULES.forEach((f, i) => { assert.ok(f(ok[i]), `${i}`); assert.ok(!f(no[i]), `${i}`); });
});
test('界神印记换抗性道具', t => { const x = setup(t); assert.equal(x.code(2901, 13070), K.NO_ITEM); x.p.items[K.IMPRINT] = 30; const r = x.call(2901, 13070).find(m => m.cmd === 2901); assert.deepEqual(nums(r.body).slice(5, 8), [1, 1706927, 10]); assert.equal(x.p.items[1706927], 10); assert.equal(x.code(2901, 13072), 0); assert.equal(x.p.items[K.IMPRINT], 0); });
