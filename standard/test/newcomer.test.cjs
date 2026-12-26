'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Marks = require('../src/marks.cjs'), N = require('../src/newcomer.cjs'), Abc = require('../src/abc.cjs'), Fix = require('../src/newcomer-fix.cjs'), { client } = require('../src/config.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-new-')); t.after(() => fs.rmSync(dir, { recursive: true })); const store = new Store(dir); store.create(1001, { nick: '新兵' }); const sent = [], s = new Session({ store, uid: 1001, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) });
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, step = () => nums(call(46046, 1, N.FLAG)[0].body)[1];
  /** 分出胜负。 */
  const end = won => { const b = s.battle; sent.length = 0; if (won) b.foe.pet.hp = 0; b.over = won ? 'win' : 'lose'; const act = side => ({ side, move: 0, damage: 0, loss: 0, gain: 0, remain: 1, rate: 1, times: 0, hit: false }); s.settle([act(b.me), act(b.foe)]); return sent.map(m => m.cmd); };
  const gift = n => { const m = call(41392, 1, n); assert.deepEqual(m.map(x => [x.cmd, x.result]).slice(0, 1), [[41392, 0]]); return nums(m[0].body); };
  return { s, p: s.player, call, step, end, gift, pet: id => s.allPets().find(x => x.id === id) };
}
const foe = s => [s.battle.foe.pet.id, s.battle.foe.pet.level];
test('新手剧情：从空背包一路做到结业，每步的对手、奖励和进度', t => {
  const { s, p, call, step, end, gift, pet } = setup(t); assert.deepEqual([p.bag, step()], [[], 0]); assert.equal(call(1001).at(0).result, 0);
  assert.ok(call(41392, 1, 2)[0].result > 1000); assert.deepEqual(call(4517, 1136, 0, 0, 0, 0, 0).map(m => m.cmd), [4517, 2503]); assert.deepEqual([s.battle.me.pet.id, P.statsOf(s.battle.me.pet)[0], ...foe(s)], [2887, 608, 15492, 100]);
  assert.deepEqual(end(false), [2505, 2506]); assert.equal(step(), 0); call(4517, 1136, 0, 0, 0, 0, 0); assert.deepEqual(end(true), [2505, 2506]); assert.deepEqual([step(), p.bag.length], [1, 0]);
  assert.deepEqual(gift(2), [2, 0]); assert.deepEqual(p.bag.map(x => [x.id, x.level, P.statsOf(x)[0]]), [[2826, 65, 270], [2845, 65, 267], [2858, 65, 270]]); assert.ok(call(41392, 1, 2)[0].result > 1000);
  assert.deepEqual([2826, 2845, 2858].map(id => pet(id).moves[0].id), [17709, 17779, 17839]); assert.equal(pet(2858).moves[1].id, 24306); assert.equal(pet(2858).moves[2].id, 17838); call(41129, 18062); assert.equal(s.battle, null); const fight = (id, want) => { call(41129, id); assert.deepEqual(foe(s), want); assert.ok(!end(true).includes(8004)); assert.ok(p.bag.every(x => x.hp === P.statsOf(x)[0])); };
  fight(18061, [15589, 65]); assert.equal(step(), 3); assert.deepEqual(gift(4), [1, 4, 3, 1000000, 1, 50000, 300742, 100, 300018, 100]);
  assert.equal(call(41462, 0, pet(2858).catchTime, 0, pet(2845).catchTime)[0].result, 0); assert.deepEqual(p.bag.map(x => x.id), [2826, 2858, 2845]); assert.ok(call(41462, 0, 5, 0, 6)[0].result > 1000);
  call(2318, pet(2845).catchTime, 1000000); assert.deepEqual([pet(2845).level, step()], [100, 5]); fight(18062, [15590, 65]); gift(7); assert.equal(call(45720, pet(2845).catchTime, 0, 255, 0, 0, 0, 256)[0].result, N.LOCKED);
  assert.equal(call(45720, pet(2845).catchTime, 0, 255, 0, 0, 0, 255)[0].result, 0); assert.deepEqual([pet(2845).ev, p.items[9], step()], [[0, 255, 0, 0, 0, 255], 0, 8]);
  p.bag.unshift(...p.bag.splice(1, 1)); s.changed(); assert.equal(step(), 9); assert.ok(pet(2858).moves.some(m => m.id === 17838)); call(2312, pet(2858).catchTime, 1, 1, 17838, 17835); assert.equal(step(), 10);
  fight(18063, [15591, 65]); gift(12); fight(18064, [15592, 75]); gift(14); assert.equal(step(), 14);
  for (const [item, want] of [[300791, 15], [300082, 16], [300063, 17], [300021, 18]]) { call(2326, pet(2845).catchTime, item); if (step() < want) assert.fail(`道具 ${item} 没有推进到第 ${want} 步`); } assert.equal(P.statsOf(pet(2845))[0], 412);
  fight(18065, [15593, 100]); gift(20); assert.deepEqual([pet(3582).level, p.items[1400352], p.marks.map(m => m.id)], [100, 400000, [40916, 40920]]); const blade = p.marks[0]; for (let i = 0; i < 5; i++) call(41186, blade.t); assert.equal(step(), 21);
  call(41190, blade.t, pet(3582).catchTime, 3582, 0); call(2359, pet(3582).catchTime, 0, 40916, blade.t); assert.equal(step(), 22); assert.deepEqual(gift(23), [4, 0]); assert.deepEqual(nums(call(4475, 1300926, 1300926, 2)[0].body), [1, 1300926, 1, 365 * 86400, 0, 0]); call(2604, 5, 1300926, 1300927, 1300928, 1300929, 1300930); assert.deepEqual([step(), p.clothes.length], [24, 5]);
  gift(25); gift(26); assert.deepEqual([p.bag, p.reserve, p.storage].map(l => l.map(x => [x.id, x.level])), [[[2858, 65], [2826, 65], [2845, 100], [3582, 100], [70, 1], [261, 1]], [[1633, 1], [875, 1], [798, 1]], [[3891, 80], [3889, 80], [3890, 80]]]);
  const water = pet(3891).catchTime; assert.ok(call(41467, 1, 5, water)[0].result > 1000); assert.equal(call(41467, 1, pet(2858).catchTime, water)[0].result, 0); assert.deepEqual([p.bag[0].id, p.storage[0].id], [3891, 2858]); call(2308, water); assert.equal(step(), 27);
  assert.deepEqual([p.bag[0].id, p.bag[5].id, step()], [261, 3891, 27]); call(2308, water); assert.deepEqual([p.bag[0].id, step()], [3891, 28]); assert.equal(p.coins, 210000);
});
test('新手剧情：已有的存档不会再进；中途存档重开接着原来的步骤', t => {
  const { p, call, step } = setup(t); call(4517, 1136); p.forever[N.FLAG] = 13; assert.equal(step(), 13);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-old-')); t.after(() => fs.rmSync(dir, { recursive: true })); const old = new Store(dir).get(7); assert.equal(N.active(old), false); assert.equal(N.gift(old, 2).code, N.TAKEN);
});
const file = path.join(client, 'dll/RobotCoreDLL.swf');
test('入口补丁：只改“是不是新手”这一个判断', { skip: !fs.existsSync(file) }, () => {
  const seg = d => [...Abc.tags(Abc.open(d).body)].filter(t => t.code === 82).map(t => t.data.subarray(t.data.indexOf(0, 4) + 1)), raw = fs.readFileSync(file), a = seg(raw), z = seg(Fix.fix(raw)), diff = a.flatMap((b, i) => b.equals(z[i]) ? [] : [i]); assert.equal(diff.length, 1);
  const x = Abc.parse(z[diff[0]]), body = x.bodies.get(x.classes.find(c => c.name === 'NewSeerTaskController').statics.isNewseer2020), code = z[diff[0]].subarray(body.start, body.end); assert.deepEqual([...code.subarray(0, 4)], [0xd0, 0x30, 0xd0, 0x66]); assert.deepEqual([...code.subarray(-2)], [0x96, 0x48]); assert.throws(() => Fix.fix(raw.subarray(0, 100)));
});
test('引导补丁：最后一步开头总是用箭头提示打开精灵背包，其余引导不变', { skip: !fs.existsSync(file) }, () => {
  const xml = d => [...Abc.tags(Abc.open(d).body)].filter(t => t.code === 87 && t.data.includes('<steps step="28"')).map(t => t.data.toString()), raw = fs.readFileSync(file), [a, ...more] = xml(raw), [z] = xml(Fix.fix(raw)); assert.equal(more.length, 0);
  const steps = text => text.split('<steps ').slice(1).map(v => v.split('<substep ').slice(1).map(x => ({ skip: /skip="(\d)"/.exec(x)?.[1] ?? '0', type: /type="(\d)"/.exec(x)[1] }))), [before, after] = [steps(a), steps(z)]; assert.equal(after.length, N.LAST);
  // 客户端在连着玩时会跳过 skip="1" 的小步；接下来的小步又在等背包打开，所以这一处跳过就没有任何提示了
  const skipped = list => list.flatMap((v, i) => v.flatMap((x, k) => x.skip === '1' ? [[i + 1, k + 1]] : [])); assert.deepEqual([skipped(before), skipped(after)], [[[10, 1], [28, 1]], [[10, 1]]]); assert.equal(after[27][0].type, '5');
  assert.equal(z.length, a.length); assert.equal([...a].filter((c, i) => c !== z[i]).length, 1); assert.throws(() => Fix.guide(Buffer.from('<steps step="28"><substep auto="1"/><substep skip="1"/>')), /不同/);
});
test('长效体力药剂：立刻恢复 100 点，之后 3 回合每回合 70 点', () => {
  const { Battle } = require('../src/battle.cjs'), me = P.create(2826, 100, 1, { dv: 31, nature: 0 }), foe = P.create(2826, 1, 0); foe.moves = []; me.hp = 1; const b = new Battle({ userId: 1, bag: [me], enemy: foe });
  assert.equal(b.useItem(P.items[300742]), 100); const seen = []; for (let i = 0; i < 4; i++) { b.turn(0); seen.push(me.hp); } assert.deepEqual(seen, [171, 241, 311, 311]);
});
test('新手剧情上线前的存档：客户端问进度时答已经做完，不会再进；新注册的从头开始', t => {
  const { s, step } = setup(t), { store } = s; assert.equal(step(), 0); const old = { ...store.fresh(1002, '老兵') }; delete old.forever; fs.writeFileSync(store.file(1002), JSON.stringify(old));
  const sent = [], o = new Session({ store, uid: 1002, log() {}, send: (cmd, u, result, body) => sent.push(body) }), ask = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; o.handle({ cmd, body: b }); return nums(sent[0]).at(-1); };
  assert.equal(o.recruit, false); assert.equal(ask(46046, 1, N.FLAG), N.LAST); assert.equal(ask(41080, N.FLAG), N.LAST);
});
