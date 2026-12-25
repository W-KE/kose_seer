'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Writer, Reader } = require('../src/bytes.cjs'), P = require('../src/pets.cjs'), Dex = require('../src/dex.cjs'), A = require('../src/achieve.cjs');
function setup(t, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-dex-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = []; const store = new Store(dir); edit?.(store.get());
  const s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), call = (cmd, ...v) => { sent = []; s.handle({ cmd, body: new Writer().u32(...v).done() }); return sent; };
  return { s, p: s.player, call, ask: (cmd, ...v) => new Reader(call(cmd, ...v)[0].body).rest(), store, dir };
}
const pet = (id, level = 5) => P.create(id, level, id);
/** 直接把积分凑够：每种精灵 6 分。 */
const fill = (p, n) => { const list = Object.keys(P.pets).map(Number); for (const id of list) { if (Dex.kinds(p).size >= n) break; p.dex[id] = 1; } };
test('图鉴：拥有过就算，放生不丢；进度、积分、逐个询问', t => {
  const { s, p, call, ask } = setup(t); assert.deepEqual(ask(41292, 1), [1, 1]); assert.deepEqual(ask(41292, 2), [0]); p.storage.push(pet(10)); s.changed(); p.storage.pop(); s.changed();
  assert.deepEqual(ask(41292, 1), [2, 1, 10]); assert.deepEqual(ask(43321, 2, 10, 11), [2, 10, 1, 1, 0, 11, 0, 0, 0]); assert.deepEqual(ask(46057, 2, Dex.SCORE, Dex.COUNT), [2, 12, 2]); assert.deepEqual(ask(41279, 3), [10000]); assert.deepEqual(ask(41280, 40001, 50000), [0]);
  const out = (p.storage.push(pet(16)), s.changed(), call(41279, 1)); assert.deepEqual([out[1].cmd, out[1].body.readUInt32BE(0)], [2394, 16]);
});
test('服装积分：整套 15，散件 1，座驾 5；套装里没凑齐的不算', t => {
  const { p } = setup(t), base = Dex.score(p); p.items[100027] = 1; assert.equal(Dex.score(p), base); p.items[100028] = 1; assert.equal(Dex.score(p), base + 15); p.items[1300067] = 1; assert.equal(Dex.score(p), base + 20);
});
test('等级奖励：积分够才给，不能重领，三选一要指定，一键领取跳过三选一', t => {
  const { p, call } = setup(t); assert.equal(call(41278, 1, 0)[0].result, Dex.LOCKED); fill(p, 17); const coins = p.coins; assert.equal(call(41278, 1, 0)[0].result, 0); assert.deepEqual([p.coins - coins, p.items[1400352]], [1000, 1000]); assert.equal(call(41278, 1, 0)[0].result, Dex.TAKEN);
  fill(p, 84); assert.equal(call(41278, 5, 0)[0].result, Dex.LOCKED); assert.equal(call(41278, 5, 4)[0].result, Dex.LOCKED); const out = call(41278, 0, 0); assert.equal(out[0].result, 0); assert.equal(p.coins - coins, 4000); assert.equal(call(41278, 0, 0)[0].result, Dex.LOCKED);
  call(41278, 5, 2); assert.equal(p.storage.at(-1).id, 7); assert.ok(p.dex[7]);
});
test('领完全部等级奖励不出错；称号奖励进成就，刻印直接入袋，皮肤先记账', t => {
  const { p, call } = setup(t); for (const id in P.pets) p.dex[id] = 1; for (const id of Dex.suits.flat()) p.items[id] = 1; const top = Dex.score(p); assert.ok(top >= 36000); for (let i = 1; i <= Dex.levels.length; i++) { const r = call(41278, i, 1)[0].result; assert.equal(r, Dex.levels[i - 1].need > top ? Dex.LOCKED : 0, String(i)); }
  assert.ok(A.has(p, 143, 1)); assert.ok(p.dex[4159] && p.marks.some(m => m.id === 41945)); for (const k of Object.keys(p.owed)) assert.match(k, /^(8|skin)_\d+$/);
});
test('成就：等级、收集按目标达成，提示包的数值等于目标，点数和称号累加', t => {
  const { s, p, call, ask } = setup(t); p.bag[0].level = 100; s.changed(); const out = call(3401); assert.equal(out[0].body.readUInt32BE(0), Object.keys(A.branches).length);
  const news = out.filter(m => m.cmd === 3451).map(m => new Reader(m.body).rest()); assert.equal(news.length, 10); assert.deepEqual(news.at(-1).slice(0, 4), [9, 15, 100, 99]);
  assert.deepEqual(ask(3402, 9), [9, 105, 100, 1023, 1, 13, 10]); assert.deepEqual(ask(3403), [1, 13]); assert.equal(A.points(p), 105); assert.deepEqual(ask(3454).slice(0, 4), [9, 10, 0, 0]); assert.deepEqual([ask(3454)[4], ask(3454)[10], ask(3454)[6]], [10, 10, 0]); assert.equal(ask(3454).length, 18);
  assert.equal(call(3404, 1)[0].result, Dex.LOCKED); assert.deepEqual(ask(3404, 13), [13]); assert.equal(p.title, 13); assert.deepEqual(ask(3404, 0), [0]);
});
test('成就：战胜 BOSS 按位登记，提示包是新旧两个按位值', t => {
  const { s, p, call, ask } = setup(t); p.tasks[301] = 3; p.tasks[303] = 3; A.won(p, 47, 1); s.changed(); const news = call(3405, 2).filter(m => m.cmd === 3451).map(m => new Reader(m.body).rest());
  const two = news.filter(n => n[0] === 2).sort((a, b) => a[2] - b[2]); assert.deepEqual(two.map(n => n.slice(2, 4)), [[1, 0], [5, 1]]); assert.ok(news.some(n => n[0] === 14 && n[2] === 1 && n[3] === 0)); assert.deepEqual(ask(3402, 2), [2, 20, 0, 5, 0, 0]);
});
test('推荐成就：整组达成才能领奖，只能领一次', t => {
  const { s, p, call, ask } = setup(t); assert.equal(ask(9528, 1, 10)[0], 10); assert.equal(call(9529, 5)[0].result, Dex.LOCKED); p.bag[0].level = 100; s.changed(); call(3405, 1); assert.deepEqual(ask(9528, 1, 10).slice(13, 16), [5, 0, 31]);
  const coins = p.coins, out = call(9529, 5); assert.deepEqual(out.map(m => m.cmd), [9529, 11187]); assert.deepEqual([p.coins - coins, p.items[300139], p.items[400063]], [100000, 1, 1]); assert.equal(call(9529, 5)[0].result, Dex.LOCKED); assert.deepEqual(ask(9528, 1, 10).slice(13, 16), [5, 1, 31]); assert.deepEqual(ask(41040, p.id), [1]);
});
test('授勋：点数够一级升一级，登录包带军衔和称号', t => {
  const { s, p, call, ask } = setup(t); assert.equal(call(3406)[0].result, Dex.LOCKED); for (const b of A.branches[64].rules) p.tasks[b.need] = 3; for (const b of A.branches[2].rules) p.tasks[b.need] = 3; s.changed(); assert.ok(A.points(p) >= 600); assert.deepEqual(ask(3406), [1]);
  assert.ok(A.has(p, 58, 1)); assert.ok(A.titles(p).includes(47)); call(3404, 47); const all = new Reader(call(1001)[0].body).rest(); assert.ok(all.length); assert.equal(p.title, 47);
});
test('旧存档静默补登：不弹提示，从先锋队任务补战胜次数', t => {
  const { p, call } = setup(t, p => { p.tasks[302] = 3; p.storage.push(pet(300, 100)); delete p.wins; }); assert.equal(p.wins[34], 1); assert.ok(A.has(p, 2, 2) && A.has(p, 9, 10)); assert.deepEqual(call(41279, 1).map(m => m.cmd), [41279]);
});
