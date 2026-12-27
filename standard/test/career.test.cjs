'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), C = require('../src/career.cjs'), Gear = require('../src/gear.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), at = (y, m, d, h = 12) => Date.UTC(y, m - 1, d, h - 8) / 1000;
const [FIRE, DOCTOR, MECH, GUARD] = [1, 2, 3, 4], medal = job => C.Rule.jobs[job - 1].medal, SOUL = 1400352;
function setup(t, when = at(2026, 12, 27)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-career-')), now = C.clock.now; C.clock.now = () => when; t.after(() => { C.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(70, 100, 1)];
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, code = (...v) => call(...v).find(m => m.cmd === v[0]).result;
  call.raw = (cmd, body) => { sent.length = 0; s.handle({ cmd, body }); return [...sent]; };
  const read = id => nums(call(46046, 1, id)[0].body)[1], count = id => p.items[id] || 0;
  const over = (won = true) => { const b = s.battle; if (won) b.foe.pet.hp = 0; b.over = won ? 'win' : 'lose'; s.endBattle(won ? p.id : 0, 0, won); };
  /** 挑战没有自己的回包，开打就是成功。 */
  const fight = (region, won) => { const m = call(41129, region); if (!s.battle) return m.find(x => x.cmd === 41129).result; over(won); return 0; };
  const op = (kind, n) => code(43677, kind, n), buy = (kind, n) => code(43678, kind, n);
  return { s, p, call, code, read, count, fight, over, op, buy, go: w => { when = w; } };
}
test('配置：对手、套装、专属精灵和公共商店的道具都存在', () => {
  for (const f of C.Rule.fights) for (const id of f.pets) assert.ok(P.pets[id], id);
  for (const j of C.Rule.jobs) { assert.ok(P.pets[j.pet], j.name); }
  for (const job of [FIRE, MECH]) assert.ok(Gear.suits.some(s => s.cloths.join() === C.Rule.jobs[job - 1].suit.join()));
  assert.equal(C.Rule.shop.length, 6); assert.equal(C.Rule.energy.rewards.length, 3);
});
test('前置考验四场打完给一次奖励，不能重打', t => {
  const { fight, read, count } = setup(t); for (let i = 0; i < 4; i++) assert.equal(fight(5768 + i, true), 0); assert.equal(read(8505), 15); assert.equal(count(C.ALL), 5); assert.equal(fight(5768), C.UNMET); assert.equal(count(C.ALL), 5);
});
test('职业任务：只能做本职业的，整项做完才发奖，第二天重来', t => {
  const { p, op, fight, read, count, go } = setup(t); assert.equal(op(9, 1), C.UNMET); assert.equal(op(7, MECH), 0); assert.equal(op(7, FIRE), C.UNMET); assert.equal(read(8506), MECH); assert.equal(op(6, 1), C.UNMET); assert.equal(fight(5772), C.UNMET);
  assert.equal(op(9, 1), 0); const coins = p.coins, soul = () => count(SOUL); assert.equal(op(9, 2), C.UNMET); // 打架的步骤不能用 43677 交
  for (let i = 0; i < 4; i++) assert.equal(fight(6184 + i, true), 0); assert.equal(count(medal(MECH)), 0); const before = soul(), had = p.coins;
  assert.equal(op(9, 3), 0); assert.deepEqual([count(medal(MECH)), count(C.ALL), p.coins - had, soul() - before], [1, 6, 50000, 2000]); assert.ok(had >= coins); assert.equal(op(9, 3), 0); assert.equal(count(medal(MECH)), 1);
  go(at(2026, 12, 28, 0)); assert.equal(read(15853), 0); assert.equal(op(9, 1), 0);
});
test('全民任务不分职业，一项一份奖励', t => {
  const { op, fight, read, count } = setup(t); assert.equal(op(5, 1), 0); assert.equal(count(C.ALL), 1); assert.equal(fight(5776, true), 0); assert.equal(count(C.ALL), 2); assert.equal(fight(5777, true), 0); assert.equal(count(C.ALL), 3);
  for (let i = 0; i < 4; i++) fight(5778 + i, true); assert.equal(count(C.ALL), 4); assert.equal(read(15844), 1 << 6 | 1 << 7 | 1 << 8 | 0b1111 << 9);
});
test('兑换：只能换本职业的，价格和限一次，称号记下来', t => {
  const { p, op, buy, count } = setup(t); op(7, MECH); assert.equal(buy(4, 2), C.NO_ITEM); assert.equal(buy(2, 2), C.UNMET); p.items[medal(MECH)] = 15; p.items[C.ALL] = 200;
  assert.equal(buy(4, 2), 0); for (const id of C.Rule.jobs[MECH - 1].suit) assert.equal(count(id), 1); assert.equal(count(medal(MECH)), 10); assert.equal(buy(4, 2), C.TAKEN);
  assert.equal(buy(4, 1), 0); assert.ok(p.storage.some(x => x.id === 2989)); for (let n = 3; n <= 5; n++) assert.equal(buy(4, n), 0); assert.deepEqual([count(C.ALL), count(medal(MECH))], [150, 5]); assert.deepEqual(Object.keys(p.career.titles), ['7', '8', '9']);
  assert.equal(buy(1, 1), 0); assert.equal(buy(1, 1), C.LIMIT);
});
test('换职业：30 钻石买券，兑换 7720 收券和全能勋章，再换', t => {
  const { p, call, op, code, read, count } = setup(t); op(7, MECH); p.diamonds = 30; p.items[C.ALL] = 29; assert.equal(op(3, FIRE), C.UNMET);
  const order = Buffer.alloc(6); order.writeUInt32BE(246115); order.writeUInt16BE(1, 4); call.raw(1104, order); assert.equal(p.diamonds, 0); assert.equal(count(C.TICKET), 1); assert.equal(code(2901, C.CHANGE_EXCHANGE), C.NO_ITEM); assert.equal(count(C.TICKET), 1);
  p.items[C.ALL] = 30; assert.equal(code(2901, C.CHANGE_EXCHANGE), 0); assert.deepEqual([count(C.TICKET), count(C.ALL), p.bits[C.PAID]], [0, 0, 1]); assert.equal(op(3, FIRE), 0); assert.equal(read(8506), FIRE); assert.equal(op(3, DOCTOR), C.UNMET); assert.equal(op(6, 1), 0);
});
test('两套套装穿上后在对战里生效', t => {
  const { s, p } = setup(t), fire = C.Rule.jobs[FIRE - 1].suit, mech = C.Rule.jobs[MECH - 1].suit, speed = () => { s.changed(); return P.statsOf(p.bag[0])[5]; }, bare = speed();
  p.clothes = [...fire]; assert.equal(speed(), bare + 10); assert.deepEqual(Gear.effects(p), []);
  p.clothes = [...mech]; assert.equal(speed(), bare); assert.deepEqual(Gear.effects(p), [{ acc: 7 }]); s.beginBattle(P.create(13, 5, 0), 3); assert.equal(Gear.accuracy(s.battle.me, s.battle.foe), 7);
});
test('注入能量：四根各三个才能领，三级领完为止', t => {
  const { p, call, code, read, count } = setup(t), items = C.Rule.energy.items; assert.equal(code(2901, C.INJECT), C.NO_ITEM); assert.equal(code(43676, 1), C.UNMET);
  for (let level = 0; level < 3; level++) {
    for (const [i, id] of items.entries()) { p.items[id] = 4; for (let n = 0; n < 3; n++) assert.equal(code(2901, C.INJECT + i), 0); assert.equal(code(2901, C.INJECT + i), C.UNMET); assert.equal(read(8514 + i), 3); }
    assert.equal(code(43676, 1), 0); assert.equal(read(8518), level + 1); assert.equal(read(8514), 0);
  }
  assert.equal(code(43676, 1), C.TAKEN); assert.equal(code(2901, C.INJECT), C.UNMET); assert.deepEqual([count(300024), count(300025), count(300053), count(400063)], [1, 1, 1, 9]); assert.ok(call(46046, 1, 8518));
});
test('注入能量的来源：火炎贝另掉火焰能量，闪光塔奇拉顿只在火山星稀有刷出且捉不到，领完就停', t => {
  const { p, s, over, count } = setup(t); assert.deepEqual(C.rare(p, 15), [C.Rule.energy.rare[15]]); assert.deepEqual(C.rare(p, 20), []); assert.equal(P.pets[2210].catchRate, 0);
  s.beginBattle(P.create(2210, 5, 0), 3); over(); assert.equal(count(1700857), 1); assert.equal(count(400798), 1); assert.deepEqual(C.spoils(p, 38, () => 0), [[400798, 1]]); assert.deepEqual(C.spoils(p, 38, () => .99), []);
  p.career.energy.level = 3; assert.deepEqual(C.spoils(p, 38, () => 0), []); assert.deepEqual(C.rare(p, 15), []);
});
/** 1104 的数量是两个字节。 */
const order = (t, product, n = 1) => { const b = Buffer.alloc(6); b.writeUInt32BE(product); b.writeUInt16BE(n, 4); return t.call.raw(1104, b).find(m => m.cmd === 1104).result; };
test('快速完成：前置考验 2 钻走兑换 7721，任务花券走 43677，做完的不再收券', t => {
  const env = setup(t), { p, op, code, read, count } = env; p.diamonds = 100; assert.equal(code(2901, C.QUICK_INTRO), C.NO_ITEM); assert.equal(order(env, 246113), 0); assert.notEqual(order(env, 246113), 0); assert.equal(p.diamonds, 98);
  assert.equal(code(2901, C.QUICK_INTRO), 0); assert.equal(read(8505), 15); assert.deepEqual([count(C.ALL), count(C.COMMON_TICKET)], [5, 0]); assert.equal(code(2901, C.QUICK_INTRO), C.TAKEN);
  op(7, MECH); assert.equal(op(1, 2), C.NO_ITEM); order(env, 246114); assert.equal(p.diamonds, 93); assert.equal(op(1, 2), 0); assert.equal(count(C.JOB_TICKET), 0); order(env, 246114); assert.equal(op(1, 2), C.TAKEN); assert.equal(count(C.JOB_TICKET), 1);
  assert.equal(count(medal(MECH)), 0); assert.equal(op(1, 1), 0); order(env, 246114); assert.equal(op(1, 3), 0); assert.deepEqual([count(medal(MECH)), count(C.ALL)], [1, 11]);
  order(env, 246113); assert.equal(op(2, 4), 0); assert.equal(count(C.ALL), 12); assert.equal(read(15844), 0b1111 << 9); assert.equal(op(2, 5), C.UNMET);
});
test('钻石买勋章和能量：买几个换几个', t => {
  const env = setup(t), { p, call, code, count } = env; p.diamonds = 100;
  for (const [exchange, product, item, price] of [[7727, 246116, C.ALL, 2], [7728, 246093, medal(FIRE), 20], [7730, 246095, medal(MECH), 20], [7774, 246119, 1700857, 1], [7775, 246120, 400006, 1], [7776, 246121, 400798, 1], [7777, 246118, 400008, 1]]) {
    const before = p.diamonds; assert.equal(order(env, product, 2), 0, String(product)); assert.equal(before - p.diamonds, price * 2);
    assert.equal(code(2904, exchange, 3), C.NO_ITEM); const reply = nums(call(2904, exchange, 2).find(m => m.cmd === 2904).body); assert.deepEqual(reply.slice(5, 8), [1, item, 2]); assert.equal(count(item), 2);
  }
});
test('闪光塔奇拉顿真的进火山星的刷新表', t => {
  const { p, s } = setup(t), random = Math.random; t.after(() => { Math.random = random; }); const spawned = () => { p.map = 15; Math.random = () => .9999999; s.newWild(); Math.random = random; return s.wild.filter(Boolean).map(w => w.id); };
  assert.ok(spawned().includes(2210)); p.career = { ...p.career, energy: { poured: [0, 0, 0, 0], level: 3 } }; assert.ok(!spawned().includes(2210));
});
