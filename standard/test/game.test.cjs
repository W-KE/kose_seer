'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), { Reader } = require('../src/bytes.cjs'), { sessionKey } = require('../src/cipher.cjs');
function setup(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-std-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }); const call = (cmd, ...v) => { sent.length = 0; const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); s.handle({ cmd, body: b }); return [...sent]; }; return { s, call, dir }; }
/** 按客户端 PetInfo 的读取顺序读一只精灵。 */
function readPet(r) { const id = r.u32(); r.text(16); const a = []; for (let i = 0; i < 22; i++) a.push(r.u32()); const moves = []; for (let i = 0; i < 5; i++) moves.push([r.u32(), r.u32()]); const catchTime = r.u32(); for (let i = 0; i < 7; i++) r.u32(); assert.equal(r.u16(), 0); for (let i = 0; i < 14 + 5 + 18 + 3; i++) r.u32(); return { id, level: a[4], hp: a[8], maxHp: a[9], moves, catchTime }; }
test('登录包能按客户端顺序读完，末尾正好是会话种子', t => {
  const { s, call } = setup(t), [m] = call(1001), r = new Reader(m.body), skip = n => { r.p += n; };
  assert.equal(r.u32(), s.player.id); r.u32(); assert.equal(r.text(16), '赛尔'); skip(36); assert.equal(r.u32(), 10000); skip(4 + 2 + 16 + 1 + 48); assert.equal(r.u32(), 1);
  skip(24 + 4 + 44 + 610 + 28 + 36 + 56 + 1 + 48 + 4); assert.equal(r.u32(), 2); skip(8 + 28 + 16 + 16 + 4 + 32 + 12 + 20 + 1000); assert.equal(r.u32(), 1);
  const p = readPet(r); assert.equal(p.id, 1); assert.equal(p.level, 5); assert.equal(p.hp, p.maxHp); assert.equal(r.u32(), 0); assert.equal(r.u32(), 0); skip(80); assert.equal(s.key, sessionKey(r.u32(), s.player.id)); assert.equal(r.left, 0);
});
test('看过的引导存下来，登录时带回去', t => { const { s, call } = setup(t); call(1013, 2, 299, 1, 5, 1); call(1013, 1, 5, 0); const L = require('../src/layouts.cjs'), a = L.login(s.player, 1), b = L.login({ ...s.player, seen: [] }, 1), diff = [...a].flatMap((v, i) => v === b[i] ? [] : [[i, v ^ b[i]]]); assert.equal(diff.length, 1); assert.equal(diff[0][1], 1 << 3); });
test('野外对战：打赢得经验并存盘', t => {
  const { s, call, dir } = setup(t), me = s.player.bag[0]; Object.assign(me, P.create(1, 50, me.catchTime, { moves: [{ id: 10001, pp: 35 }] })); const exp = me.exp; s.wild = [{ id: 46, level: 2 }]; // 不掉材料的精灵；偶尔掉原石的提示不看
  assert.deepEqual(call(2408, 0).map(m => m.cmd), [2503, 2408]); assert.equal(call(2404)[0].cmd, 2504); let last; for (let i = 0; i < 20 && s.battle; i++) last = call(2405, 10001).filter(m => m.cmd !== 2394 && m.cmd !== 3451 && m.cmd !== 8004).map(m => m.cmd);
  assert.deepEqual(last, [2405, 2505, 2508, 2506, 11187]); assert.ok(me.exp > exp); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, s.player.id + '.json'))).bag[0].exp, me.exp);
});
test('捕捉：无敌胶囊必中并进背包', t => { const { s, call } = setup(t); s.player.items[300006] = 1; s.wild = [{ id: 10, level: 3 }]; call(2408, 0); assert.deepEqual(call(2409, 300006).map(m => m.cmd), [2409, 2506, 2394]); assert.equal(s.player.bag[1].id, 10); assert.notEqual(s.player.bag[1].catchTime, s.player.bag[0].catchTime); });
test('精灵可以在出战、待命背包和仓库之间移动，出战背包不会被清空', t => {
  const { s, call } = setup(t), p = s.player, [a] = p.bag, b = { ...a, catchTime: a.catchTime + 1 }; p.bag.push(b);
  assert.equal(call(2304, b.catchTime, 2)[0].body.readUInt32BE(8), 1); assert.deepEqual([p.bag.length, p.reserve.length], [1, 1]);
  assert.ok(call(2304, a.catchTime, 0)[0].result > 1000); assert.equal(p.bag.length, 1);
  assert.equal(call(2304, b.catchTime, 0)[0].body.length, 12); assert.deepEqual([p.reserve.length, p.storage.length], [0, 1]);
  call(2304, b.catchTime, 1); assert.equal(p.bag[1], b);
});
test('仓库面板列出所有精灵和位置', t => { const { s, call } = setup(t), [a] = s.player.bag; s.player.storage.push({ ...a, catchTime: 9 }); const b = call(45543, 0, 999)[0].body; assert.deepEqual([0, 12, 28].map(i => b.readUInt32BE(i)), [2, 2, 0]); assert.equal(call(45543, 1000, 1999)[0].body.readUInt32BE(0), 0); });
test('换技能只接受已学会的技能，顺序可以调整', t => {
  const { s, call } = setup(t), p = s.player.bag[0]; Object.assign(p, { id: 1, level: 13, moves: [{ id: 10001, pp: 1 }, { id: 20001, pp: 2 }] });
  call(2312, p.catchTime, 1, 1, 10001, 10003); assert.deepEqual(p.moves.map(m => m.id), [10003, 20001]);
  assert.ok(call(2312, p.catchTime, 1, 1, 20001, 20008)[0].result > 1000); assert.ok(call(2312, p.catchTime, 1, 1, 20001, 10003)[0].result > 1000);
  call(2328, p.catchTime, 20001, 10003, 0, 0); assert.deepEqual(p.moves.map(m => m.id), [20001, 10003]);
});
test('开战包带上场下精灵的血量', t => {
  const { s, call } = setup(t), [a] = s.player.bag, b = { ...a, catchTime: 77, hp: 5 }; s.player.bag.push(b); s.wild = [{ id: 10, level: 3 }]; call(2408, 0);
  const body = call(2404)[0].body, at = 8 + 4 + 4 + 16 + 20 + 14 * 4 + 4; assert.deepEqual([0, 4, 8].map(i => body.readUInt32BE(at + i)), [1, 77, 5]);
});
test('对战道具面板列出胶囊', t => { const { s, call } = setup(t); s.player.items = { 300001: 3 }; const b = call(45792)[0].body; assert.deepEqual([b.readUInt32BE(0), b.readUInt32BE(4), b.readUInt32BE(8)], [1, 300001, 3]); });
test('对战药剂：回血、扣数量、对手照常行动', t => {
  const { s, call } = setup(t), p = s.player.bag[0]; s.wild = [{ id: 10, level: 2 }]; call(2408, 0); p.hp = 1; const n = s.player.items[300011], sent = call(2406, p.catchTime, 300011, 0);
  assert.deepEqual(sent.map(m => m.cmd), [2406, 2505]); assert.equal(s.player.items[300011], n - 1); const b = sent[0].body, healed = b.readUInt32BE(12); assert.ok(healed > 0); assert.equal(b.readUInt32BE(8), 1 + healed); assert.equal(b.readUInt32BE(16), 0); assert.equal(s.battle.round, 1);
  s.player.items[300011] = 0; assert.ok(call(2406, p.catchTime, 300011, 0)[0].result > 1000);
});
test('没有胶囊不能捕捉，也不消耗回合', t => { const { s, call } = setup(t); s.wild = [{ id: 10, level: 3 }]; call(2408, 0); const [m] = call(2409, 300006); assert.ok(m.result > 1000); assert.equal(s.battle.round, 0); });
test('引导等开关会保存', t => { const { s, call } = setup(t); call(42019, 23626, 1); assert.deepEqual([...call(42023, 2, 23626, 5)[0].body], [0, 0, 0, 2, 1, 0]); });
test('逃跑后可以再次开战', t => { const { s, call } = setup(t); s.wild = [{ id: 10, level: 3 }]; call(2408, 0); call(2410); assert.equal(s.battle, null); assert.equal(call(2408, 0)[0].cmd, 2503); });
test('没学过的技能不能用', () => { const b = new Battle({ userId: 1, bag: [P.create(1, 5, 1)], enemy: P.create(10, 5, 0) }); assert.equal(b.turn(99999), null); assert.equal(b.round, 0); });
test('克制：水克火、草克水', () => { assert.equal(P.typeRate(2, 3), 2); assert.equal(P.typeRate(1, 2), 2); });
test('附加效果按官方参数个数取值', () => { const b = new Battle({ userId: 1, bag: [P.create(1, 17, 1, { moves: [{ id: 20008, pp: 5 }] })], enemy: P.create(16, 1, 0, { moves: [{ id: 20002, pp: 0 }] }), random: () => .5 }); b.turn(20008); assert.deepEqual(b.me.stages, [1, 1, 0, 0, -1, 0]); });
