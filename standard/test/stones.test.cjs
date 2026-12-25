'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), S = require('../src/stones.cjs'), L = require('../src/layouts.cjs'), Shop = require('../src/shop.cjs'), M = require('../src/marks.cjs'), { Writer } = require('../src/bytes.cjs');
function setup(t, items = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-stones-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }); Object.assign(s.player.items, items);
  const call = (cmd, ...v) => { sent = []; const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); s.handle({ cmd, body: b }); return sent[0]; }; return { s, p: s.player, pet: s.player.bag[0], call };
}
const u32s = b => Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4)), seq = (...v) => () => v.shift() ?? 0;
test('技能石数据：105 块，每块两种类别各 8 个技能，等级要求都有', () => {
  assert.equal(Object.keys(S.stones).length, 105); for (const v of Object.values(S.stones)) { assert.ok(v.need >= 1); for (const k of [1, 2]) for (let e = 0; e <= 7; e++) { const m = P.moves[k * 100000 + e * 1000 + v.id]; assert.equal(m.category, k); assert.equal(m.args.length, m.effects.reduce((n, x) => n + P.effects[x].args, 0)); } } assert.equal(S.stones[1100050].need, 100);
});
test('使用技能石：等级不够不行，满 4 个技能要指定替换，再用就换掉旧石头', t => {
  const { p, pet, call } = setup(t, { 1100001: 2, 1100005: 1 }); pet.level = 10; assert.equal(call(2632, pet.catchTime, 1100001, 0, 1).result, M.CANNOT); pet.level = 50; pet.moves = [10001, 10002, 10003, 10004].map(id => ({ id, pp: 1 })); assert.equal(call(2632, pet.catchTime, 1100001, 0, 1).result, M.CANNOT); assert.equal(p.items[1100001], 2);
  assert.equal(S.use(p, pet, 1100001, 10002, 1, () => .99), 100001); assert.deepEqual(pet.moves.map(m => m.id), [10001, 100001, 10003, 10004]); assert.equal(S.use(p, pet, 1100001, 0, 2, () => .2), 202001); assert.deepEqual(pet.moves.map(m => m.id), [10001, 202001, 10003, 10004]); assert.equal(call(2632, pet.catchTime, 1100005, 0, 1).result, M.CANNOT);
  pet.id = 1; const other = P.pets[1].moves[0][0]; pet.moves[0].id = 10005; assert.equal(call(2312, pet.catchTime, 1, 1, 202001, other).result, 0); assert.deepEqual(u32s(call(2336, pet.catchTime).body), [1, 202001, 1]); assert.equal(call(2312, pet.catchTime, 1, 1, other, 202001).result, 0); assert.equal(call(2312, pet.catchTime, 1, 1, 202001, 100001).result, 11006);
});
test('石头技能能在对战里用', () => { const pet = P.create(1, 50, 1, { moves: [{ id: 101001, pp: 5 }] }), b = new Battle({ userId: 1, bag: [pet], enemy: P.create(10, 50, 0), random: () => .01 }); assert.ok(b.turn(101001).find(a => a.side === b.me).damage > 0); assert.equal(pet.moves[0].pp, 4); });
test('鉴定技能石得同级石头，数量不够不行；商城卖的技能石能买', t => {
  const { p, call } = setup(t, { 300405: 3 }); assert.equal(call(2634, 300405, 4).result, M.CANNOT); const [n, ...got] = u32s(call(2634, 300405, 3).body); assert.equal(n, 3); assert.equal(got.length, 3); for (const id of got) { assert.equal(S.stones[id].rank, 5); assert.equal(p.items[id], got.filter(x => x === id).length); } p.diamonds = 100; assert.equal(Shop.buyWithDiamonds(p, 242408, 1), 0);
});
test('合成：几率与客户端显示的一致，失败可能损毁，S 级不能再合', t => {
  const { p, call } = setup(t, { 1100001: 8, 1100005: 4 }); p.coins = 5000; const four = Array(4).fill(1100001); assert.deepEqual(S.compose(p, four, seq(.95, 0)), { id: 1100002, lost: [] }); assert.deepEqual([p.items[1100001], p.items[1100002], p.coins], [4, 1, 4500]); assert.deepEqual(S.compose(p, four, seq(.97, .1, .9, .9, .1)), { id: 0, lost: [1, 4] }); assert.equal(p.items[1100001], 2);
  assert.equal(S.compose(p, four), null); assert.equal(call(2633, ...Array(4).fill(1100005)).result, M.CANNOT); p.items[1100001] = 4; const r = u32s(call(2633, ...four).body); assert.equal(r.length, 3 + r[2]);
});
test('第五技能：到等级学会，写在资料包第 5 格，对战能用，降级或换形态后撤掉', t => {
  const { s, p, call } = setup(t); const pet = P.create(300, 70, p.bag[0].catchTime); p.bag[0] = pet; s.changed(); assert.equal(pet.fifth, undefined); pet.level = 71; s.changed(); assert.equal(pet.fifth.id, 18099);
  const b = L.pet(new Writer(), pet).done(), at = 4 + 16 + 22 * 4 + 32; assert.equal(b.readUInt32BE(at), 18099); assert.deepEqual(u32s(call(41832, pet.catchTime).body), [0]); const battle = new Battle({ userId: 1, bag: [pet], enemy: P.create(10, 60, 0) }); const pp = pet.fifth.pp; assert.ok(battle.turn(18099)); assert.equal(pet.fifth.pp, pp - 1); P.heal(pet); assert.equal(pet.fifth.pp, pp);
  pet.level = 5; s.changed(); assert.equal(pet.fifth, undefined);
});
test('换额外的第五技能', t => { const { s, p, call } = setup(t); const id = +Object.keys(P.pets).find(i => P.pets[i].fifth?.length > 1), [[first], [extra]] = P.pets[id].fifth, pet = P.create(id, 100, p.bag[0].catchTime); p.bag[0] = pet; s.changed(); assert.equal(pet.fifth.id, first); assert.deepEqual(u32s(call(41832, pet.catchTime).body).slice(0, 2), [P.pets[id].fifth.length - 1, extra]); assert.equal(call(41831, pet.catchTime, first, extra).result, 0); assert.equal(pet.fifth.id, extra); s.changed(); assert.equal(pet.fifth.id, extra); assert.equal(call(41831, pet.catchTime, extra, 10001).result, 11006); });
