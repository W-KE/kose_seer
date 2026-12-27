'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs');
const SEED = 1, GRASS = 2, FLOWER = 3, PIPI = 10, XITA = 59, YOUYOU = 91;
const NEUTRAL = +Object.keys(P.natures).find(n => P.natures[n].every(v => v === 1));
const pet = (id, level, extra) => P.create(id, level, 1, { nature: NEUTRAL, dv: 0, ...extra });
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-grow-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) });
  return { s, p: s.player, call: (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; } };
}
test('到级自动进化，体力随上限增长，经验不变', () => {
  const a = pet(SEED, 17); a.hp -= 5; const lost = P.statsOf(a)[0] - a.hp; P.gainExp(a, P.expOf(a, 18) - P.expOf(a, 17)); assert.deepEqual([a.id, a.level, a.exp], [GRASS, 18, P.expOf(a, 18)]); assert.equal(P.statsOf(a)[0] - a.hp, lost);
});
test('一次升很多级：连续进化，按进化后的样子学技能', () => {
  const a = pet(SEED, 5), { levels, learned } = P.gainExp(a, P.expOf(a, 100)); assert.deepEqual([a.id, a.level, levels], [FLOWER, 100, 95]);
  const ids = learned.map(l => l.id); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.some(id => !P.pets[SEED].moves.some(m => m[0] === id))); assert.equal(a.moves.length, 4);
});
test('早就够级的精灵打赢后补上进化，包括已经满级的', () => { const a = pet(SEED, 21), b = pet(SEED, 100); P.gainExp(a, 1); P.gainExp(b, 1); assert.deepEqual([a.id, b.id], [GRASS, FLOWER]); });
test('倒下的精灵进化后仍然是倒下的', () => { const a = pet(SEED, 17); a.hp = 0; P.gainExp(a, P.expOf(a, 18)); assert.equal(a.hp, 0); });
test('要去进化仓的精灵不会自动进化', () => { const a = pet(XITA, 18); P.gainExp(a, P.expOf(a, 30)); assert.equal(a.id, XITA); });
test('所有自动进化链都有终点', () => { for (const [i, first] of Object.entries(P.pets)) { const seen = new Set([+i]); for (let c = first; c.to && !c.evolveFlag && c.evolveLevel && P.pets[c.to]; c = P.pets[c.to]) { assert.ok(!seen.has(c.to), i); seen.add(c.to); } } });
test('学习力：按官方产出累加，单项 255、总和 510 封顶', () => {
  const a = pet(SEED, 50); P.gainEv(a, PIPI); assert.deepEqual(a.ev, [0, 1, 0, 0, 0, 0]); a.ev = [0, 255, 0, 0, 0, 0]; P.gainEv(a, PIPI); assert.equal(a.ev[1], 255);
  a.ev = [0, 100, 255, 155, 0, 0]; P.gainEv(a, PIPI); assert.equal(a.ev[1], 100); a.ev = [0, 0, 0, 0, 0, 0]; const before = P.statsOf(a)[1]; for (let i = 0; i < 80; i++) P.gainEv(a, PIPI); assert.equal(P.statsOf(a)[1], before + 10);
});
test('打赢后属性包带上累计学习力，捕捉和逃跑不给', t => {
  const { s, p, call } = setup(t), me = p.bag[0]; Object.assign(me, pet(SEED, 50, { catchTime: me.catchTime, moves: [{ id: 10001, pp: 35 }] })); s.wild = [{ id: PIPI, level: 2 }]; call(2408, 0); let last; for (let i = 0; i < 20 && s.battle; i++) last = call(2405, 10001);
  const b = last.find(m => m.cmd === 2508).body, at = 12; assert.deepEqual([b.readUInt32BE(at + 4), b.readUInt32BE(at + 14 * 4)], [FLOWER, 1]); assert.equal(me.ev[1], 1);
  s.wild = [{ id: PIPI, level: 2 }]; call(2408, 0); call(2410); p.items[300006] = 1; s.wild = [{ id: PIPI, level: 2 }]; call(2408, 0); call(2409, 300006); assert.equal(me.ev[1], 1);
});
test('进化仓：等级不够报 13007，够了就进化并发属性更新包', t => {
  const { p, call } = setup(t), a = pet(XITA, 17, { catchTime: 5 }); p.bag.push(a); assert.equal(call(2314, 5, 1)[0].result, P.EVOLVE.LEVEL); a.level = 18; assert.equal(call(2314, 5, 2)[0].result, P.EVOLVE.CANNOT);
  const out = call(2314, 5, 1); assert.deepEqual(out.map(m => m.cmd).slice(0, 3), [2314, 2508, 2394]); assert.equal(a.id, 60); assert.equal(out[1].body.readUInt32BE(16), 60); assert.equal(call(2314, p.bag[0].catchTime, 1)[0].result, P.EVOLVE.CANNOT);
});
test('进化仓：分支进化要材料，成功才扣', t => {
  const { p, call } = setup(t), a = pet(YOUYOU, 20, { catchTime: 5 }); p.bag.push(a); p.items[400008] = 19; assert.equal(call(2314, 5, 2)[0].result, P.EVOLVE.UNMET); assert.deepEqual([a.id, p.items[400008]], [YOUYOU, 19]);
  p.items[400008] = 25; call(2314, 5, 2); assert.deepEqual([a.id, p.items[400008]], [93, 5]);
});

test('四种成长类型的经验曲线和玩家实测的逐级表一致', () => {
  const total = (id, level) => P.expOf(P.create(id, 1, 0), level), of = g => +Object.keys(P.pets).find(id => P.pets[id].growth === g);
  assert.deepEqual([2, 3, 4, 5].map(g => total(of(g), 100)), [1000000, 1059860, 1250000, 1640000]);
  // 1→2、2→3、59→60、99→100 各要多少
  const got = [2, 3, 4, 5].map(g => [1, 2, 59, 99].map(n => total(of(g), n + 1) - total(of(g), n))), table = [[8, 19, 10621, 29701], [9, 48, 11061, 32757], [10, 23, 13277, 37127], [4, 10, 15224, 58412]];
  assert.deepEqual(got.slice(0, 3), table.slice(0, 3)); got[3].forEach((v, i) => assert.ok(Math.abs(v - table[3][i]) <= 1, `${v}/${table[3][i]}`));
});
test('按“等级³”记的老存档保持等级和本级进度比例', () => {
  const a = pet(SEED, 16); delete a.curve; a.exp = 16 ** 3 + Math.floor((17 ** 3 - 16 ** 3) / 2); P.fit(a);
  const base = P.expOf(a, 16), span = P.expOf(a, 17) - base; assert.equal(a.level, 16); assert.ok(Math.abs(a.exp - base - span / 2) <= 2, `${a.exp - base}/${span}`);
  const done = a.exp; P.fit(a); assert.equal(a.exp, done);
});
test('进化换了成长类型时，多出来的经验原样带过去', () => {
  const [from, to] = [2984, 2985], c = P.pets[from]; assert.notEqual(c.growth, P.pets[to].growth); assert.equal(c.to, to);
  const a = pet(from, c.evolveLevel - 1); P.gainExp(a, P.expOf(a, c.evolveLevel) - a.exp + 5);
  if (!c.evolveFlag) assert.deepEqual([a.id, a.level, a.exp - P.expOf(a, a.level)], [to, c.evolveLevel, 5]);
});
