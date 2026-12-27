'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), C = require('../src/collect.cjs'), { client } = require('../src/config.cjs'), Abc = require('../src/abc.cjs');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-collect-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) });
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return sent[0]; }, nums = m => Array.from({ length: m.body.length / 4 }, (_, i) => m.body.readUInt32BE(i * 4)); return { s, p: s.player, call, nums };
}
test('收集计划：四只原形态凑齐才能领，第一组任选一只初始精灵', t => {
  const { p, call, nums } = setup(t), [a, b, c, d] = C.GROUPS[1].need; let at = 1; const put = (list, id) => list.push(P.create(id, 5, at++)); put(p.bag, a); put(p.reserve, b); put(p.storage, c); put(p.storage, P.pets[d].to || a);
  assert.deepEqual(nums(call(2313, 1)), [1, 0]); assert.equal(call(2311, 1, 7).result, C.UNDONE); put(p.storage, d); assert.equal(call(2311, 1, 71).result, C.UNDONE); assert.equal(call(2311, 9, 7).result, C.UNDONE);
  const [id, time] = nums(call(2311, 1, 7)); assert.equal(id, 7); assert.deepEqual([p.storage.at(-1).id, p.storage.at(-1).level, p.storage.at(-1).catchTime], [7, 1, time]); assert.deepEqual(nums(call(2313, 1)), [1, 0]); assert.deepEqual(nums(call(2313, 2)), [2, 0]);
});
test('收集计划的名单和奖励与客户端面板里的一致，第一组都能抓到', { skip: !fs.existsSync(client) }, () => {
  const raw = fs.readFileSync(path.join(client, 'module/com/robot/module/app/PetCollectionPanel.swf')), text = [...Abc.tags(require('node:zlib').inflateSync(raw.subarray(8)))].find(t => t.code === 87).data.toString('utf8', 6), ids = tag => [...text.matchAll(new RegExp(`<${tag} id="(\\d+)"`, 'g'))].map(m => +m[1]);
  assert.deepEqual(Object.values(C.GROUPS).flatMap(g => g.need), ids('pet').slice(0, 24)); assert.deepEqual(Object.values(C.GROUPS).map(g => g.reward[0]), ids('rewardPet').slice(0, 6)); for (const id of C.GROUPS[1].need) assert.ok(Object.values(P.wild).some(l => l.some(e => e[0] === id)), id);
});
test('第一组能领两次，两次要选不同的；面板领满两次后才显示领过', t => {
  const { p, call, nums } = setup(t); let at = 1; for (const id of C.GROUPS[1].need) p.storage.push(P.create(id, 5, at++));
  assert.equal(call(2311, 1, 7).result || 0, 0); assert.deepEqual(nums(call(2313, 1)), [1, 0]); assert.equal(call(2311, 1, 7).result, C.TAKEN);
  assert.equal(call(2311, 1, 4).result || 0, 0); assert.deepEqual(nums(call(2313, 1)), [1, 1]); assert.equal(call(2311, 1, 1).result, C.TAKEN);
  assert.deepEqual(p.storage.map(x => x.id).filter(id => [1, 4, 7].includes(id)), [7, 4]);
});
