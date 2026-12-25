'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), R = require('../src/resist.cjs'), M = require('../src/marks.cjs'), { Writer } = require('../src/bytes.cjs');
function setup(t, items = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-resist-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }); Object.assign(s.player.items, items); const pet = s.player.bag[0];
  return { s, p: s.player, pet, call: (cmd, ...v) => { sent = []; const b = Buffer.alloc((v.length + 1) * 4); [pet.catchTime, ...v].forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); s.handle({ cmd, body: b }); return sent[0].result; } };
}
test('开启：控制类和弱化类各三种不重复，只能开一次，资料包状态为 2', t => {
  const { p, pet, call } = setup(t, { [R.OPEN]: 2 }); assert.equal(R.write(new Writer(), pet).done().readUInt32BE(40), 1); assert.equal(call(41690, 3), 0); const { ids } = pet.resist; assert.equal(new Set(ids.slice(0, 3)).size, 3); assert.ok(ids.slice(0, 3).every(i => R.POOL[0].includes(i)) && ids.slice(3).every(i => R.POOL[1].includes(i))); assert.equal(new Set(ids.slice(3)).size, 3);
  assert.equal(call(41690, 3), M.CANNOT); assert.equal(p.items[R.OPEN], 1); const b = R.write(new Writer(), pet).done(); assert.equal(b.length, 56); assert.deepEqual([b.readUInt32BE(40), b.readUInt16BE(12)], [2, ids[0]]);
});
test('强化：按等级表花宝石，绿宝石最多 200，不够就整次不算', t => {
  const { p, pet, call } = setup(t, { [R.OPEN]: 1, [R.RED]: 200, [R.GREEN]: 500 }); assert.equal(call(41695, 1, 1, 0), M.CANNOT); call(41690, 3); assert.equal(call(41695, 1, 30, 0), 0); assert.deepEqual([pet.resist.hurt, p.items[R.RED], pet.resist.red], [[30, 0, 0], 45, 155]); assert.equal(call(41695, 1, 1, 0), M.CANNOT); assert.equal(call(41695, 1, 30 << 8, 0), M.CANNOT);
  assert.equal(R.rates(pet).crit, 35); assert.equal(call(41695, 2, 0, 1 << 16), 0); assert.deepEqual([pet.resist.status, p.items[R.GREEN]], [[0, 0, 0, 0, 0, 1], 498]); assert.equal(call(41695, 2, 30 | 8 << 8, 0), M.CANNOT); const b = R.write(new Writer(), pet).done(); assert.deepEqual([b.readUInt16BE(0), b[34]], [30, 1]);
});
test('重置退八成；注入绿宝石后不能更换种类', t => {
  const { p, pet, call } = setup(t, { [R.OPEN]: 1, [R.RED]: 10, [R.GREEN]: 20, [R.RESET_HURT]: 1, [R.RESET_STATUS]: 1, [R.REROLL]: 1 }); call(41690, 3); assert.equal(call(41691, 1, 0), M.CANNOT); call(41695, 1, 5 | 1 << 8, 0); assert.equal(p.items[R.RED], 4); assert.equal(call(41691, 1, 0), 0); assert.deepEqual([p.items[R.RED], pet.resist.hurt], [8, [0, 0, 0]]);
  call(41695, 2, 3, 0); assert.equal(call(41450, R.REROLL, 0, ...Array(6).fill(100)), M.CANNOT); assert.equal(call(41692, 1, 1, 0), 0); assert.equal(p.items[R.GREEN], 18); assert.equal(call(41450, R.REROLL, 0, ...Array(6).fill(100)), 0);
});
test('更换种类：锁定、必得、指定', t => {
  const { p, pet, call } = setup(t, { [R.OPEN]: 1, [R.REROLL]: 5, [R.LOCK]: 2, 300913: 20, 300916: 1, 300917: 1 }); call(41690, 3); const keep = Array(6).fill(100), old = [...pet.resist.ids]; assert.equal(call(41450, R.REROLL, 0b001001, ...keep), 0); assert.deepEqual([pet.resist.ids[0], pet.resist.ids[3], p.items[R.LOCK]], [old[0], old[3], 0]); assert.equal(call(41450, R.REROLL, 1, ...keep), M.CANNOT); assert.equal(new Set(pet.resist.ids.slice(0, 3)).size, 3);
  for (let i = 0; i < 20; i++) { call(41450, 300913, 0, ...keep); assert.ok(pet.resist.ids.slice(0, 3).includes(6)); assert.equal(new Set(pet.resist.ids.slice(0, 3)).size, 3); } pet.resist.ids = [0, 6, 7, 1, 2, 4];
  assert.equal(call(41450, 300916, 0, 8, 9, 100, 100, 100, 100), M.CANNOT); assert.equal(call(41450, 300916, 0, 6, 100, 100, 100, 100, 100), M.CANNOT); assert.equal(call(41450, 300916, 0, 8, 100, 100, 5, 100, 100), 0); assert.deepEqual(pet.resist.ids, [8, 6, 7, 5, 2, 4]); assert.equal(call(41450, 300917, 0, 0, 9, 15, 10, 11, 16), 0); assert.deepEqual(pet.resist.ids, [0, 9, 15, 10, 11, 16]);
});
test('对战：抗性挡异常、减暴击、固定和百分比伤害，自己给自己的异常不挡', () => {
  const full = { hurt: [30, 30, 30], ids: [0, 6, 7, 1, 2, 4], status: [30, 30, 30, 30, 30, 30], red: 0, green: 0 }, make = (resist, random) => new Battle({ userId: 1, bag: [{ ...P.create(10, 50, 1, { dv: 0, nature: 0 }), resist }], enemy: P.create(10, 50, 0, { dv: 0, nature: 0 }), random: () => random });
  assert.equal(make(full, .4).inflict(make(full, .4).me, 0), false); let b = make(full, .4); assert.equal(b.inflict(b.me, 0, 2), false); b = make(full, .6); assert.equal(b.inflict(b.me, 0, 2), true); b = make(full, .4); assert.equal(b.inflict(b.me, 8, 2), true); b = make(full, .4); b.actor = b.me; assert.equal(b.inflict(b.me, 7, 2), true);
  b = make(full, .5); assert.equal(b.direct(b.me, 20), 13); assert.equal(b.direct(b.me, 20, true), 13); b = make(undefined, .5); assert.equal(b.direct(b.me, 20), 20);
});
test('对战中不能动抗性', t => { const { s, p, call } = setup(t, { [R.OPEN]: 1 }); s.wild = [{ id: 46, level: 3 }]; s.handle({ cmd: 2408, body: Buffer.alloc(4) }); assert.equal(call(41690, 3), M.CANNOT); assert.equal(p.items[R.OPEN], 1); });
