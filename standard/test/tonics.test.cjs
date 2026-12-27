'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), Shop = require('../src/shop.cjs'), Tonics = require('../src/tonics.cjs'), L = require('../src/layouts.cjs'), { Writer } = require('../src/bytes.cjs');
const ONE = 300652, TWENTY = 300654, SIXTY = 300655, HUNDRED = 300700, ATTACK = 300057, SPEED = 300059, CRIT = 300050, CALM = 300060;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-tonic-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), raw = (cmd, body) => { sent.length = 0; s.handle({ cmd, body }); return [...sent]; };
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return raw(cmd, b); }, buy = (id, n) => { const b = Buffer.alloc(6); b.writeUInt32BE(id); b.writeUInt16BE(n, 4); return raw(1104, b); };
  return { s, p: s.player, pet: s.player.bag[0], call, buy };
}
const words = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
test('升级秘药：升级、保留本级经验、学技能、扣一个', t => {
  const { p, pet, call } = setup(t); p.items[ONE] = 2; p.items[TWENTY] = 1; pet.exp += 7; const max = P.statsOf(pet)[0]; pet.hp = max - 3;
  assert.equal(call(2377, ONE, pet.catchTime)[0].result, 0); assert.deepEqual([pet.level, pet.exp, p.items[ONE]], [6, P.expOf(pet, 6) + 7, 1]); assert.equal(pet.hp, P.statsOf(pet)[0] - 3);
  call(2377, TWENTY, pet.catchTime); assert.equal(pet.level, 26); assert.equal(pet.moves.length, 4); assert.equal(p.items[TWENTY], 0); assert.equal(call(2377, TWENTY, pet.catchTime)[0].result, Tonics.CANNOT);
});
test('60 级、100 级秘药和满级的限制，用不了就不扣', t => {
  const { p, pet, call } = setup(t); Object.assign(p.items, { [ONE]: 1, [SIXTY]: 2, [HUNDRED]: 1 });
  call(2377, SIXTY, pet.catchTime); assert.equal(pet.level, 60); assert.equal(call(2377, SIXTY, pet.catchTime)[0].result, Tonics.CANNOT); assert.equal(p.items[SIXTY], 1);
  call(2377, HUNDRED, pet.catchTime); assert.equal(pet.level, 100); assert.equal(call(2377, ONE, pet.catchTime)[0].result, Tonics.MAXED); assert.equal(p.items[ONE], 1);
});
test('对战中和不存在的精灵都不能用', t => { const { s, p, pet, call } = setup(t); p.items[ONE] = p.items[ATTACK] = 1; assert.equal(call(2377, ONE, 1)[0].result, Tonics.CANNOT); s.wild = [{ id: 10, level: 3 }]; call(2408, 0); assert.equal(call(2377, ONE, pet.catchTime)[0].result, Tonics.CANNOT); assert.equal(call(2610, pet.catchTime, ATTACK)[0].result, Tonics.CANNOT); assert.deepEqual([p.items[ONE], p.items[ATTACK]], [1, 1]); });
test('能量珠：同种替换，异种并存，回包带剩余次数', t => {
  const { p, pet, call } = setup(t); Object.assign(p.items, { [ATTACK]: 1, 300047: 1, [SPEED]: 1 }); const b = call(2610, pet.catchTime, 300047)[0].body; assert.deepEqual([b.readUInt32BE(0), b.readUInt16BE(4), b[6]], [pet.catchTime, 26, 20]);
  call(2610, pet.catchTime, ATTACK); call(2610, pet.catchTime, SPEED); assert.deepEqual(pet.beads, [{ item: ATTACK, left: 20 }, { item: SPEED, left: 10 }]); assert.equal(call(2610, pet.catchTime, ONE)[0].result, Tonics.CANNOT);
});
test('精灵资料包按客户端 PetEffectInfo 的顺序带上能量珠', t => {
  const { pet } = setup(t), plain = L.pet(new Writer(), pet).done(); pet.beads = [{ item: ATTACK, left: 7 }]; const b = L.pet(new Writer(), pet).done(), at = 4 + 16 + 22 * 4 + 40 + 32; assert.equal(b.length, plain.length + 24); assert.equal(b.readUInt16BE(at), 1);
  const e = b.subarray(at + 2); assert.deepEqual([e.readUInt32BE(0), e[4], e[5], e.readUInt16BE(6), e[8], e[9], e[10]], [ATTACK, 2, 7, 26, 1, 0, 45]);
});
test('能量珠的对战加成：能力值、暴击、双方减伤', () => {
  const damage = (mine, theirs, random) => { const b = new Battle({ userId: 1, bag: [P.create(1, 50, 1, { nature: 0, dv: 0, moves: [{ id: 10001, pp: 9 }], beads: mine })], enemy: P.create(10, 50, 0, { nature: 0, dv: 0, moves: [{ id: 10001, pp: 9 }], beads: theirs }), random: () => random }); const acts = b.turn(10001); return { b, mine: acts.find(a => a.side === b.me), foe: acts.find(a => a.side === b.foe) }; };
  const base = damage([], [], .5), hit = damage([{ item: ATTACK, left: 1 }], [], .5), calm = damage([{ item: CALM, left: 1 }], [], .5); assert.equal(hit.b.me.stats[1], base.b.me.stats[1] + 45); assert.ok(hit.mine.damage > base.mine.damage); assert.ok(calm.mine.damage < base.mine.damage && calm.foe.damage < base.foe.damage);
  const near = 1.5 / 16; assert.equal(damage([], [], near).mine.crit, false); assert.equal(damage([{ item: CRIT, left: 1 }], [], near).mine.crit, true);
});
test('每场上过场的精灵扣一次，用完移除，没上场的不扣', t => {
  const { s, p, pet, call } = setup(t), other = { ...P.create(1, 5, 9), beads: [{ item: ATTACK, left: 3 }] }; p.bag.push(other); pet.beads = [{ item: ATTACK, left: 2 }, { item: CALM, left: 1 }]; s.wild = [{ id: 10, level: 3 }];
  call(2408, 0); call(2410); assert.deepEqual(pet.beads, [{ item: ATTACK, left: 1 }]); assert.equal(other.beads[0].left, 3); call(2408, 0); call(2410); assert.equal(pet.beads, undefined);
});
test('商城：100 级秘药由客户端用兑换编号来换，购物车里也一样', t => {
  const { p, call, buy } = setup(t); p.diamonds = 200; assert.deepEqual(buy(251038, 1).map(m => m.cmd), [1104]); assert.deepEqual(words(call(2901, 10445)[0].body), [0, 0, 0, 0, 0, 1, HUNDRED, 1, 0]); assert.equal(p.items[HUNDRED], 1); assert.equal(call(2901, 10445)[0].result, Shop.GONE);
  call(45113, 1, 251038, 2); assert.deepEqual(call(1110).map(m => m.cmd), [1110]); assert.equal(call(2904, 10445, 2)[0].result, 0); assert.deepEqual([p.items[HUNDRED], p.diamonds], [3, 20]);
  assert.equal(buy(240133, 1)[0].result, Shop.GONE);
});
test('商城里的升级秘药和能量珠都能买', () => { for (const id of [240147, 240148, 240149, 240150, 251038, 240032, 240040, 240041, 240042, 240043, 240044, 240045]) { const g = Shop.diamonds[id]; assert.ok(g && (Tonics.levels[g.item] || Tonics.beads[g.item]), `${id}`); } });
test('新手引导标为已完成，否则客户端不让在背包里用道具', t => { const { call } = setup(t); assert.deepEqual([...call(42023, 2, 23027, 23046)[0].body.subarray(4)], [1, 1]); });
