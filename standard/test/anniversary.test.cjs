'use strict';
const test = require('node:test'), assert = require('node:assert'), A = require('../src/anniversary.cjs'), P = require('../src/pets.cjs'), Marks = require('../src/marks.cjs'), R = A.Rule;
const player = () => ({ items: {}, bits: {}, bag: [], storage: [], coins: 0, diamonds: 0, expPool: 0, owed: {}, dex: {} });
let n = 1; const next = () => n++;
test('奖池、宝箱、兑换里的编号都认得出来', () => {
  assert.equal(R.pools.flat(2).length, 54); assert.equal(R.box.list.length, 100);
  for (const [id] of R.pools.flat(2)) assert.ok(P.pets[id] || Marks.isMark(id) || id > 100000, String(id));
  for (const id of R.pets.list) assert.ok(P.pets[id]); for (const id of R.marks.list) assert.ok(Marks.isMark(id));
});
test('祈愿树：依次清三个奖池，每天三次，清完的换礼品券', t => {
  const now = A.clock.now, p = player(); let time = Date.UTC(2026, 11, 25, 4) / 1000; A.clock.now = () => time; t.after(() => { A.clock.now = now; });
  A.wish(p, 0, next); assert.equal(A.value(p, 10735), 3); assert.equal(A.wish(p, 2, next).code, A.UNMET);
  for (let i = 0; i < 3; i++) assert.equal(A.wish(p, 1, next).code, 0); assert.equal(A.wish(p, 1, next).code, A.LIMIT);
  time += 86400; for (let i = 0; i < 3; i++) A.wish(p, 1, next); assert.equal(A.value(p, 104840) & 15, 1);
  const set = p.anniversary.week.sets[0] - 1; assert.equal(A.value(p, 104841), 0b111111 << set * 6);
  time += 86400; assert.equal(A.wish(p, 1, next).code, A.UNMET); const out = A.wish(p, 4, next); assert.deepEqual(out.list, [[A.TICKET, 3]]); assert.equal(A.value(p, 10735), 0);
  assert.equal(A.wish(p, 7, next).code, 0); assert.equal(p.items[300066], 1); assert.equal(A.wish(p, 8, next).code, A.UNMET); p.anniversary.wishes = 20; assert.equal(A.wish(p, 8, next).code, 0); assert.equal(p.items[1300838], 1); assert.equal(A.wish(p, 7, next).code, A.TAKEN);
  time += 7 * 86400; assert.equal(A.value(p, 104840) & 15, 0);
});
test('开宝箱花券或纪念币，累计次数领里程碑', () => {
  const p = player(); assert.equal(A.box(p, 1, next).code, A.NO_ITEM); p.items[A.COIN] = 30 * 15;
  assert.equal(A.box(p, 3, next).code, A.UNMET); for (let i = 0; i < 15; i++) assert.equal(A.box(p, 2, next, () => 0.99).code, 0);
  assert.equal(A.box(p, 3, next).code, 0); assert.equal(A.value(p, 104839), 1 << 3); assert.equal(A.box(p, 3, next).code, A.TAKEN);
});
test('纪念币换主宠、刻印、装饰，各有限量', () => {
  const p = player(); assert.equal(A.pet(p, 1, next).code, A.NO_ITEM); p.items[A.COIN] = 10000;
  assert.equal(A.pet(p, 1, next).pet.id, 3891); assert.equal(A.pet(p, 1, next).code, A.TAKEN); assert.equal(A.value(p, 104839), 1 << 8);
  assert.equal(A.boost(p, 6, next).code, 0); assert.equal(A.shop(p, 6, next).code, 0); assert.equal(A.shop(p, 1, next).code, A.UNMET); assert.equal(A.shop(p, 9, next).code, A.UNMET);
  assert.equal(A.shop(p, 19, next).code, 0); assert.equal(A.shop(p, 19, next).code, 0); assert.equal(A.shop(p, 19, next).code, A.LIMIT); assert.equal(p.items[540023], 2);
});
test('打赢给纪念币，每天最多十次', () => {
  const p = player(); for (let i = 0; i < 20; i++) A.spoils(p); assert.equal(p.items[A.COIN], R.custom.win * R.custom.winsPerDay);
});
