'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Dark = require('../src/dark.cjs'), Hatch = require('../src/hatch.cjs'), Gate = require('../src/gate-fix.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-dark-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(2739, 100, 1)]; p.map = 110;
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, reply = (...v) => call(...v).find(m => m.cmd === v[0]);
  const finish = won => { const b = s.battle; b.over = won ? 'win' : 'lose'; if (won) b.foe.pet.hp = 0; s.endBattle(won ? p.id : 0, 0, won); };
  return { s, p, call, reply, finish };
}
test('二十五种官方精元各对一个对手，孵出的是它那条线的最初形态', () => {
  assert.equal(Dark.all.length, 25); assert.equal(new Set(Dark.all.map(d => d.essence)).size, 25);
  for (const d of Dark.all) { const e = Hatch.essences[d.essence]; assert.ok(e && !P.pets[e.pet].from, d.name); let id = d.pet; while (P.pets[id].from) id = P.pets[id].from; assert.equal(id, e.pet, d.name); for (const m of d.moves) assert.ok(P.moves[m], d.name); }
});
test('选门回对手，开打扣次数，首胜得精元，再赢不给', t => {
  const { s, p, reply, finish } = setup(t); assert.equal(reply(2425).result, Dark.UNMET); assert.equal(reply(2424, 7).result, Dark.UNMET); assert.deepEqual(nums(reply(2424, 6).body), [174]);
  assert.equal(reply(2425).result, 0); assert.equal(s.battle.foe.pet.id, 174); assert.equal(s.battle.foe.stats[0], 5000); finish(true); assert.equal(p.items[400111], 1); assert.deepEqual(nums(reply(2707, 10426).body), [1, 10426]);
  reply(2425); finish(true); assert.equal(p.items[400111], 1); reply(2425); finish(false); assert.deepEqual(nums(reply(2707, 10426).body), [3, 10426]);
  reply(2426); assert.equal(reply(2425).result, Dark.UNMET);
});
test('每天二十次；不在武斗场不能开门', t => {
  const { p, reply, finish } = setup(t); reply(2424, 0); for (let i = 0; i < Dark.Rule.limit; i++) { assert.equal(reply(2425).result, 0); finish(false); p.bag.forEach(P.heal); } assert.equal(reply(2425).result, Dark.LIMIT); p.map = 1; assert.equal(reply(2424, 0).result, Dark.UNMET);
});
test('广场上的卡特斯走场景挑战', t => {
  const { s, p, call, finish } = setup(t); call(2411, 0, 1); assert.equal(s.battle.foe.pet.id, 169); finish(true); assert.equal(p.items[400109], 1);
});
test('地图表里只放开武斗场的重定向', () => {
  const xml = '<map id="102" replaceMapId="1147"/><map id="110" name="暗黑武斗场" sound="x" replaceMapId="1147">'; assert.equal(Gate.mapXml(xml), '<map id="102" replaceMapId="1147"/><map id="110" name="暗黑武斗场" sound="x">'); assert.throws(() => Gate.mapXml('<map id="102"/>'), /110/);
});
test('武斗场的两个场景不再弹“已消失在时空中”，别的场景不动', { skip: !fs.existsSync(path.join(require('../src/config.cjs').client, 'dll')) }, () => {
  const Abc = require('../src/abc.cjs'), raw = fs.readFileSync(path.join(require('../src/config.cjs').client, 'dll/RobotAppDLL.swf')), calls = buf => {
    const out = {}; for (const t of Abc.tags(Abc.open(buf).body)) { if (t.code !== 82) continue; let q = 4; while (t.data[q++]); const data = t.data.subarray(q), abc = Abc.parse(data), at = abc.strings.findIndex(v => v?.startsWith('精灵太空站已消失')); if (at < 0) continue; for (const c of abc.classes) { const m = abc.bodies.get(c.methods.init); if (/^MapProcess_/.test(c.name) && m && data.subarray(m.start, m.end).includes(Buffer.from([0x2c, ...Abc.u30(at)]))) out[c.name] = 1; } } return Object.keys(out);
  };
  const before = calls(raw), after = calls(Gate.scenes(raw)); assert.ok(before.includes('MapProcess_110') && before.includes('MapProcess_10030')); assert.deepEqual(before.filter(n => !after.includes(n)).sort(), ['MapProcess_10030', 'MapProcess_110']);
});
