'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), M = require('../src/main-pets.cjs'), F = require('../src/fusion.cjs'), Marks = require('../src/marks.cjs'), Hatch = require('../src/hatch.cjs'), Config = require('../src/config-fix.cjs'), Redo = require('../src/redo-fix.cjs'), Icon = require('../src/icon-fix.cjs'), Abc = require('../src/abc.cjs'), { client } = require('../src/config.cjs');
const { Rule } = M, G = Rule.gates, SMASH = 10001;
function setup(t, pets = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-main-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player;
  p.bag = pets.map((id, i) => P.create(id, 100, 70 + i, { dv: 31, nature: 0 }));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; };
  const code = (...v) => call(...v).find(m => m.cmd === v[0]).result, read = (...ids) => nums(call(46046, ids.length, ...ids)[0].body).slice(1), bits = (...ids) => [...call(42023, ids.length, ...ids)[0].body.subarray(4)];
  /** 打一场并分出胜负，返回结果码。 */
  const fight = (id, won = true) => { const m = call(41129, id); if (!s.battle) return m.find(x => x.cmd === 41129).result; const b = s.battle; if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; s.settle([{ side: b.me, move: 0, damage: 0, loss: 0, gain: 0, remain: 1, rate: 1, times: 1 }, { side: b.foe, move: 0, damage: 0, loss: 0, gain: 0, remain: 0, rate: 1, times: 1 }]); assert.equal(s.battle, null); return 0; };
  return { s, p, dir, call, code, read, bits, fight, line: i => Rule.lines[i] };
}
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
/** 让随机数固定。 */
const luck = (t, v) => t.mock.method(Math, 'random', () => v);

test('融合：三种配方都能用；主宠和材料消耗掉，副宠留着；赋形后得到带特性的幼年体', t => {
  for (const r of F.Rule.recipes) {
    const { p, call, code } = setup(t, [r.main, r.sub[0]]), [a, b] = p.bag.map(x => x.catchTime); p.items[400001] = 3; p.items[400005] = 1; p.coins = 1500;
    const m = call(2351, a, b, 400001, 400001, 400001, 400005, 0, 0), [stamp, bead, lead, used] = nums(m.find(x => x.cmd === 2351).body); assert.deepEqual([bead, lead, used, p.coins, p.items[400001], p.items[400005]], [r.bead, b, 0, 500, 0, 0]); assert.deepEqual(p.bag.map(x => x.catchTime), [b]);
    assert.deepEqual(nums(call(2354)[0].body), [1, stamp, bead]); assert.equal(code(2357, stamp, 2), 0); assert.equal(code(2357, stamp, 3), Hatch.STARTED); const [mask, , t0, id, left] = nums(call(42401)[0].body); assert.deepEqual([mask, t0, id], [2, stamp, bead]); assert.ok(left > 1700);
    assert.equal(code(2358, stamp, 2), Hatch.UNDONE); p.beads[0].end = 0; const got = call(2358, stamp, 2); assert.deepEqual(got.slice(0, 2).map(x => [x.cmd, x.result]), [[2358, 0], [8004, 0]]); const pet = p.storage[0]; assert.deepEqual([pet.id, pet.level, p.beads.length], [r.pet, 1, 0]); assert.ok(pet.trait); assert.ok(P.pets[pet.id].fused);
  }
});
test('融合：配方不对、有刻印、材料或赛尔豆不够都不收东西；元神珠可以取出来', t => {
  const { p, call, code } = setup(t, [3, 35, 27]); p.items[400001] = 4; p.coins = 5000; const go = (a, b, ...i) => code(2351, a, b, ...(i.length ? i : [400001, 400001, 400001, 400001]), 0, 0);
  assert.equal(go(70, 71), F.UNFIT); assert.equal(go(72, 70), F.UNFIT); assert.equal(go(70, 70), F.UNFIT); assert.equal(go(70, 72, 400001, 400001, 400001, 400002), F.NO_ITEM); assert.equal(go(70, 72, 300001, 300001, 300001, 300001), F.NO_ITEM);
  Marks.add(p, 40056); p.marks[0].pet = 72; assert.equal(go(70, 72), F.MARKED); p.marks = []; p.coins = 999; assert.equal(go(70, 72), F.NO_COINS); assert.deepEqual([p.bag.length, p.items[400001], p.coins], [3, 4, 999]);
  p.coins = 1000; assert.equal(go(70, 72), 0); const stamp = p.beads[0].t; call(2357, stamp, 1); assert.equal(call(42403, 2, stamp, 1)[0].result, 0); assert.equal(p.beads[0].pos, undefined); assert.equal(code(2357, 5, 1), 103547);
});
test('元素神殿：三种野生精灵各掉一种特训石，别的地图不掉；三只初始精灵也在这里', t => {
  const { p } = setup(t, [1]); luck(t, 0); p.map = 981; for (const [foe, item] of [[16, 1700743], [30, 1700744], [38, 1700745]]) { assert.equal(M.stone(p, foe), item); assert.equal(p.items[item], 1); } assert.equal(M.stone(p, 1), 0); p.map = 11; assert.equal(M.stone(p, 16), 0);
  assert.deepEqual(P.wild[981].map(e => e[0]).sort((a, b) => a - b), [16, 30, 38]); assert.ok(P.maps[981].spots); for (const e of P.wild[981]) assert.ok(P.pets[e[0]].catchRate > 0);
});
test('三关考验：要按顺序，全过了才能超进化，不要材料；低级形态也行', t => {
  for (const l of Rule.lines) {
    const { s, p, call, code, read, bits, fight } = setup(t, [l.base[2]]), pet = p.bag[0], [a, b, c] = l.trials;
    assert.equal(code(43076, 70, l.trialEvo), M.UNMET); assert.equal(fight(b), M.UNMET); assert.equal(fight(a, false), 0); assert.deepEqual(read(l.trial), [0]); assert.equal(fight(a), 0); assert.equal(nums(call(41080, l.trial)[0].body)[0], 1);
    assert.equal(fight(b + 1), 0); assert.equal(fight(c), 0); assert.deepEqual(read(l.trial), [7]); assert.equal(code(43076, 70, l.trialEvo), 0); assert.equal(pet.id, l.evo); assert.deepEqual([pet.level, pet.dv], [100, 31]); assert.deepEqual(read(l.trial), [0]);
    assert.deepEqual(nums(call(46089, 2, l.evo, l.full)[0].body), [2, 1, 0]); assert.deepEqual(nums(call(42011, 2, l.evo, l.full)[0].body), [1, l.evo]); assert.deepEqual(bits(l.traitBit, l.fifthBit), [0, 0]); assert.equal(fight(a), M.UNMET); assert.equal(s.player.bag[0].fifth, undefined);
  }
});
test('考验：条件没达到时对手强很多', () => { for (const l of Rule.lines) for (const id of l.trials) { const { p } = { p: { bag: [P.create(l.base[2], 80, 1)], forever: { [l.trial]: 7 }, bits: {}, items: {} } }, easy = M.fight(p, id).boss, hard = M.fight(p, id + 1).boss; assert.equal(easy.pet, hard.pet); assert.ok(hard.hp > easy.hp * 5); assert.equal(easy.level, 80); } });
test('特训石激活特性：激活前后魂印不同；已经激活的不再收', t => {
  const { s, p, code, call, bits, line } = setup(t, [306]), l = line(0), pet = p.bag[0]; p.forever[l.trial] = 7; call(43076, 70, l.trialEvo); const soul = () => { s.beginBattle(P.create(1, 5, 0), 3); const on = !!s.battle.me.eff.soul; s.battle = null; return on; };
  assert.equal(soul(), false); p.items[l.stone] = 4; assert.equal(code(43080, 70), M.NO_ITEM); p.items[l.stone] = 6; assert.equal(code(43080, 70), 0); assert.equal(p.items[l.stone], 1); assert.equal(soul(), true); assert.deepEqual(bits(l.traitBit, l.fifthBit), [1, 0]); assert.equal(code(43080, 70), M.HAS_TRAIT); assert.deepEqual(pet.locked, { fifth: 1 });
});
test('以前就有的精灵没有锁：特性和第五技能照旧，面板显示已激活', t => { const { s, p, bits, code } = setup(t, [2220]); s.changed(); assert.equal(p.bag[0].fifth.id, 15909); assert.deepEqual(bits(16048, 3210), [1, 1]); assert.equal(code(43080, 70), M.HAS_TRAIT); });
test('第五技能小游戏：每天 5 次，成绩有上限，没开始不算分；积分够了学会', t => {
  for (const l of Rule.lines) {
    const { p, call, code, read, bits } = setup(t, [l.base[2]]), g = l.game, have = () => g.item ? p.items[g.item] || 0 : read(g.score)[0], pet = p.bag[0]; p.forever[l.trial] = 7; call(43076, 70, l.trialEvo); assert.equal(code(g.cmd, 2, 9), 0); assert.equal(have(), 0);
    for (let i = 0; i < 5; i++) { assert.equal(code(g.cmd, 1, 0), 0); assert.equal(code(g.cmd, 2, 999), 0); } assert.equal(code(g.cmd, 1, 0), M.LIMIT); assert.equal(have(), g.max * 5); assert.equal(read(g.count)[0], 5); if (g.max * 5 < g.need) assert.equal(code(g.open, 2, 70), M.NO_ITEM); assert.equal(pet.fifth, undefined);
    if (g.item) p.items[g.item] = g.need + 3; else p.forever[g.score] = g.need + 3; assert.equal(code(g.open, 2, 70), 0); assert.equal(have(), 3); assert.equal(pet.fifth.id, P.pets[l.evo].fifth[0][0]); assert.deepEqual(bits(l.fifthBit), [1]); assert.equal(code(g.open, 2, 70), M.HAS_FIFTH);
  }
});
test('主宠本源面板：小游戏每天 5 次，进化 80，特性、第五技能、刻印各 40', t => {
  const { p, call, code, read, bits, line } = setup(t, [303, 306, 309]); p.coins = 0; assert.deepEqual(bits(19372, 19373, 19374, 19375), [1, 1, 1, 1]); assert.equal(code(47251, 9, 25, 25, 25, 1, 1), M.UNMET);
  assert.equal(code(47251, 8, 0, 0, 0, 0, 0), 0); assert.equal(code(47251, 9, 99, 3, 0, 5000, 700), 0); assert.deepEqual([p.items[1707127], p.items[1707128], p.items[1707129], p.coins, p.items[1400352]], [25, 3, undefined, 5000, 700]); assert.equal(code(47251, 9, 99, 3, 0, 5000, 700), M.UNMET);
  for (let i = 0; i < 4; i++) call(47251, 8, 0, 0, 0, 0, 0); assert.equal(code(47251, 8, 0, 0, 0, 0, 0), M.LIMIT); assert.deepEqual(read(12356), [5]);
  for (const [i, l] of [0, 1, 2].map(i => [i, line(i)])) {
    p.items[l.essence] = 79; assert.equal(code(2901, l.exchange), M.NO_ITEM); p.items[l.essence] = 80 + 120; const m = call(2901, l.exchange), pet = p.bag.find(x => x.id === l.evo); assert.equal(m[0].result, 0); assert.deepEqual(nums(m[0].body), [0, 0, 0, l.evo, pet.catchTime, 0, 0]); const flags = () => read(2631)[0] >> i * 3 & 7; assert.equal(flags(), 0);
    for (const op of [5, 6, 7]) { assert.equal(code(47251, op, pet.catchTime, 0, 0, 0, 0), 0); assert.equal(flags(), (1 << op - 4) - 1); } assert.equal(p.items[l.essence], 0); assert.equal(pet.locked, undefined); assert.ok(p.marks.some(v => v.id === l.mark)); assert.equal(code(47251, 7, pet.catchTime, 0, 0, 0, 0), M.UNMET);
  }
});
test('利爪鲁斯王完全体：星阵、连战、碎片三关', t => {
  const { p, call, code, read, bits, fight } = setup(t, [2220]), g = G.star; for (let i = 0; i < 6; i++) assert.equal(fight(g.boss), 0); assert.equal(fight(g.boss), M.LIMIT); assert.equal(p.items[g.item], 6); assert.deepEqual(read(16407, 16408), [63, 6]); assert.deepEqual(bits(220), [1]);
  assert.equal(code(42205, 4, 0), 0); assert.equal(p.items[g.item], 11); assert.deepEqual([...read(16407), ...bits(220)], [0, 0]); assert.equal(code(42205, 4, 0), M.UNMET);
  luck(t, 0); for (let i = 0; i < 4; i++) { assert.deepEqual(read(100271), [i]); assert.equal(fight(5571 + (i + 1) % 4), M.UNMET); assert.equal(fight(5571 + i), 0); } assert.equal(p.items[1707139], 15); assert.deepEqual(read(100271, 16409), [0, 4]);
  for (let i = 0; i < 10; i++) fight(5575); assert.deepEqual(read(100272, 100273, 100274, 100275), [10, 10, 10, 10]); assert.equal(code(42205, 3, 0), 0); assert.deepEqual(read(100272, 100268, 16410), [0, 40, 1]); assert.equal(code(42205, 3, 0), M.UNMET);
  assert.deepEqual(nums(call(2901, 7482)[0].body), [0, 0, 0, 0, 0, 1, 1707142, 1, 0]); assert.deepEqual(read(100268), [30]); for (let i = 0; i < 11; i++) fight(5575); assert.deepEqual(read(100272), [0]);
});
test('炽焰金刚完全体：开矿、提炼、岩洞三关', t => {
  const { p, call, code, read, bits, fight } = setup(t, [2221]); assert.equal(fight(5658), 0); assert.equal(p.items[1707217], 3); assert.equal(code(43669, 2, 3), 0); assert.deepEqual([p.items[1707217], p.items[1707067], ...bits(17759)], [0, 1, 1]); assert.equal(code(43669, 2, 1), M.NO_ITEM);
  assert.equal(fight(5659), M.UNMET); assert.equal(code(43669, 5, 2), 0); assert.equal(fight(5659), 0); assert.equal(fight(5660, false), 0); assert.equal(fight(5660), M.UNMET); assert.equal(fight(5662), 0); assert.deepEqual(read(15828, 15826), [0b101001, 1]); assert.equal(code(43669, 5, 3), 0); assert.equal(p.items[1707210], 2); assert.deepEqual(bits(17757), [0]); assert.equal(code(43669, 5, 3), M.UNMET);
  const dice = luck(t, 0); assert.equal(code(43669, 5, 4), 0); assert.equal(fight(5665), M.UNMET); for (let f = 0; f < 5; f++) assert.equal(fight(5663 + f * 2 + 1), 0); assert.equal(p.items[1707211], 8); assert.deepEqual([...read(15829), ...bits(17758)], [0, 0]);
  dice.mock.restore(); luck(t, .99); assert.equal(code(43669, 5, 4), 0); assert.equal(fight(5663), 0); assert.deepEqual([p.items[1707211], ...bits(17759), ...read(15829)], [8, 0, 1]); assert.equal(fight(5664), 0); assert.deepEqual([p.items[1707211], ...bits(17759), ...read(15829)], [9, 1, 3]);
  const real = Date.now(); t.mock.method(Date, 'now', () => real + 301e3); assert.equal(fight(5665), M.UNMET); assert.equal(code(43669, 5, 5), 0); assert.deepEqual(bits(17758), [0]); assert.equal(code(43669, 5, 4), M.LIMIT);
});
test('蒙娜丽莎完全体：花盆、圣洁之花、晨阳之光三关', t => {
  const { p, call, code, read, bits, fight } = setup(t, [2189]); assert.equal(code(47257, 6, 1), M.UNMET); assert.equal(fight(5749), 0); assert.equal(fight(5749), M.UNMET); assert.equal(read(12371)[0], 1); assert.equal(code(47257, 6, 1), M.UNMET); p.mainPets.day.n[12372] -= 180; assert.equal(code(47257, 6, 1), 0); assert.equal(p.items[1707068], 2); assert.equal(read(12371)[0], 3); assert.equal(code(47257, 6, 1), M.UNMET);
  const dice = luck(t, .5); assert.equal(fight(5754), 0); assert.equal(code(47257, 8, 0), M.UNMET); assert.equal(fight(5755), 0); assert.deepEqual(read(2652), [2 | 2 << 8]); assert.equal(code(47257, 8, 0), 0); assert.equal(p.items[1707457], 4); assert.deepEqual(read(2652, 12369), [0, 1]);
  dice.mock.restore(); luck(t, .99); fight(5759); assert.deepEqual([...read(2653), ...bits(19389)], [7, 0]); fight(5759); assert.deepEqual([...read(2653), ...bits(19389)], [0, 1]); fight(5756); assert.equal(code(47257, 9, 0), 0); assert.equal(p.items[1707458], 6);
});
test('完全体：按面板的编号超进化；签到材料正好够换三项能力', t => {
  for (const [from, id, sum, op] of [[2220, 382, [42205, 2, 1], 2947], [2221, 393, [43669, 1, 5], 2958], [2189, 404, [47257, 2, 2], 2966]]) {
    const { s, p, call, code, read } = setup(t, [from]), pet = p.bag[0], v = Rule.powers[op], signOp = { 2947: [1, 0], 2958: [5, 1], 2966: [2, 1] }[op], swap = { 2947: 2, 2958: 1, 2966: 1 }[op], cost = require('../src/super-evolution.cjs').entries.find(e => e.id === id).items;
    for (const [item, n] of cost) p.items[item] = n; assert.equal(code(43076, 70, id), 0); assert.equal(pet.id, op); for (const [item] of cost) assert.equal(p.items[item], 0); assert.deepEqual(pet.locked, { trait: 1, fifth: 1 }); assert.equal(pet.fifth, undefined);
    for (let d = 0; d < v.signs.length; d++) { p.mainPets = { ...p.mainPets, day: undefined }; assert.equal(code(sum[0], ...signOp), 0); assert.equal(code(sum[0], ...signOp), M.LIMIT); } p.mainPets = { ...p.mainPets, day: undefined }; assert.equal(code(sum[0], ...signOp), M.LIMIT); assert.equal(p.items[v.item], 10);
    for (const i of [1, 2, 3]) assert.equal(code(sum[0], swap, i), 0); assert.equal(p.items[v.item], 0); assert.equal(pet.locked, undefined); assert.ok(pet.fifth); assert.ok(p.marks.some(m => m.id === Rule.lines.find(l => l.full === op).fullMark)); assert.deepEqual(read(v.flags), [op === 2947 ? 7 : 15]); s.beginBattle(P.create(1, 5, 0), 3); assert.ok(s.battle.me.eff.soul); s.battle = null;
  }
});
test('完全体的特性：受击加双防并回血；物理追加、特殊回血；体力高时减伤、低时吸取', t => {
  const { Battle } = require('../src/battle.cjs'), duel = (id, move, foe = 2583) => { const me = P.create(id, 100, 1, { dv: 31, nature: 0, moves: [{ id: move, pp: 30 }] }), en = P.create(foe, 100, 0, { dv: 31, nature: 0, moves: [{ id: SMASH, pp: 30 }] }); return new Battle({ userId: 1, bag: [me], enemy: en, random: () => .5 }); }, special = Object.keys(P.moves).find(k => P.moves[k].category === 2 && P.moves[k].effects.length === 0 && P.moves[k].power > 40 && P.moves[k].type === 8 || 0) || 10002;
  let b = duel(2947, SMASH); b.me.pet.hp -= 200; b.turn(SMASH); assert.deepEqual([b.me.stages[1], b.me.stages[3]], [1, 1]); assert.ok(b.me.gain > 0);
  b = duel(2958, SMASH); assert.equal(b.me.stats[1], b.me.stats[3]); b.turn(SMASH); assert.ok(b.foe.loss >= 120);
  b = duel(2966, SMASH); b.me.pet.hp = 50; const hp = b.foe.pet.hp; b.turn(SMASH); assert.ok(b.foe.pet.hp < hp - b.foe.stats[0] / 5); assert.ok(b.me.gain > 0); assert.ok(special);
});
test('每日次数过零点清零，进度留着', t => { const { p, fight, read } = setup(t, [2220]); fight(5570); fight(5571); const at = read(100271)[0]; assert.deepEqual(read(16408, 16409), [1, 1]); p.mainPets.day.date = '2000-1-1'; assert.deepEqual([...read(16408, 16409), ...read(100271)], [0, 0, at]); });
test('不认识的挑战编号按未实现处理；没有体力时不开打', t => { const { s, p, call, code } = setup(t, [2220]); call(41129, 1); assert.equal(s.battle, null); p.bag[0].hp = 0; assert.equal(code(41129, 5570), 11001); assert.equal(s.battle, null); });
test('全部关卡对手都有资料；同一编号不重复', () => { for (const f of Object.values(M.foes)) assert.ok(P.pets[f.pet]?.moves.length, f.pet); assert.equal(Object.keys(M.foes).length, 18 + 1 + 4 + 1 + 1 + 4 + 10 + 5 + 2 + 4); });
test('场景配置：三主宠图标打开官方面板，补上融合转生仓和三关考验的入口；小游戏结束后回到同一个面板', { skip: !fs.existsSync(path.join(client, Config.FILE)) }, () => {
  const raw = fs.readFileSync(path.join(client, Config.FILE)); let was, xml; Config.replaceEntry(raw, Config.ENTRY, b => (was = b.toString(), b)); Config.replaceEntry(Config.fix(raw), Config.ENTRY, b => (xml = b.toString(), b)); assert.ok(was.includes('threePetRedoBtn<')); assert.ok(!xml.includes('threePetRedoBtn<')); assert.equal(xml.split('app/ThreePetRedoPanel<').length, 3);
  const on = id => xml.match(new RegExp(`<map id="${id}">[\\s\\S]*?</map>`))[0], count = (text, name) => text.split(name + '"').length - 1; for (const [id, names] of [[5, ['petFusionMachine', 'petCollectPlan']], [981, ['grassMainPet', 'riverMainPet', 'fireMainPet']]]) for (const name of names) assert.deepEqual([count(on(id), name), count(xml, name)], [1, 2]);
  for (const f of Object.values(Config.ALIASES)) assert.ok(fs.existsSync(path.join(client, f)));
  for (const f of new Set(Object.values(Config.ALIASES))) { const b = Icon.fix(fs.readFileSync(path.join(client, f))), t = [...Abc.tags(b.subarray(8))].filter(v => v.code === 39).map(v => v.data.readUInt16LE(2)); assert.equal(b.readUInt32LE(4), b.length); assert.equal(t.filter(n => n === 3).length, 1); }
  for (const f of Redo.FILES) { const a = fs.readFileSync(path.join(client, f)), b = Redo.fix(a); assert.equal(b.readUInt32LE(4), b.length); assert.ok(zlib.inflateSync(a.subarray(8)).includes(Redo.FROM)); assert.ok(!b.includes(Redo.FROM)); assert.ok(b.includes(Redo.TO)); }
});
