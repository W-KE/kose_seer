'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), N = require('../src/new-year.cjs'), Super = require('../src/super-evolution.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), at = (y, m, d, h = 12) => Date.UTC(y, m - 1, d, h - 8) / 1000;
function setup(t, when = at(2026, 12, 30)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-newyear-')), now = N.clock.now; N.clock.now = () => when; t.after(() => { N.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(3, 50, 1)];
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, code = (...v) => call(...v).find(m => m.cmd === v[0]).result;
  /** 挑战没有自己的回包，开打就是成功。 */
  const fightCode = id => { const m = call(41129, id); return s.battle ? 0 : m.find(x => x.cmd === 41129).result; };
  const read = id => nums(call(46046, 1, id)[0].body)[1], over = won => { const b = s.battle; if (won) b.foe.pet.hp = 0; b.over = won ? 'win' : 'lose'; s.endBattle(won ? p.id : 0, 0, won); }, act = (kind, n = 0) => code(43306, kind, n);
  const state = () => { const v = read(10588); return [v & 15, v >> 4 & 15, v >> 8 & 15, v >> 12 & 15]; }, find = () => { act(12, 1); act(12, 2); const n = state()[2]; assert.equal(fightCode(14976 + n), 0); over(true); };
  return { s, p, sent, call, code, fightCode, read, over, act, state, find, go: w => { when = w; } };
}
const book = p => p.items[N.BOOK] || 0;
test('配置：对手、道具、超进化编号都存在', () => {
  for (const id of [...N.Rule.trial.foes, ...N.Rule.warmUp.foes, ...N.Rule.pets.list]) assert.ok(P.pets[id], id); for (const id of Object.keys(N.Rule.evolve)) assert.ok(P.pets[Super.entries.find(e => e.id === +id).to]);
  const items = require('../generated/items.json'); assert.ok(items); assert.equal(N.Rule.shop.length, 6); assert.equal(N.Rule.books.length, 8);
});
test('试炼：猜错记下来、不给书，猜对得书，五次封顶，第二天恢复', t => {
  const { p, act, fightCode, state, over, find, go } = setup(t); assert.equal(fightCode(14977), N.UNMET); assert.equal(act(12, 2), N.UNMET); act(12, 1); act(12, 2); const [guessing, found, at1] = state(); assert.deepEqual([guessing, found], [1, 0]); assert.ok(at1 >= 1 && at1 <= 4); act(12, 1); assert.equal(state()[2], at1);
  const wrong = at1 === 1 ? 2 : 1; fightCode(14976 + wrong); over(false); assert.equal(state()[3], 0); fightCode(14976 + wrong); over(true); assert.equal(state()[3], 1 << wrong - 1); assert.equal(book(p), 0); assert.equal(fightCode(14976 + wrong), N.UNMET);
  fightCode(14976 + at1); over(true); assert.deepEqual(state(), [0, 1, 0, 0]); assert.equal(book(p), 1); for (let i = 0; i < 4; i++) find(); assert.equal(book(p), 5); assert.equal(act(12, 1), N.LIMIT); go(at(2026, 12, 31, 0)); assert.deepEqual(state(), [0, 0, 0, 0]); find(); assert.equal(book(p), 6);
});
test('开场对话只看一次', t => { const { call, act } = setup(t), seen = () => call(42023, 1, 9747)[0].body[4]; assert.equal(seen(), 0); act(12, 0); assert.equal(seen(), 1); });
test('热身战：每天十次，赢了 20 或 40 福气值，前三场各得一张券，对手与首发同级', t => {
  const { s, p, act, read, over } = setup(t); assert.equal(read(207018), 10 | 256); let luck = 0; for (let i = 0; i < 10; i++) { assert.equal(act(7, 2), 0); assert.equal(s.battle.foe.pet.level, 50); over(i !== 1); const got = read(104665) - luck; luck += got; assert.ok(i === 1 ? got === 0 : got === 20 || got === 40); }
  assert.equal(act(7, 2), N.LIMIT); assert.equal(read(207018), 256); assert.equal(p.items[N.TICKET], 2);
});
test('报到：只在 12 月 29 日到 1 月 4 日，每天一次，节日三天多给书和药剂，下一届重来', t => {
  const { p, act, read, go } = setup(t, at(2026, 12, 28)); assert.equal(act(7, 1), N.UNMET); go(at(2026, 12, 29)); assert.equal(act(7, 1), 0); assert.equal(act(7, 1), N.TAKEN); assert.deepEqual([p.items[N.TICKET], book(p)], [2, 0]); go(at(2027, 1, 1)); assert.equal(act(7, 1), 0); assert.deepEqual([p.items[N.TICKET], book(p), p.items[300697]], [4, 1, 4]);
  assert.equal(read(104663), 0b1001); go(at(2027, 1, 5)); assert.equal(act(7, 1), N.UNMET); go(at(2027, 12, 29)); assert.equal(read(104663), 0);
});
test('福气大作战：要入场券，分数按客户端的编码拆开，单局最多 30 个，累计领奖', t => {
  const enc = n => [0, 1, 2, 3].reduce((v, i) => v + (n >> i * 4 & 15) * 16 ** (2 * i + 1) + 7 * 16 ** (2 * i), 0); for (const n of [0, 9, 21, 30, 999]) assert.equal(N.score(enc(n)), n);
  const { p, act, read } = setup(t); assert.equal(act(9, enc(20)), N.UNMET); assert.equal(act(8), N.NO_ITEM); p.items[N.TICKET] = 2; assert.equal(act(10, 1), N.UNMET); act(8); assert.equal(act(9, enc(12)), 0); assert.equal(act(9, enc(12)), N.UNMET); assert.deepEqual([read(10589), read(104665)], [12, 24]); act(8); act(9, enc(500)); assert.deepEqual([read(10589), read(104665), p.items[N.TICKET]], [42, 84, 0]);
  assert.equal(act(10, 1), 0); assert.equal(act(10, 1), N.TAKEN); assert.equal(act(10, 2), 0); assert.equal(act(10, 3), N.UNMET); assert.equal(read(10587), 3); assert.equal(p.items[400065], 5);
});
test('商店：收福气值或书，有限购，下一届重算', t => {
  const { p, act, code, read, go } = setup(t); assert.equal(act(11, 6), N.NO_ITEM); act(12, 0); p.newYear.luck = 2000; for (let i = 0; i < 5; i++) assert.equal(act(11, 6), 0); assert.equal(act(11, 6), N.LIMIT); assert.deepEqual([book(p), read(104665)], [5, 1250]); assert.equal(act(11, 1), 0); assert.equal(read(107145), 0x500001); assert.equal(act(11, 7), N.UNMET);
  for (let i = 0; i < 2; i++) assert.equal(code(45900, 4, 7), 0); assert.equal(code(45900, 4, 7), N.LIMIT); assert.equal(read(140006), 0x20000000); assert.equal(book(p), 3); assert.equal(p.items[300644], 2); go(at(2027, 12, 30)); assert.equal(read(140006), 0);
});
test('四只元旦精灵：两本书换原形，再用书超进化，梅诺西斯另收 200 福气值', t => {
  const { p, act, code, read } = setup(t); assert.equal(act(13, 1), N.NO_ITEM); act(12, 0); p.items[N.BOOK] = 8 + 9 + 5; for (let i = 1; i <= 4; i++) assert.equal(act(13, i), 0); const got = [196, 594, 1052, 1474].map(id => p.storage.find(x => x.id === id));
  const go = (pet, id) => code(43076, pet.catchTime, id); assert.equal(go(got[0], 901), N.UNMET); assert.deepEqual([go(got[0], 900), go(got[2], 901), go(got[1], 902)], [0, 0, 0]); assert.equal(go(got[3], 903), N.NO_ITEM); p.newYear.luck = 250; assert.equal(go(got[3], 903), 0);
  assert.deepEqual(got.map(x => x.id), [1473, 3982, 2056, 4457]); assert.deepEqual([book(p), read(104665)], [0, 50]);
});
