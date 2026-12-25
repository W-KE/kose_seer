'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), M = require('../src/marks.cjs'), L = require('../src/layouts.cjs'), Shop = require('../src/shop.cjs'), { Writer } = require('../src/bytes.cjs');
function setup(t, items = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-marks-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }); Object.assign(s.player.items, items);
  const call = (cmd, ...v) => { sent = []; const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); s.handle({ cmd, body: b }); return sent[0]; };
  return { s, p: s.player, pet: s.player.bag[0], call, dir };
}
const u32s = b => Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4));
const sum = a => a.reduce((x, y) => x + y, 0);
test('列表：按位置和种类分页，字段顺序照客户端，铸造间的不混进来', t => {
  const { p, call } = setup(t); M.add(p, 10001); M.add(p, 20001); M.add(p, 40001); M.add(p, 1000120001); M.add(p, 10002, 1, M.FORGE);
  const [n, ...v] = u32s(call(46160, 1, 1, 0, 100).body); assert.equal(n, 28); assert.deepEqual([v[0], v[14]], [10001, 40001]); assert.deepEqual(v.slice(20, 26), [0, 0, 6, 0, 0, 14]); assert.equal(v[27], M.BAG);
  assert.equal(u32s(call(46160, 0, 2, 0, 100).body)[1], 20001); assert.equal(u32s(call(46160, 1, 3, 0, 100).body)[1], 1000120001); assert.equal(u32s(call(46160, 2, 0, 0, 20).body)[1], 10002); assert.equal(u32s(call(46160, 1, 0, 1, 2).body)[0], 28);
  assert.deepEqual(u32s(call(46166).body), [4, 1, 0]); assert.deepEqual(u32s(call(2360, 10001, 11000, 0, 0).body), [1, 10001, 1]); const uni = u32s(call(41185, 40001, 50000).body); assert.deepEqual([uni[0], uni[2], uni.length], [1, 40001, 13]);
  assert.equal(new Set(p.marks.map(m => m.t)).size, 5); assert.ok(p.marks.every(m => String(m.t).length === 10));
});
test('装备能力刻印：能力立刻变化，资料包写刻印编号，卸下还原，孔不对不让装', t => {
  const { p, pet, call } = setup(t); M.add(p, 10001); M.add(p, 20001); const before = P.statsOf(pet), ct = pet.catchTime; assert.equal(call(2359, ct, 1, 10001, 0).result, M.CANNOT); assert.equal(call(2359, ct, 2, 10001, 0).result, M.CANNOT);
  assert.deepEqual(u32s(call(2359, ct, 0, 10001, 0).body), [ct, 0, 10001]); assert.equal(P.statsOf(pet)[1], before[1] + 5); const at = 4 + 16 + 22 * 4 + 40 + 16; assert.equal(L.pet(new Writer(), pet).done().readUInt32BE(at), 10001);
  assert.deepEqual(u32s(call(2360, 10001, 11000, 0, 0).body), [0]); assert.equal(call(2359, ct, 0, 0, 0).result, 0); assert.deepEqual(P.statsOf(pet), before); assert.equal(pet.mk, undefined);
});
test('全能刻印：先绑定再装，只认同一系进化，体力上限跟着涨，资料包写获得时间', t => {
  const { p, pet, call } = setup(t); M.add(p, 40001); M.add(p, 40033); const [m, only] = p.marks, ct = pet.catchTime, max = P.statsOf(pet)[0]; assert.equal(call(2359, ct, 0, 40001, m.t).result, M.CANNOT); assert.equal(call(41190, m.t, ct, pet.id, 0).result, 0); assert.equal(m.mon, 1);
  assert.equal(call(41190, m.t, ct, pet.id, 0).result, 0); assert.equal(call(2359, ct, 0, 40001, m.t).result, 0); assert.deepEqual([P.statsOf(pet)[0], pet.hp, pet.mk.ids[0]], [max + 14, max + 14, m.t]); assert.equal(call(41190, only.t, ct, pet.id, 0).result, M.CANNOT);
  pet.id = 2; call(2359, ct, 0, 0, 0); assert.equal(call(2359, ct, 0, 40001, m.t).result, 0); pet.id = 10; call(2359, ct, 0, 0, 0); assert.equal(call(2359, ct, 0, 40001, m.t).result, M.CANNOT);
});
test('同一系列最多两枚，相同的只能一枚；通用孔 100 级用水晶开', t => {
  const { p, pet, call } = setup(t, { [M.CRYSTAL]: 1 }), ct = pet.catchTime; assert.equal(call(2122, ct).result, M.CANNOT); pet.level = 100; assert.equal(call(2122, ct).result, 0); assert.equal(p.items[M.CRYSTAL], 0); for (const id of [40001, 40002, 40003, 40001]) M.add(p, id); for (const m of p.marks) call(41190, m.t, ct, pet.id, 0);
  const put = (i, hole) => call(2359, ct, hole, p.marks[i].id, p.marks[i].t).result; assert.equal(put(0, 0), 0); assert.equal(put(3, 1), 1965093); assert.equal(put(1, 1), 0); assert.equal(put(2, 2), 1965093);
});
test('强化：等级与客户端的算法一致，到顶后停，费用等于客户端显示', t => {
  const { p, call } = setup(t, { [M.TITAN]: 1e8 }); M.add(p, 40013); M.add(p, 40025); for (const m of p.marks) {
    const c = M.info(m.id); for (let g = 0; g < c.grade; g++) { assert.equal(clientGrade(c, m.adj), g); assert.equal(M.gradeOf(m), g); const cost = u32s(call(42314, 1, m.t).body)[0], have = p.items[M.TITAN]; assert.ok(cost > 0); assert.equal(call(41186, m.t).result, 0); assert.equal(have - p.items[M.TITAN], cost); assert.ok(m.adj.every((v, i) => v <= c.max[i] && v >= c.base[i])); }
    assert.deepEqual(m.adj, c.max); assert.equal(M.gradeOf(m), c.grade); assert.equal(call(41186, m.t).result, M.CANNOT);
  }
});
/** 照 RobotCoreDLL 的 CountermarkXMLInfo.getCurrentGrade 逐行翻译。 */
function clientGrade({ base, max, grade }, adj) { const top = sum(max), low = sum(base), now = sum(adj); if (top === now) return grade; if (now <= low) return 0; const step = (top - low) / ((1 + grade) * grade / 2); let v = low; for (let i = 0; i < grade; i++) { v += Math.ceil(step * (i + 1)); if (v > top) v = top; if (now < v) return i; } return 0; }
test('所有全能刻印都能一路升到顶', () => {
  for (const [id, c] of Object.entries(M.marks)) if (c.type === 3 && sum(c.max) > sum(c.base)) { const p = { marks: [], items: { [M.TITAN]: 1e12 }, bag: [], reserve: [], storage: [] }; M.add(p, +id); let n = 0; while (M.strengthen(p, p.marks[0]) === 0) assert.ok(++n <= c.grade, id); assert.deepEqual(p.marks[0].adj, c.max, id); }
});
test('技能刻印：改威力、先制、必中、回合数，去掉副作用', () => {
  const book = ids => M.book({ mk: { ids: [], stats: [], skills: ids, gems: [] } }); assert.equal(book([20005])[10166].power, P.moves[10166].power + 25); assert.equal(book([20001])[10001].priority, P.moves[10001].priority + 1); assert.equal(book([20016])[10983].mustHit, true); assert.deepEqual(book([20017])[20567].args, [5]);
  assert.deepEqual(book([20024])[10035].effects, []); assert.deepEqual(book([20053])[20203], { ...P.moves[20203], effects: [4], args: [0, 100, 2] }); assert.deepEqual(book([20029])[10072].effects, []); assert.deepEqual(book([20182])[20004].args, [1, 100, -2]); assert.deepEqual(book([20172])[11978].args, [20]); assert.deepEqual(book([20230])[10129].effects, [33]); assert.deepEqual(book([20022])[11012].args, [7, 10]);
  for (const [id, c] of Object.entries(M.marks)) if (c.type === 1) for (const m of Object.values(book([+id]))) { assert.equal(m.args.length, m.effects.reduce((n, e) => n + (P.effects[e]?.args ?? 0), 0), id); assert.ok(m.args.every(v => v !== undefined), id); }
});
test('次数刻印：上限变高，卸下后压回去', t => { const { p, pet, call } = setup(t); pet.moves = [{ id: 10020, pp: 1 }]; M.add(p, 20026); call(2359, pet.catchTime, 1, 20026, 0); P.heal(pet); assert.equal(pet.moves[0].pp, P.moves[10020].pp + 5); call(2359, pet.catchTime, 1, 0, 0); assert.equal(pet.moves[0].pp, P.moves[10020].pp); });
test('刻印在对战里生效', () => {
  const hit = skills => { const pet = P.create(1, 50, 1, { nature: 0, dv: 0, moves: [{ id: 10166, pp: 9 }], mk: { ids: [0, 20005, 0], stats: [0, 0, 0, 0, 0, 0], skills, gems: [] } }), b = new Battle({ userId: 1, bag: [pet], enemy: P.create(10, 50, 0, { nature: 0, dv: 0 }), random: () => .5 }); return b.turn(10166).find(a => a.side === b.me).damage; }; assert.ok(hit([20005]) > hit([]) * 1.3);
});
test('宝石：合成、镶嵌、失败退还、换宝石的限制，绑定技能后才有效', t => {
  const [G1, G2] = [1800001, 1800002]; const { p, pet, call } = setup(t, { [G1]: 5, 1800081: 1 }); assert.deepEqual(u32s(call(47084, 1, G1, 4, 0, 0).body), [0]); assert.deepEqual([p.items[G1], p.items[G2]], [1, 2]); assert.equal(call(47084, 1, G1, 1, 0, 0).result, M.CANNOT);
  M.add(p, 40001); const m = p.marks[0], move = pet.moves[0].id; assert.deepEqual(u32s(call(41189, m.t, G2, 0, 0).body), [1, 0, 0]); assert.equal(call(41189, m.t, G1, 0, 0).result, M.CANNOT); call(41190, m.t, pet.catchTime, 1, move); call(2359, pet.catchTime, 0, 40001, m.t); const b = M.book(pet)[move]; assert.deepEqual([b.effects.at(-1), b.args.at(-1)], [14, 6]);
  p.items[1800009] = 1; const out = M.inlay(p, m, 1800009, () => .99); assert.deepEqual(out, { ok: false, back: [1800009, 1] }); assert.deepEqual(M.inlay({ ...p, items: { 1800009: 1 } }, m, 1800009, (n => () => [.99, 0][n++])(0)).back, [1800007, 1]); assert.equal(m.gem, G2);
  call(41189, m.t, 1800081, 0, 0); assert.deepEqual([m.gem, m.move], [1800081, 0]); assert.equal(M.book(pet)[move], undefined);
});
test('二代宝石：石之砂升级、粉碎、熔炼、重铸', t => {
  const { p, call } = setup(t, { 1800201: 1, 1723854: 10000, 1800007: 2, 1723855: 3000000 }); assert.equal(call(45790, 1800201, 1).result, 0); assert.deepEqual([p.items[1800202], p.items[1723854]], [1, 0]); assert.equal(call(45779, 1800007, 2).result, 0); assert.equal(p.items[1723855], 3000000 + 1792); assert.equal(call(45791, 1).result, 0); assert.equal(call(45780, 1).result, 0); assert.equal(p.items[1723856], 0); assert.equal(sum(M.SECOND.map(id => p.items[id] || 0)), 1);
});
test('分解：能力刻印和全能刻印都换成泰坦之灵，宝石退成一级，装着的不能分解', t => {
  const { p, pet, call } = setup(t); M.add(p, 10001); M.add(p, 40001); const m = p.marks[1]; assert.equal(call(41192, 10001, 1).result, 0); assert.equal(p.items[M.TITAN], 500); m.gem = 1800003; assert.deepEqual(u32s(call(41191, m.t).body), [1800001, 3, 0, 0]); assert.deepEqual([p.items[M.TITAN], p.items[1800001], p.marks.length], [1500, 3, 0]);
  M.add(p, 10001); call(2359, pet.catchTime, 0, 10001, 0); assert.equal(call(41192, 10001, 1).result, M.CANNOT);
});
test('合成全效刻印：两种作用都有，失败只损失魂石', t => {
  const { p, pet } = setup(t, { [M.SOUL]: 100 }); M.add(p, 10001); M.add(p, 20001); assert.equal(M.synthesize(p, 10001, 20001, 4), null); assert.deepEqual(M.synthesize(p, 10001, 20001, 5, () => .999), { ok: false }); assert.equal(p.marks.length, 2); assert.deepEqual(M.synthesize(p, 10001, 20001, 5, () => .1), { ok: true }); assert.deepEqual([p.marks.length, p.marks[0].id, p.items[M.SOUL]], [1, 1000120001, 90]);
  const atk = P.statsOf(pet)[1]; assert.equal(M.wear(p, pet, 0, 1000120001, 0), 0); assert.equal(P.statsOf(pet)[1], atk + 5); assert.equal(M.book(pet)[10001].priority, P.moves[10001].priority + 1);
});
test('铸造间：扣赛尔豆、点亮下一台、最多 20 格，拾取和卖碎片', t => {
  const { p, call } = setup(t); p.coins = 1e7; assert.equal(call(46162, 2).result, M.CANNOT); for (let i = 0; i < 20; i++) assert.equal(call(46162, 1).result, 0); assert.equal(p.coins, 1e7 - 400000); assert.equal(call(46162, 1).result, M.CANNOT); const all = u32s(call(46166).body); assert.equal(all[1], 20);
  const pieces = p.marks.filter(m => M.info(m.id).type === 4).length; call(46164); assert.deepEqual(u32s(call(46166).body), [20 - pieces, pieces, 0]); call(46163); assert.equal(p.coins, 1e7 - 400000 + pieces * 10000); assert.equal(p.marks.length, 20 - pieces);
  p.forever[M.LIT] = 1 << 4; assert.equal(M.forge(p, 5, () => .99), 0); assert.equal(p.forever[M.LIT], 0); assert.ok(p.marks.at(-1).id >= 40025); assert.equal(M.forge(p, 1, () => 0), 0); assert.equal(p.forever[M.LIT], 2); for (const t of M.TABLE) { assert.equal(sum(t.map(e => e[0])), 100); assert.ok(t.every(e => e[1].length)); }
});
test('以前欠的刻印补发；商城买刻印、泰坦之灵、宝石', t => {
  const { s, p, dir } = setup(t); p.owed = { '2_40001': 2, '8_5': 1, '2_99': 1 }; s.changed(); assert.equal(p.marks.length, 2); assert.deepEqual(p.owed, { '8_5': 1, '2_99': 1 }); assert.equal(new Store(dir).get(p.id).marks.length, 2);
  p.diamonds = 9999; assert.equal(Shop.buyWithDiamonds(p, 257206, 1), 0); assert.equal(Shop.exchange(p, 1721690, 1), 40646); assert.equal(p.marks.at(-1).id, 40646); assert.equal(p.items[40646], undefined); Shop.buyWithDiamonds(p, 242421, 1); Shop.exchange(p, 1703488, 1); assert.equal(p.items[M.TITAN], 100000); assert.equal(Shop.buyWithDiamonds(p, 247289, 1), 0);
  assert.equal(Shop.addToCart(p, [[257207, 1], [242421, 1]]), 0); const n = p.marks.length; assert.equal(Shop.buyCart(p).cost, 438); assert.equal(p.marks.length, n); assert.equal(p.items[1721691], 1); assert.equal(Shop.exchange(p, 1721691, 1), 40647); assert.equal(p.marks.length, n + 1);
});
test('对战中不能动刻印', t => { const { s, p, pet, call } = setup(t, { [M.TITAN]: 1e8 }); M.add(p, 10001); M.add(p, 40001); s.wild = [{ id: 46, level: 3 }]; call(2408, 0); const t1 = p.marks[1].t; for (const [cmd, ...v] of [[2359, pet.catchTime, 0, 10001, 0], [41190, t1, pet.catchTime, 1, 0], [41186, t1], [41191, t1], [46162, 1]]) assert.equal(call(cmd, ...v).result, M.CANNOT, String(cmd)); assert.equal(p.items[M.TITAN], 1e8); assert.equal(p.marks.length, 2); });
