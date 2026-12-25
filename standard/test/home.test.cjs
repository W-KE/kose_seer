'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs');
const words = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
test('进出自己的小屋：地图号是米米号，小屋里没有野生精灵，存档仍记外面的地图', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-home-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log: () => {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, call = (cmd, ...v) => { sent = []; s.handle({ cmd, body: words(...v) }); return sent; };
  call(2001, 0, 10, 400, 300); const outside = p.map; assert.equal(outside, 10);
  const used = call(10006, p.id)[0]; assert.deepEqual([used.result, used.body.readUInt32BE(0), used.body.readUInt32BE(8)], [0, p.id, 3]);
  const enter = call(10001, 0, 0, p.id, 173, 338); assert.deepEqual(enter.map(m => m.cmd), [10001, 2001]); assert.ok(enter[1].body.includes(words(p.id))); assert.equal(p.map, outside);
  const inside = call(2003); assert.deepEqual(inside.map(m => m.cmd), [2003, 2004]); assert.ok(inside[1].body.every(b => !b)); assert.equal(call(10007)[0].body.readUInt32BE(0), 6);
  assert.deepEqual(call(10003, 1, 10, 0, 0, 0).map(m => m.cmd), [10003]); call(2001, 0, 10, 400, 300); assert.deepEqual(call(2003).map(m => m.cmd), [2003, 2004]);
});
test('别人的小屋不存在', t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-home-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], s = new Session({ store: new Store(dir), log: () => {}, send: cmd => sent.push(cmd) }); s.handle({ cmd: 10001, body: words(0, 0, 12345, 0, 0) }); assert.deepEqual(sent, [10001]); });
test('免费家具：开局摆好经验分配器，改摆放后保存；没有的、重复的不收', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-home-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log: () => {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), call = (cmd, ...v) => { sent = []; s.handle({ cmd, body: words(...v) }); const b = sent[0].body; return Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4)); };
  const before = call(10006, s.player.id); assert.equal(before[2], 3); assert.equal(before.length, 3 + 15); assert.ok(before.includes(500514)); const store = call(10007); assert.equal(store[0], 6); assert.equal(store.length, 19);
  call(10008, 0, 4, 500514, 5000, 300, 1, 0, 500514, 1, 1, 0, 0, 500532, 1, 1, 0, 0, 500503, 200, 210, 0, 0); assert.deepEqual(call(10006, s.player.id).slice(2), [2, 500514, 960, 300, 1, 0, 500503, 200, 210, 0, 0]);
  assert.deepEqual(new Store(dir).get(s.player.id).home.map(f => f[0]), [500514, 500503]); call(10008, 0, 0); assert.equal(call(10006, s.player.id)[2], 0);
});
test('基地商店：扣赛尔豆，进仓库能摆，每种有上限；不在价目表里的不卖', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-home-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log: () => {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player, call = (cmd, ...v) => { sent = []; s.handle({ cmd, body: words(...v) }); return sent; };
  p.coins = 7500; const out = call(43324, 2, 2, 500017, 1); assert.deepEqual(out.map(m => [m.cmd, m.result]), [[43324, 0], [11187, 0]]); assert.equal(out[1].body.readUInt32BE(0), 1500); assert.ok(call(43324, 2, 2, 500017, 1)[0].result > 1000);
  assert.ok(call(43324, 2, 2, 500015, 1)[0].result > 1000); assert.ok(call(43324, 2, 2, 500001, 1)[0].result > 1000); assert.equal(p.coins, 1500); assert.equal(call(10007)[0].body.readUInt32BE(0), 7);
  call(10008, 0, 2, 500017, 0, 0, 0, 0, 500015, 0, 0, 0, 0); assert.deepEqual(p.home.map(f => f[0]), [500017]);
});
