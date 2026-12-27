'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), T = require('../src/tasks.cjs'), S = require('../src/story.cjs'), D = require('../src/daily.cjs'), R = require('../src/rewards.cjs'), L = require('../src/layouts.cjs'), B = require('../src/bosses.cjs'), E = require('../tools/export-data.cjs');
const KEY = 530, MAOMAO = 401, WINTER = 3088, SCOUT = 19, CIRCLE = +Object.keys(T.table).find(i => T.table[i].type === 2), TITAN = 1400352, POTION = 300157;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-task-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [];
  const s = new Session({ store: new Store(dir), log: () => {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), raw = (cmd, body) => { sent.length = 0; s.handle({ cmd, body }); return [...sent]; };
  return { s, p: s.player, dir, raw, call: (cmd, ...v) => raw(cmd, words(...v)) };
}
const words = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), find = (out, cmd) => out.find(m => m.cmd === cmd);
const reward = out => nums(find(out, 8004).body).slice(3);

test('普通任务：接取、记进度、完成发奖励，不能重复领', t => {
  const { p, call, raw } = setup(t); assert.equal(call(2202, WINTER)[0].result, T.UNDONE); assert.equal(call(2201, WINTER)[0].result, 0); assert.equal(call(2201, WINTER)[0].result, T.EXISTS);
  const buf = Buffer.alloc(100); buf[0] = 1; buf[2] = 1; buf[99] = 2; raw(2204, Buffer.concat([words(WINTER), buf])); const got = call(2203, WINTER)[0].body; assert.deepEqual([got.length, ...got.subarray(8, 12), got[107]], [108, 1, 0, 1, 0, 0]);
  const out = call(2202, WINTER); assert.deepEqual(nums(out[0].body), [WINTER, 0, 0, 5, 400063, 2, TITAN, 800, POTION, 5, 1200155, 1, 1704238, 10]); assert.deepEqual([p.items[TITAN], p.items[POTION], p.items[400063], p.tasks[WINTER]], [800, 5, 2, T.COMPLETE]);
  assert.equal(call(2202, WINTER)[0].result, T.DONE); assert.equal(call(2201, WINTER)[0].result, T.DONE); assert.equal(p.items[TITAN], 800); assert.equal(p.steps[WINTER], undefined);
});
test('放弃任务后可以重新接，进度清掉', t => { const { p, call, raw } = setup(t); call(2201, KEY); raw(2204, Buffer.concat([words(KEY), Buffer.from([1])])); assert.deepEqual(p.steps[KEY], [0]); assert.equal(call(2205, KEY)[0].result, 0); assert.equal(T.state(p, KEY), 0); assert.equal(call(2201, KEY)[0].result, 0); assert.ok(call(2203, KEY)[0].body.subarray(8).every(b => !b)); });
test('没有的任务和 BOSS 战胜记录用的编号不能接', t => { const { p, call } = setup(t); assert.equal(call(2201, 99999)[0].result, T.REFUSED); for (const b of B.bosses) if (b.task) assert.notEqual(T.accept(p, b.task), 0); assert.deepEqual(p.tasks, {}); });
test('每日任务：当天只能做一次，第二天重来；状态写进登录包', t => {
  const { p, call } = setup(t); assert.equal(call(2231, MAOMAO)[0].result, 0); assert.deepEqual(nums(call(2233, MAOMAO)[0].body), [MAOMAO, 0, 0, 1, 3, 2000]); assert.equal(call(2231, MAOMAO)[0].result, T.DONE);
  assert.equal(T.states(p)[MAOMAO], T.COMPLETE); assert.equal(p.tasks[MAOMAO], undefined); const with1 = L.login(p, 1); p.day.date = '2000-1-1'; assert.ok(!with1.equals(L.login(p, 1))); assert.equal(call(2231, MAOMAO)[0].result, 0);
});
test('可重复的任务做完能再接', t => { const { call } = setup(t); for (let i = 0; i < 2; i++) { assert.equal(call(2201, CIRCLE)[0].result, 0); assert.equal(call(2202, CIRCLE)[0].result, 0); } });
test('奖励里的精灵进仓库；背包精灵升级会通知客户端', t => {
  const { p, call } = setup(t); call(2201, SCOUT); const [, id, at] = nums(call(2202, SCOUT)[0].body); assert.equal(id, 46); assert.equal(p.storage.at(-1).catchTime, at);
  const pet = p.bag[0], level = pet.level; call(2201, KEY); const out = call(2202, KEY); assert.equal(pet.level, level + 1); assert.deepEqual(out.map(m => m.cmd), [2508, 2202]); assert.equal(p.items[500833], 1);
});
test('奖励和剧情战斗表里的道具、精灵都存在', () => {
  for (const v of Object.values(T.table)) for (const [id, n] of v.rewards || []) assert.ok(id > 0 && n > 0, v.name); for (const [id, r] of Object.entries(T.extra.rewards)) { assert.ok(T.table[id], id); assert.ok(!r.pet || P.pets[r.pet]); }
  for (const [id, b] of Object.entries(T.extra.battles)) assert.ok(T.table[id], id); for (const [id, b] of Object.entries(T.extra.battles)) for (const pet of Object.values(b.pets)) assert.ok(P.pets[pet], id);
});
test('补查的任务奖励：每条都有来源，道具在官方道具表里，精灵存在', () => {
  const items = new Set(); for (const v of E.tables()) if (v[0]?.itemObj) for (const { id } of v) items.add(+id);
  for (const [id, r] of Object.entries(T.extra.rewards)) {
    assert.ok(r.source, id); assert.ok(r.rewards?.length || r.pet || r.level, id); assert.ok(!T.table[id].rewards, `${id} 官方档案已有奖励`);
    for (const [item, n] of r.rewards || []) assert.ok((item === 1 || item === 3 || items.has(item)) && Number.isInteger(n) && n > 0, `${id}：${item}`);
    assert.ok(!r.petLevel || r.pet && r.petLevel <= P.MAX_LEVEL, id);
  }
  for (const [id, why] of Object.entries(T.extra.none)) { assert.ok(T.table[id] && why, id); assert.ok(!T.extra.rewards[id] && !T.table[id].rewards, id); }
});
test('补查到的奖励会到账：经验与赛尔豆、指定等级的精灵', t => {
  const { p, call } = setup(t), coins = p.coins; call(2201, 109); assert.deepEqual(nums(call(2202, 109)[0].body), [109, 0, 0, 2, 1, 1000, 3, 1000]); assert.deepEqual([p.coins - coins, p.expPool], [1000, 1000]);
  call(2201, 1159); const [, id] = nums(call(2202, 1159)[0].body); assert.equal(id, 500); assert.equal(p.storage.at(-1).level, 50);
});
test('剧情战斗：接了任务、在对应地图才打得到，与首发同级，捉不到', t => {
  const { s, p, call } = setup(t); Object.assign(p, { map: 497 }); assert.equal(call(2411, 0)[0].result, B.NONE); call(2201, 628); p.map = 1200; assert.equal(call(2411, 0)[0].result, B.NONE);
  p.map = 497; p.bag[0].level = 40; P.heal(p.bag[0]); call(2411, 0); assert.deepEqual([s.battle.foe.pet.id, s.battle.foe.pet.level], [58, 40]); call(2404); s.battle.foe.pet.hp = 1; assert.equal(nums(call(2409, 300001)[0].body)[0], 0);
});
test('旧式主线：按顺序看，首通一次，集数奖励按看过的集数', t => {
  const { p, call } = setup(t), c = S.chapters[2], coins = p.coins; assert.equal(call(41431, 2, 2)[0].result, S.LOCKED); assert.equal(call(41430, 2, 1)[0].result, S.LOCKED);
  const out = call(41431, 2, 1); assert.deepEqual(reward(out), [3, 1, 100000, TITAN, 100000, 400063, 3]); assert.equal(p.coins, coins + 100000); assert.equal(call(41431, 2, 1)[0].result, S.TAKEN); call(41431, 2, 2);
  assert.deepEqual(reward(call(41430, 2, 1)), [1, 300065, 2]); assert.equal(call(41430, 2, 1)[0].result, S.TAKEN); assert.deepEqual(nums(call(46046, 2, c.flag, c.gift)[0].body), [2, 3, 1]);
});
test('称号奖励按剧情进度登记为成就', t => { const { p, call } = setup(t); for (let i = 1; i <= 16; i++) assert.equal(call(41431, 2, i)[0].result, 0); const out = call(41430, 2, 8); assert.deepEqual(out.map(m => m.cmd), [41430, 3451]); assert.deepEqual([p.owed, p.achieved[154]], [{}, [out[1].body.readUInt32BE(8)]]); });
test('新式主线：进度与客户端的格式一致，前置章节看完才能看下一章', t => {
  const { p, call } = setup(t); assert.equal(call(45845, 1001, 2)[0].result, S.LOCKED); for (let i = 1; i <= 3; i++) assert.equal(call(45845, 1001, i)[0].result, 0); assert.equal(call(45845, 1001, 3)[0].result, S.TAKEN);
  assert.equal(call(45846, 1001, 2)[0].result, S.LOCKED); assert.deepEqual(reward(call(45846, 1001, 1)), [1, 300063, 2]); assert.deepEqual(nums(call(45844)[0].body).slice(0, 6), [8, 1001, 1, 3, 7, 0]);
  assert.equal(call(45845, 1007, 1)[0].result, S.LOCKED); for (let i = 1; i <= 12; i++) S.advance(p, 1006, i); assert.equal(call(45845, 1007, 1)[0].result, 0);
});
test('主线所有章节都能从头看到尾，奖励能领完', t => {
  const { p } = setup(t); for (const [id, c] of Object.entries(S.chapters)) { c.stories.forEach((_, i) => assert.equal(S.watch(p, id, i + 1).code, 0, `${id}-${i + 1}`)); c.gifts.forEach((_, i) => assert.equal(S.gift(p, id, i + 1).code, 0)); }
  for (const [id, c] of Object.entries(S.lines)) { c.stories.forEach((_, i) => assert.equal(S.advance(p, id, i + 1).code, 0)); c.gifts.forEach((_, i) => assert.equal(S.lineGift(p, id, i + 1).code, 0, `${id} 奖励 ${i + 1}`)); }
});
test('钻石任务：登录、培养能交，活跃度够了才能领奖，隔天清零，周任务留着', t => {
  const { s, p, call } = setup(t); const goal = (kind, id) => { const v = nums(call(41410, kind)[0].body), i = v.indexOf(id, 4); return v.slice(i, i + 4); };
  assert.deepEqual(goal(1, 1), [1, 1, 1, 1]); assert.deepEqual(goal(1, 2), [2, 0, 1, 0]); assert.equal(call(41411, 1, 2)[0].result, D.UNDONE); assert.equal(call(41412, 1, 2)[0].result, D.UNDONE); assert.equal(call(41411, 1, 1)[0].result, 0); assert.equal(call(41411, 1, 1)[0].result, D.TAKEN);
  p.items[300600] = 1; const pet = p.bag[0]; s.useTonic(300001, pet.catchTime, () => 0); assert.equal(call(41411, 1, 10)[0].result, 0); assert.equal(nums(call(41410, 1)[0].body)[0], 20); assert.equal(reward(call(41412, 1, 2))[0], 4); assert.equal(call(41412, 1, 2)[0].result, D.TAKEN); assert.equal(nums(call(41410, 1)[0].body)[1], 2);
  D.record(p, D.KIND.WIN); p.day.date = '2000-1-1'; assert.deepEqual(nums(call(41410, 1)[0].body).slice(0, 2), [0, 0]); assert.deepEqual(goal(2, 107), [107, 1, 100, 0]); assert.deepEqual(goal(2, 106), [106, 2, 45, 0]);
  assert.equal(call(41412, 2, 101)[0].result, 0); assert.equal(call(41412, 2, 1)[0].result, D.TAKEN); assert.deepEqual(nums(call(41410, 3)[0].body), [0, 63, 0, 0]);
});
test('一周从周一算起', () => { assert.equal(D.monday(new Date(2026, 11, 27)), '2026-12-21'); assert.equal(D.monday(new Date(2026, 11, 28)), '2026-12-28'); });
test('经验分配：按需扣，满级为止，升级通知客户端', t => {
  const { p, call } = setup(t), pet = p.bag[0]; p.expPool = 2000000; const [one, five] = nums(call(9274, pet.catchTime)[0].body), level = pet.level; assert.equal(five > one, true); let out = call(2318, pet.catchTime, one); assert.equal(pet.level, level + 1); assert.deepEqual(nums(find(out, 2318).body), [2000000 - one]); assert.ok(find(out, 2508));
  call(2318, pet.catchTime, 9999999); assert.equal(pet.level, 100); assert.equal(p.expPool, 2000000 - (P.expOf(pet, 100) - P.expOf(pet, level))); const left = p.expPool; call(2318, pet.catchTime, 1000); assert.equal(p.expPool, left); assert.deepEqual(R.steps(pet), [0, 0, 0, 0]);
});
test('进度存进存档，重开还在；旧存档没有这些字段也能用', t => { const { p, call, dir } = setup(t); call(2201, WINTER); call(45845, 1001, 1); const again = new Store(dir).get(p.id); assert.equal(again.tasks[WINTER], 1); assert.equal(again.story[1001].seen, 1); for (const k of ['steps', 'story', 'owed', 'expPool', 'day', 'week']) delete again[k]; fs.writeFileSync(path.join(dir, `${p.id}.json`), JSON.stringify(again)); assert.equal(new Store(dir).get(p.id).expPool, 0); });
test('兑换经验券：按面额存进分配器，券不够时什么都不扣', t => { const { p, call } = setup(t); Object.assign(p.items, { 400063: 3, 400064: 5 }); assert.deepEqual(nums(call(2338, 400063, 2)[0].body), [200000]); call(2338, 400064, 5); assert.deepEqual([p.expPool, p.items[400063], p.items[400064]], [205000, 1, undefined]); for (const v of [[400063, 2], [400063, 0], [300001, 1]]) assert.equal(call(2338, ...v)[0].result, S.LOCKED); assert.equal(p.expPool, 205000); assert.equal(p.items[400063], 1); });
