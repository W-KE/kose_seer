'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), Dark = require('../src/dark.cjs'), Hatch = require('../src/hatch.cjs'), Gate = require('../src/gate-fix.cjs'), { Battle } = require('../src/battle.cjs'), { S } = require('../src/effects.cjs'), Bosses = require('../src/bosses.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-dark-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(2739, 100, 1)]; p.map = 110;
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, reply = (...v) => call(...v).find(m => m.cmd === v[0]);
  const finish = won => { const b = s.battle; b.over = won ? 'win' : 'lose'; if (won) b.foe.pet.hp = 0; s.endBattle(won ? p.id : 0, 0, won); };
  return { s, p, call, reply, finish };
}
test('二十九种官方精元各对一个对手，孵出的是它那条线的最初形态', () => {
  assert.equal(Dark.all.length, 29); assert.equal(new Set(Dark.all.map(d => d.essence)).size, 29);
  for (const d of Dark.all) { const e = Hatch.essences[d.essence]; assert.ok(e && !P.pets[e.pet].from, d.name); let id = d.pet; while (P.pets[id].from) id = P.pets[id].from; assert.equal(id, e.pet, d.name); for (const m of d.moves) assert.ok(P.moves[m], d.name); }
});
test('选门回对手，开打扣次数，首胜得精元，再赢不给', t => {
  const { s, p, reply, finish } = setup(t); assert.equal(reply(2425).result, Dark.UNMET); assert.equal(reply(2424, 7).result, Dark.UNMET); assert.deepEqual(nums(reply(2424, 6).body), [174]);
  assert.equal(reply(2425).result, 0); assert.equal(s.battle.foe.pet.id, 174); assert.equal(s.battle.foe.stats[0], 500); finish(true); assert.equal(p.items[400111], 1); assert.deepEqual(nums(reply(2707, 10426).body), [1, 10426]);
  reply(2425); finish(true); assert.equal(p.items[400111], 1); reply(2425); finish(false); assert.deepEqual(nums(reply(2707, 10426).body), [3, 10426]);
  reply(2426); assert.equal(reply(2425).result, Dark.UNMET);
});
test('每天二十次；不在武斗场不能开门', t => {
  const { p, reply, finish } = setup(t); reply(2424, 0); for (let i = 0; i < Dark.Rule.limit; i++) { assert.equal(reply(2425).result, 0); finish(false); p.bag.forEach(P.heal); } assert.equal(reply(2425).result, Dark.LIMIT); p.map = 1; assert.equal(reply(2424, 0).result, Dark.UNMET);
});
test('广场上的卡特斯走场景挑战', t => {
  const { s, p, call, finish } = setup(t); call(2411, 0, 1); assert.equal(s.battle.foe.pet.id, 169); finish(true); assert.equal(p.items[400109], 1);
});
test('地图表里只放开武斗场和训练师之门（503）的重定向', () => {
  const xml = '<map id="102" replaceMapId="1147"/><map id="110" name="暗黑武斗场" sound="x" replaceMapId="1147"><map id="503" name="作战实验室" replaceMapId="1147"/>'; assert.equal(Gate.mapXml(xml), '<map id="102" replaceMapId="1147"/><map id="110" name="暗黑武斗场" sound="x"><map id="503" name="作战实验室"/>'); assert.throws(() => Gate.mapXml('<map id="102"/>'), /110/);
});
test('武斗场的两个场景不再弹“已消失在时空中”，别的场景不动', { skip: !fs.existsSync(path.join(require('../src/config.cjs').client, 'dll')) }, () => {
  const Abc = require('../src/abc.cjs'), raw = fs.readFileSync(path.join(require('../src/config.cjs').client, 'dll/RobotAppDLL.swf')), calls = buf => {
    const out = {}; for (const t of Abc.tags(Abc.open(buf).body)) { if (t.code !== 82) continue; let q = 4; while (t.data[q++]); const data = t.data.subarray(q), abc = Abc.parse(data), at = abc.strings.findIndex(v => v?.startsWith('精灵太空站已消失')); if (at < 0) continue; for (const c of abc.classes) { const m = abc.bodies.get(c.methods.init); if (/^MapProcess_/.test(c.name) && m && data.subarray(m.start, m.end).includes(Buffer.from([0x2c, ...Abc.u30(at)]))) out[c.name] = 1; } } return Object.keys(out);
  };
  const before = calls(raw), after = calls(Gate.scenes(raw)); assert.ok(before.includes('MapProcess_110') && before.includes('MapProcess_10030') && before.includes('MapProcess_503')); assert.deepEqual(before.filter(n => !after.includes(n)).sort(), ['MapProcess_10030', 'MapProcess_110', 'MapProcess_503']);
});
/** 不带任何附加效果的必中技能打一下。 */
function arena(name, random = () => .5) {
  const d = Dark.all.find(x => x.name === name), hit = Object.keys(P.moves).find(i => { const m = P.moves[i]; return m.category === 1 && m.power === 40 && m.mustHit === false && !m.effects.length && m.type === 8; });
  const me = P.create(2739, 100, 1); me.moves = [{ id: +hit, pp: 35 }]; const boss = { ...d, rules: d.rules }, b = new Battle({ userId: 1, bag: [me], enemy: Bosses.create(boss), boss, random });
  b.foe.pet.moves = []; return { b, hit: +hit, d };
}
test('对手的等级、体力照攻略，查不到的在 own 里标明', () => {
  const of = n => Dark.all.find(d => d.name === n); assert.deepEqual([of('魔牙鲨').level, of('魔牙鲨').hp], [50, 300]); assert.deepEqual([of('萨诺拉斯').level, of('萨诺拉斯').hp], [100, 2000]); assert.ok(of('狂狮迪卡').own.includes('hp')); assert.ok(of('布林克克').own.includes('level'));
  for (const d of Dark.all) { assert.ok(d.source.startsWith('news.4399.com/'), d.name); assert.equal(d.moves.length, 4, d.name); }
});
test('开场强化、强制先手、两条命、每回合回复', () => {
  assert.equal(arena('艾尔伊洛').b.foe.stages[0], 2); assert.equal(arena('帕多尼').b.foe.stages[2], 2); assert.equal(arena('萨多拉尼').b.foe.rules.priority, 6); assert.equal(arena('阿克诺亚').b.foe.lives, 1);
  const { b, hit } = arena('魔花使者'); b.foe.pet.hp = 1000; b.turn(hit); assert.ok(b.foe.pet.hp > 1000 + 300 - 250);
});
test('布林克克体力低于 200 回满，不吃烧伤、冻伤、中毒和寄生', () => {
  const { b, hit } = arena('布林克克'); b.foe.pet.hp = 250; for (let i = 0; i < 6 && b.foe.pet.hp !== 2000; i++) b.turn(hit); assert.equal(b.foe.pet.hp, 2000);
  for (const i of [S.BURN, S.FROSTBITE, S.POISON, S.LEECHED]) assert.equal(b.inflict(b.foe, i), false);
});
test('莫尔加斯连着挨打只受十分之一，隔一回合恢复', () => {
  const { b, hit } = arena('莫尔加斯'), lost = move => { const before = b.foe.pet.hp; b.turn(move); return before - b.foe.pet.hp; };
  const first = lost(hit), second = lost(hit); assert.ok(second <= Math.ceil(first / 9) && second > 0, `${first} ${second}`); b.turn(0); assert.equal(lost(hit), first);
});
test('帕多尼反弹四分之一，贝鲁基德打中就烧伤', () => {
  const { b, hit } = arena('帕多尼'), hp = b.me.pet.hp; b.turn(hit); assert.equal(hp - b.me.pet.hp, Math.floor((b.foe.stats[0] - b.foe.pet.hp) / 4));
  const bel = arena('贝鲁基德'), poke = Object.keys(P.moves).find(i => P.moves[i].category === 1 && P.moves[i].power === 40 && !P.moves[i].effects.length); bel.b.foe.pet.moves = [{ id: +poke, pp: 35 }]; bel.b.turn(bel.hit); assert.ok(bel.b.me.status[S.BURN] > 0);
});
test('第十一扇门三只：反伤、回血、强制先手', () => {
  const a = n => arena(n).b.foe; assert.equal(a('查迪斯').rules.reflect, 1); assert.equal(a('奈尼迪亚').rules.regen, 500); assert.equal(a('萨洛奇斯').rules.priority, 6);
  assert.deepEqual(['萨洛奇斯', '查迪斯', '奈尼迪亚'].map(n => Dark.all.find(d => d.name === n).hp), [2000, 2000, 3000]);
});
/** 迷宫里打一场。 */
function climb(t) {
  const x = setup(t), win = () => { assert.equal(x.reply(41139).result, 0); x.finish(true); }, cross = door => nums(x.reply(41135, door).body)[0];
  const open = () => { for (const d of Dark.Rule.doors) x.p.dark = { ...x.p.dark, won: { ...x.p.dark?.won, [d.essence]: 1 } }; };
  return { ...x, win, cross, open };
}
test('前十一扇门都打过才进得了迷宫，客户端看到的是十一个位', t => {
  const { reply, open, p } = climb(t); assert.equal(reply(41133).result, Dark.UNMET); open(); delete p.dark.won[400431]; assert.equal(reply(41133).result, Dark.UNMET); assert.deepEqual(nums(reply(41080, 678).body), [(1 << 10) - 1]);
  open(); assert.deepEqual(nums(reply(41080, 678).body), [2047]); assert.equal(reply(41133).result, 0);
});
test('照路线走九层得诺伊尔的精元，走错回第一层', t => {
  const { s, p, reply, win, cross, open } = climb(t); open(); reply(41133); assert.equal(reply(41135, 2).result, Dark.UNMET, '没打赢不能过门');
  win(); assert.equal(cross(2), 2); win(); assert.equal(cross(1), 1);
  for (let floor = 1; floor <= 9; floor++) { reply(41139); assert.equal(s.battle.foe.pet.nature, Dark.Rule.maze.natures[floor - 1]); assert.equal(s.battle.foe.rules.priority, floor === 9 ? 1 : undefined); s.battle.foe.pet.hp = 0; s.battle.over = 'win'; s.endBattle(p.id, 0, true); if (floor < 9) assert.equal(cross(Dark.Rule.maze.route[floor - 1]), floor + 1); }
  assert.equal(p.items[1500167], 1); assert.deepEqual(nums(reply(41080, 679).body), [511]); assert.equal(reply(41139).result, Dark.UNMET);
  reply(41134); reply(41133); win(); assert.equal(p.items[1500167], 1, '第一层赢了不给'); for (let floor = 1; floor <= 9; floor++) { if (floor > 1) win(); if (floor < 9) cross(Dark.Rule.maze.route[floor - 1]); } assert.equal(p.items[1500167], 1, '再走通一次也不给');
});
test('输了可以免费复活三次', t => {
  const { p, reply, finish, open } = climb(t); open(); reply(41133); assert.equal(reply(41137).result, Dark.UNMET);
  for (let i = 0; i < 3; i++) { reply(41139); p.bag.forEach(x => { x.hp = 0; }); finish(false); assert.equal(reply(41139).result, Dark.UNMET); assert.equal(reply(41137).result, 0); assert.ok(p.bag[0].hp > 0); }
  assert.deepEqual(nums(reply(2707, 10427).body), [3, 10427]); reply(41139); finish(false); assert.equal(reply(41137).result, Dark.LIMIT);
});
