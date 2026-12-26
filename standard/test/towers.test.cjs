'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), T = require('../src/towers.cjs'), W = require('../src/wish.cjs'), Spet = require('../src/spet.cjs'), Daily = require('../src/daily.cjs'), Marks = require('../src/marks.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), { STUDY, EXP, BRAVE } = T;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-towers-')), now = W.clock.now; t.after(() => { W.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [3, 6].map((id, i) => P.create(id, 100, i + 1));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, reply = (...v) => call(...v).find(m => m.cmd === v[0]), code = (...v) => reply(...v).result;
  const read = (...ids) => nums(reply(46046, ids.length, ...ids).body).slice(1), bits = (...ids) => [...reply(42023, ids.length, ...ids).body.subarray(4)];
  /** 直接判胜负，round 是用了几回合。 */
  const fight = (kind, floor, won = true, round = 99) => { const c = code(42396, kind, floor, 1); if (c) return c; const b = s.battle; b.over = won ? 'win' : 'lose'; b.round = round; sent.length = 0; s.endBattle(won ? p.id : 0, 0, won); return 0; };
  const progress = kind => nums(reply(42397, kind).body), fresh = () => { p.towers.day.date = '2000-1-1'; };
  return { s, p, sent, call, reply, code, read, bits, fight, progress, fresh };
}
test('三座塔：层数、对手、产出齐全，对手都有技能', () => {
  assert.deepEqual([STUDY, EXP, BRAVE].map(k => T.towers[k].floors.length), [6, 6, 30]);
  for (const k of [STUDY, EXP, BRAVE]) T.towers[k].floors.forEach((f, i) => { assert.ok(f.rounds > 0 && f.out.length); const team = T.foes(k, i + 1); assert.equal(new Set(team.map(x => x.catchTime)).size, f.foes.length); for (const x of team) assert.ok(x.moves.length && x.hp > 0 && x.level <= 100); });
});
test('一场连打一队：倒下一只，结算之后换上下一只，全倒下才赢', t => {
  const { s, p, sent, call, code } = setup(t); assert.equal(code(42396, EXP, 1, 1), 0); const b = s.battle, team = b.foe.pets; assert.equal(team.length, 3); p.bag[0].ev = [0, 252, 0, 252, 0, 6];
  const seen = []; for (let i = 0; s.battle && i < 60; i++) {
    if (b.foe.pet.hp > 1) b.foe.pet.hp = 1; for (const x of p.bag) P.heal(x); call(2405, b.me.pet.moves.find(m => P.moves[m.id].category !== 4).id); const cmds = sent.map(m => m.cmd), at = cmds.indexOf(2407);
    if (at >= 0) { assert.ok(at > cmds.indexOf(2505)); const body = nums(sent[at].body); assert.equal(body[0], 0); seen.push(body[1]); assert.equal(b.foe.stats[0], b.foe.pet.hp); }
  }
  assert.equal(s.battle, null); assert.deepEqual(seen, team.slice(1).map(x => x.id)); assert.deepEqual(sent.map(m => m.cmd).filter(c => [2505, 2506, 8004].includes(c)), [2505, 2506, 8004]); assert.equal(p.week.count[Daily.KIND.WIN], 3); assert.equal(p.week.count[Daily.KIND.EXP], 1);
});
test('通关才开放下一层、才算次数；两个训练场每天两次，勇者之塔五次', t => {
  const { fight, progress, read, fresh } = setup(t); assert.equal(fight(EXP, 2), T.UNMET); fight(EXP, 1, false); assert.deepEqual(progress(EXP), [0, 0, 0, 6, ...Array(12).fill(0)]); fight(EXP, 1); fight(EXP, 2); assert.deepEqual(progress(EXP).slice(0, 4), [2, 0, 2, 6]); assert.equal(fight(EXP, 3), T.LIMIT);
  assert.equal(fight(STUDY, 1), 0); for (let i = 1; i <= 5; i++) assert.equal(fight(BRAVE, i), 0); assert.equal(fight(BRAVE, 6), T.LIMIT); assert.deepEqual(read(108048, 108049, 18709), [5, 0, 5]); fresh(); assert.equal(fight(BRAVE, 6), 0); assert.equal(fight(EXP, 7), T.UNMET); assert.deepEqual(read(108048, 18709), [6, 1]);
});
test('产出照表；激励模组翻倍一次扣一个，用完自动关', t => {
  const { p, fight, code, bits, fresh } = setup(t), pool = p.expPool || 0; fight(EXP, 1); assert.equal(p.expPool - pool, 300000); assert.equal(code(42395, EXP, 1, 1, 0), T.NO_ITEM); p.items[T.DOUBLE] = 1; assert.equal(code(42395, EXP, 1, 1, 0), 0); assert.deepEqual(bits(637, 639, 636), [0, 1, 0]);
  fight(EXP, 1); assert.equal(p.expPool - pool, 900000); assert.equal(p.items[T.DOUBLE], 0); assert.deepEqual(bits(639), [0]);
  p.items[T.DOUBLE] = 9; p.towers[STUDY] = { top: 5, sweep: 0, kills: {}, double: true }; fresh(); fight(STUDY, 6); fight(STUDY, 6); assert.equal(p.items[9], 1020); // 每天最多 1020 点
});
test('规定回合内通关才能扫荡，要记忆作战模组，算通关一次', t => {
  const { p, fight, code, progress, call } = setup(t); fight(EXP, 1, true, 21); assert.equal(code(42395, EXP, 2, 1, 0), T.UNMET); fight(EXP, 1, true, 20); assert.equal(progress(EXP)[1], 1); assert.equal(code(42395, EXP, 2, 1, 0), T.LIMIT);
  fight(BRAVE, 1, true, 5); assert.equal(code(42395, BRAVE, 2, 1, 0), T.NO_ITEM); p.items[1400153] = 1; const got = call(42395, BRAVE, 2, 1, 0); assert.deepEqual(got.map(m => m.cmd).filter(c => c !== 2394 && c !== 3451), [42395, 8004]); assert.equal(p.items[1400153], 0); assert.equal(p.week.count[Daily.KIND.TOWER], 2); assert.equal(p.week.count[Daily.KIND.WIN], 3 + 3 + 3);
});
test('次数用完领当天礼包，每天一次', t => {
  const { p, fight, code, bits, fresh } = setup(t); assert.equal(code(42395, STUDY, 3, 0, 0), T.UNMET); fight(STUDY, 1); fight(STUDY, 1); assert.equal(code(42395, STUDY, 3, 0, 0), 0); assert.equal(p.items[1400153], 2); assert.equal(code(42395, STUDY, 3, 0, 0), T.TAKEN); assert.deepEqual(bits(1000572, 1000571, 1000577), [1, 0, 0]); fresh(); assert.deepEqual(bits(1000572), [0]);
  for (let i = 0; i < 5; i++) fight(BRAVE, 1); assert.equal(code(42395, BRAVE, 4, 0, 0), 0); assert.equal(p.items[300405], 1);
});
test('打败首领够次数送精灵，只送一次', t => {
  const { p, sent, fight, read, fresh } = setup(t); p.towers = { [BRAVE]: { top: 5, sweep: 0, kills: { 5: 9 } } }; assert.deepEqual(read(108057), [9]); fight(BRAVE, 5); assert.deepEqual(p.storage.map(x => x.id), [369]); assert.equal(sent.filter(m => m.cmd === 8004).length, 2); assert.deepEqual(read(108057), [10]); fresh(); fight(BRAVE, 5); assert.equal(p.storage.length, 1);
});
test('精灵因子关卡：五场打完算一次，扫荡也算', t => {
  const { p } = setup(t), id = +Object.keys(Spet.designs)[0], n = Spet.designs[id].levels[0].foes.length, battle = { me: { used: new Set() } }; Object.assign(p, { spet: undefined }); delete p.spet; Spet.value(p, 1); const st = { spet: { id, lv: 1 } };
  const { today } = require('../src/materials.cjs'); p.spet = { day: { date: today(), n: { [id]: { lv: 1, done: 0, fails: 0, used: [], times: 1, wins: [0, 0, 0] } } } };
  for (let i = 0; i < n; i++) { assert.equal(p.week?.count[Daily.KIND.FACTOR], undefined); Spet.ended(p, st, true, battle); } assert.equal(p.week.count[Daily.KIND.FACTOR], 1);
  assert.equal(Daily.view(p, Daily.DAY).goals.find(g => g[0] === 8)[3], 1);
});
test('星愿漂流瓶：在线够久才有许愿次数，失败越多越容易成，第十次必成', t => {
  const { s, p, call, code, read } = setup(t); let now = Math.floor(new Date(2026, 11, 29, 12) / 1000); W.clock.now = () => now; W.enter(p, s); assert.equal(code(45801, 2, 1), W.LIMIT); now += 300; assert.equal(W.allowed(p), 1); assert.equal(code(45801, 2, 1), 0); assert.equal(code(45801, 2, 1), W.LIMIT);
  assert.deepEqual(read(12231, 12462), [1, 0]); s.leave(); now += 9999; W.enter(p, s); assert.equal(read(12462)[0], 300); now += 600; assert.equal(W.allowed(p), 2); assert.equal(p.week.count[Daily.KIND.WISH], 1);
  p.wish.day.times = 0; now += 7200; p.wish.misses = [0, 9, 0, 0, 0]; const got = call(45801, 2, 2), prize = got.find(m => m.cmd === 8004); assert.equal(nums(prize.body)[0], 3993); assert.deepEqual(read(201346), [p.wish.misses.reduce((n, v, i) => n | v << i * 4, 0)]); assert.equal(p.wish.misses[1], 0);
  p.wish.misses[3] = 9; const marks = p.marks?.length || 0; assert.equal(W.wish(p, 4, () => .5).list.length, 1); assert.equal(p.marks.length, marks + 1); assert.equal(W.wish(p, 1, () => .5).list.length, 0); assert.equal(p.wish.misses[0] > 0, true); assert.equal(code(45801, 2, 6), W.UNMET);
});
test('过了零点，在线时间从头算', t => {
  const { s, p } = setup(t); let now = Math.floor(new Date(2026, 11, 29, 23, 50) / 1000); W.clock.now = () => now; W.enter(p, s); now += 15 * 60; assert.equal(W.leave(p, {}), false); assert.equal(W.leave(p, s), true); assert.equal(W.leave(p, s), false); assert.equal(p.wish.day.online, 300);
});
test('签到：每天一次，按顺序，第七次翻倍；星愿石兑换有限量', t => {
  const { p, code, read, reply } = setup(t); assert.equal(code(45801, 1, 2), W.UNMET); assert.equal(code(45801, 1, 1), 0); assert.equal(p.items[W.STONE], 4); assert.equal(code(45801, 1, 2), W.TAKEN); assert.deepEqual(read(20235, 201345), [1, 1]); p.wish.week.signs = 6; p.wish.day.signed = 0; assert.equal(code(45801, 1, 7), 0); assert.equal(p.items[W.STONE], 12);
  assert.equal(code(42395, 109, 283, 1, 0), W.NO_ITEM); p.items[W.STONE] = 700; const got = reply(42395, 109, 283, 1, 0); assert.equal(got.result, 0); assert.equal(p.storage[0].id, 4280); assert.equal(code(42395, 109, 283, 1, 0), W.LIMIT); assert.deepEqual(read(121121, 20250), [1, 0]);
  assert.equal(code(42395, 109, 305, 1, 0), 0); assert.ok(p.marks.some(m => m.id === 40922)); assert.equal(code(42395, 109, 305, 1, 0), W.LIMIT); p.wish.week.date = ''; assert.deepEqual(read(20250), [0]);
  let now = new Date(2026, 11, 31, 23) / 1000; W.clock.now = () => now; W.value(p, 20235); p.wish.week.signs = 3; assert.deepEqual(read(20235), [3]); now = new Date(2027, 0, 1) / 1000; assert.deepEqual(read(20235), [0]); // 2027-1-1 是周五
  assert.equal(code(42395, 109, 9999, 1, 0), 14502);
});
test('只玩单人玩法：每日、每周的宝箱全能拿到', t => {
  const { p } = setup(t), K = Daily.KIND, solo = [K.LOGIN, K.TITAN, K.KING, K.EXP, K.STUDY, K.TOWER, K.WISH, K.TRIAL, K.CARE, K.PET, K.WIN, K.FACTOR]; for (const k of solo) Daily.record(p, k, 100);
  const all = period => { for (let i = 0; i < 2; i++) for (const g of Daily.goals.filter(g => g.period === period)) Daily.finish(p, period, g.id); return Daily.view(p, period).points; };
  assert.equal(all(Daily.DAY), 170); Daily.record(p, K.DONE, 45); assert.equal(all(Daily.WEEK), 200); assert.ok(Daily.gifts.every(g => g.need <= (g.period === Daily.WEEK ? 200 : 170)));
});
