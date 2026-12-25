'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Writer } = require('../src/bytes.cjs');
test('捡喷水套装、穿上、射击；不能白拿别的服装，也穿不上没有的', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-cloth-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player;
  const call = (cmd, ...v) => { sent = []; s.handle({ cmd, body: new Writer().u32(...v).done() }); return sent[0]; }, words = b => Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4));
  assert.ok(call(2606, 2, 100052, 100001).result > 1000); assert.equal(p.items[100052], undefined);
  assert.equal(call(2606, 3, 100052, 100053, 100054).result, 0); assert.equal(call(2606, 3, 100052, 100053, 100054).result, 0); assert.equal(p.items[100052], 1);
  const row = words(call(4475, 100001, 101000, 2).body); assert.deepEqual([row[0], row[1]], [3, 100052]); assert.ok(row[3] > 0, "服装要有耐久，不然客户端不让穿");
  assert.deepEqual(words(call(2604, 3, 100052, 100048, 100052).body), [p.id, 1, 100052, 1]); assert.deepEqual(p.clothes, [100052]);
  assert.deepEqual(words(call(2104, 100052, 0, 305, 60).body), [p.id, 100052, 0, 305, 60]); assert.deepEqual(words(call(2604, 0).body), [p.id, 0]);
});
