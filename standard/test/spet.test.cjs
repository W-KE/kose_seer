'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/spet.cjs'), Marks = require('../src/marks.cjs'), { Battle } = require('../src/battle.cjs'), { effects } = require('../src/spet-foes.cjs');
const ID = 101, D = S.designs[ID], EASY = 1, NORMAL = 2, HARD = 3, nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t, pets = [3, 6, 9, 393, 2189, 2220]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-spet-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = pets.map((id, i) => P.create(id, 100, 70 + i, { dv: 31, nature: 0 }));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, reply = (cmd, ...v) => call(cmd, ...v).find(m => m.cmd === cmd), code = (...v) => reply(...v).result;
  const read = () => nums(call(46046, 4, D.progress, D.times, D.fails, D.gain)[0].body).slice(1), notice = () => nums(reply(41206, 1, 1309).body)[1], ok = lv => nums(reply(41284, ID, lv).body);
  /** 打一场；used 是上过场的（下标）。 */
  const fight = (lv, won = true, used = [0]) => { const m = reply(41282, ID, lv); if (!s.battle) return m.result; const b = s.battle; for (const i of used) b.me.used.add(p.bag[i]); if (won) { b.foe.pet.hp = 0; b.over = 'win'; } else b.over = 'lose'; sent.length = 0; s.endBattle(won ? p.id : 0, 0, won); for (const x of p.bag) P.heal(x); return 0; };
  const clear = lv => { for (let i = 0; i < 5; i++) assert.equal(fight(lv, true, []), 0); };
  return { s, p, sent, call, reply, code, read, notice, ok, fight, clear };
}
test('配置：268 只都有三档关卡，对手都存在，每一档难度都有数值，规则种类都认识', () => {
  assert.equal(Object.keys(S.designs).length, 268); const seen = new Set();
  for (const d of Object.values(S.designs)) { assert.equal(S.factors[d.item].pet, d.pet); assert.equal(d.levels.length, 3); for (const k of ['progress', 'times', 'fails', 'gain']) { assert.ok(d[k] && !seen.has(d[k])); seen.add(d[k]); } for (const [i, l] of d.levels.entries()) { assert.ok(l.foes.length >= 4 && l.out > 0); for (const n of l.rules) assert.ok(d.rules[n][0] >= 1 && d.rules[n][0] <= 8); for (const [pet, type, tier] of l.foes) assert.ok(P.pets[pet] && [1, 2].includes(type) && S.Rule.foes[i][tier]); } }
});
test('简单档：五场依次打，进度、次数读得到，通关得因子并清掉进度', t => {
  const { p, read, fight, ok } = setup(t); assert.deepEqual(read(), [0, 0, 0, 0]); assert.deepEqual(ok(EASY), [0, 0]);
  assert.equal(fight(EASY), 0); assert.deepEqual(read(), [EASY << 8 | 1 << 16, 1, 0, 0]); assert.equal(fight(NORMAL), S.UNMET); for (let i = 0; i < 3; i++) fight(EASY); assert.equal(p.items[D.item] || 0, 0); fight(EASY); assert.equal(p.items[D.item], D.levels[0].out); assert.deepEqual(read(), [0, 1, 0, 0]);
});
test('每天三次；放弃也算一次；第二天恢复', t => {
  const { p, code, read, fight, reply } = setup(t); for (let i = 0; i < 3; i++) { fight(EASY); assert.equal(code(41282, ID, 0), 0); } assert.deepEqual(read(), [0, 3, 0, 0]); assert.equal(reply(41284, ID, EASY).result, S.LIMIT); assert.equal(fight(EASY), S.LIMIT); p.spet.day.date = 'x'; assert.deepEqual(read(), [0, 0, 0, 0]); assert.equal(fight(EASY), 0);
});
test('困难档：上过场的不能再进背包，回重复的是哪几只；六回合没打赢算输', t => {
  const { s, p, call, ok, fight, notice, read } = setup(t); fight(NORMAL, true, [0, 2]); const rule = D.levels[1].rules.find(n => D.rules[n][0] === 1); assert.deepEqual(ok(NORMAL), [rule, 2, p.bag[0].id, p.bag[2].id]); assert.equal(fight(NORMAL), S.UNMET); p.bag = [10, 13, 16].map((id, i) => P.create(id, 100, 90 + i)); assert.deepEqual(ok(NORMAL), [0, 0]);
   call(41282, ID, NORMAL); const b = s.battle; assert.equal(b.boss.limit, 6); b.random = () => .5; b.foe.stats[0] = b.foe.pet.hp = 1e6; for (const x of b.me.pets) x.hp = 1e6; let n = 0; while (!b.over && n++ < 20) b.turn(0); assert.deepEqual([b.over, b.round, b.late], ['lose', 6, true]);
  s.endBattle(0, 0, false); assert.equal(read()[2], 1); assert.equal(notice(), ID | D.levels[1].rules.find(n => D.rules[n][0] === 2) << 8); assert.equal(notice(), 0);
});
test('地狱档：等级不到、带了禁用的精灵都不行；输超过三场作废', t => {
  const { p, ok, fight, notice, read } = setup(t), at = k => D.levels[2].rules.find(n => D.rules[n][0] === k); p.bag[3].level = 99; assert.deepEqual(ok(HARD), [at(4), 0]); p.bag[3].level = 100; const old = p.bag[1]; p.bag[1] = P.create(D.rules[at(3)][1], 100, 99); assert.deepEqual(ok(HARD), [at(3), 0]); p.bag[1] = old; assert.deepEqual(ok(HARD), [0, 0]);
  for (let i = 0; i < 3; i++) fight(HARD, false); assert.deepEqual([read()[0], read()[2], notice()], [HARD << 8, 3, 0]); fight(HARD, false); assert.deepEqual([read()[0], read()[2], notice()], [0, 0, ID | at(5) << 8]);
});
test('单精灵对战只派首发，别的精灵换不上来', t => { const { s, p, fight, call } = setup(t), i = D.levels[0].foes.findIndex(f => f[1] === 1); for (let k = 0; k < i; k++) fight(EASY, true, []); call(41282, ID, EASY); assert.deepEqual(s.battle.me.pets, [p.bag[0]]); assert.equal(s.battle.switchTo(p.bag[1].catchTime), null); });
test('打到一半断线，下次进来算输一场', t => { const { s, call, read, fight } = setup(t); call(41282, ID, EASY); s.battle = null; assert.equal(fight(EASY), 0); assert.deepEqual(read().slice(0, 3), [EASY << 8 | 1 << 16, 1, 1]); });
test('一天连胜三次解锁扫荡，中途作废要重来；扫荡花道具和次数', t => {
  const { p, read, clear, code } = setup(t), item = D.sweep[0][1], op = 5 + 3; p.items[item] = 2; clear(EASY); assert.equal(code(41283, ID, op), S.UNMET); clear(EASY); clear(EASY); assert.equal(read()[3], 1 << 5); assert.equal(code(41283, ID, op), S.LIMIT);
  p.spet.day.date = 'x'; const n = p.items[D.item]; assert.equal(code(41283, ID, op), 0); assert.deepEqual([p.items[D.item], p.items[item], read()[1]], [n + D.levels[0].out, 1, 1]); assert.equal(code(41283, ID, 5), S.NO_ITEM); assert.equal(code(41283, ID, op + 1), S.UNMET);
});
test('因子换精灵：只能换一只，特性和第五技能先锁着，用因子激活', t => {
  const { s, p, call, code, read, reply } = setup(t), f = S.factors[D.item]; s.record(); s.news = []; assert.equal(code(41413, D.item, 1, 0), S.NO_ITEM); p.items[D.item] = f.cost + f.trait + f.fifth; p.coins = f.cost * 100 - 1; assert.equal(code(41413, D.item, 1, 0), S.NO_COINS); p.coins++; const m = call(41413, D.item, 1, 0); assert.deepEqual(m.map(x => x.cmd).filter(c => c === 41413 || c === 8004), [41413, 8004]);
  const pet = p.storage.at(-1); assert.deepEqual([pet.id, pet.locked], [D.pet, { trait: 1, fifth: 1 }]); assert.equal(p.coins, 0); assert.equal(code(41413, D.item, 1, 0), S.TAKEN); assert.equal(code(41413, D.item, 2, f.traits[0]), S.UNMET); pet.level = 100; p.bag.unshift(p.storage.pop());
  assert.equal(nums(reply(41413, D.item, 2, f.traits[0]).body)[0], 0); assert.equal(nums(reply(41413, D.item, 3, 0).body)[0], 0); assert.deepEqual([p.items[D.item], pet.locked, !!pet.fifth], [0, undefined, true]); assert.equal(nums(reply(41413, D.item, 3, 0).body)[0], 1); assert.equal(read()[3], 1 << 2 | 1 << 3);
});
test('有前置形态的由首发进化而来，等级留着', t => { const [item, f] = Object.entries(S.factors).find(([, v]) => v.need && P.pets[v.need]), { p, code } = setup(t, [3, f.need]); p.items[item] = f.cost; p.coins = 1e6; assert.equal(code(41413, item, 1, 0), S.UNMET); p.bag.reverse(); assert.equal(code(41413, item, 1, 0), 0); assert.deepEqual([p.bag[0].id, p.bag[0].level, p.items[item]], [f.pet, 100, 0]); });
test('早期的面板直接用因子换专属刻印，一次为限', t => { const [id, d] = Object.entries(S.designs).find(([, v]) => v.price.mark && v.mark), { p, code } = setup(t, [d.pet]); p.items[d.item] = 1000; assert.equal(code(41283, id, 2), 0); assert.ok(Marks.list(p).some(m => m.id === d.mark)); assert.equal(p.items[d.item], 1000 - d.price.mark); assert.equal(code(41283, id, 2), S.UNMET); });
test('对手特效：说明文字转成规则', () => {
  const v = { hp: 1000, fixed: 100 }, make = (text, more = {}) => { const e = effects(text, { ...v, ...more }), me = P.create(3, 100, 1, { dv: 31, nature: 0 }); me.hp = 1e4; const b = new Battle({ userId: 1, bag: [me], enemy: P.create(6, 100, 0), boss: { hp: 1e5, rules: e.rules, hooks: e.hooks, exp: 0 }, random: () => .5 }); b.me.stats[0] = 1e4; me.hp = 1e4; return { b, e, me }; };
  assert.equal(effects('普通的敌人，先制+3', v).rules.priority, 3); assert.equal(effects('较难的敌人，必定先手，免疫瞬杀', v).rules.priority, 99); assert.deepEqual(effects('较难的敌人，无法探知其他能力', v).unknown, []); assert.deepEqual(effects('遇到天敌则翻倍', v).unknown, ['遇到天敌则翻倍']); assert.equal(effects('伤害提升50%', v).hooks.boost, 1.5);
  { const { b, me } = make('每回合附加一定固定伤害'); b.foe.pet.moves = []; b.turn(0); assert.equal(me.hp, 1e4 - 100); } { const { b } = make('每回合提升自身全部能力值'); b.turn(0); assert.deepEqual(b.foe.stages, [1, 1, 1, 1, 1, 1]); } { const { b } = make('每回合消除对手能力提升状态'); b.me.stages = [2, -1, 0, 0, 0, 0]; b.turn(0); assert.equal(b.me.stages[0], 0); }
  { const { b } = make('对手无法使用属性技能'); assert.equal(b.foiled(b.me, b.foe, { category: 4 }, false), true); } { const e = effects('免疫物理攻击伤害', { ...v, cut: 50 }); assert.equal(e.hooks.filter(null, {}, 100, { m: { category: 1 } }), 0); assert.equal(e.hooks.filter(null, {}, 100, { m: { category: 2 } }), 50); }
  { const { b, me } = make('能够重生1次，每回合附加一定固定伤害'); b.foe.pet.hp = 0; b.revive(b.foe); assert.equal(b.foe.pet.hp, 1e5); b.foe.pet.moves = []; b.turn(0); assert.equal(me.hp, 1e4 - 100); }
  let all = 0, known = 0; for (const d of Object.values(S.designs)) for (const [i, l] of d.levels.entries()) for (const f of l.foes) { all++; if (!effects(f[3], S.Rule.foes[i][f[2]]).unknown.length) known++; } assert.ok(known / all > .97, `${known}/${all}`);
});
test('放行：做好的面板从两份名单里去掉，别的还在；时间表改成长期有效', () => {
  const G = require('../src/gate-fix.cjs'), Abc = require('../src/abc.cjs'), { client } = require('../src/config.cjs'), raw = fs.readFileSync(path.join(client, 'dll/RobotCoreDLL.swf')), lists = b => [...Abc.tags(Abc.open(b).body)].filter(t => t.code === 87 && t.data.includes('moduleName="app/')).map(t => t.data.toString('utf8', 6)), before = lists(raw), after = lists(G.panels(raw));
  assert.equal(after.length, before.length); for (const [i, s] of after.entries()) { for (const n of G.Open.panels) assert.ok(!s.includes(`"app/${n}"`)); assert.ok(s.includes('app/SeerBigBattlePanel')); assert.ok(before[i].length - s.length < 4000); }
  assert.match(String(G.timetable(fs.readFileSync(path.join(client, 'resource/xml/activityTimeControl.xml')))), /id="394"[^>]*endTime\s*=\s*"\*"/);
});
test('图鉴里六只补上“前往获得”，指到的面板都在', () => {
  const G = require('../src/gate-fix.cjs'), Abc = require('../src/abc.cjs'), { client } = require('../src/config.cjs'), books = [...Abc.tags(Abc.open(G.panels(fs.readFileSync(path.join(client, 'dll/RobotCoreDLL.swf')))).body)].filter(t => t.code === 87 && t.data.includes('<HotPet')).map(t => t.data.toString('utf8', 6)); assert.ok(books.length);
  for (const s of books) for (const [pet, panel] of Object.entries(G.Open.book)) { const tag = s.match(new RegExp(`<Monster ID="${pet}"[^>]*>`))[0]; assert.ok(tag.includes(`Go="app/${panel}"`) && tag.match(/Go=/g).length === 1, tag); assert.ok(fs.existsSync(path.join(client, 'module/com/robot/module/app', `${panel}.swf`))); }
});
