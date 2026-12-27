'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), T = require('../src/tasks.cjs'), S = require('../src/super-evolution.cjs'), M = require('../src/marks.cjs'), Abc = require('../src/abc.cjs'), Fix = require('../src/evolve-fix.cjs'), { client } = require('../src/config.cjs');
const { STONE, Rule } = S, { UNMET, CANNOT } = P.EVOLVE, dll = path.join(client, Fix.FILE);
const GIANT = 1121, POWER = 1200036, SOLDIER = 2257, PUNI = 300;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-super-')); t.after(() => fs.rmSync(dir, { recursive: true })); const sent = [], store = new Store(dir);
  const s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) });
  return { s, p: s.player, dir, call: (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; } };
}
const nums = b => Array.from({ length: b.length / 4 }, (_, i) => b.readUInt32BE(i * 4));

test('官方表 450 条，加上漏掉的炽焰金刚完全体，都做得了：来源、目标和材料都是真实的；圣灵谱尼由自己的活动做，进化仓里没有', () => {
  assert.equal(S.entries.length, 451); assert.deepEqual(S.blocked, []); assert.equal(S.routes[PUNI], undefined);
  for (const e of S.entries.filter(e => !S.blocked.includes(e))) { assert.ok(P.pets[e.to].moves.length, e.id); for (const id of e.from) assert.ok(P.pets[id] && id !== e.to, e.id); }
  for (const id of Object.keys(Rule.targets)) assert.ok(S.entries.some(e => e.id === +id), id);
});
test('做得了的每一条，进化仓里都有最高形态通往目标的分支；材料数量都合理', () => {
  for (const e of S.entries.filter(e => !S.blocked.includes(e) && !Rule.activity.includes(e.id))) assert.ok(e.from.some(id => S.branches[id]?.some(b => b.to === e.to) || P.evolutions[P.pets[id].evolveFlag]?.some(b => b.to === e.to)), e.id);
  for (const b of Object.values(S.branches).flat()) assert.ok(b.item && b.count > 0 && (b.item !== STONE || b.count === Rule.stones));
});
test('卡修斯、布莱克：看完整条剧情，材料正好够进化一次；每集只发一次', t => {
  for (const [from, to, tasks] of [[798, 2323, [1883, 1952, 1962, 1973, 1981, 1983, 1987, 1992]], [875, 2341, [3013, 3015]]]) {
    const { p, call } = setup(t), pet = P.create(from, 100, 77); p.bag.push(pet); assert.ok(tasks.every(id => T.table[id]));
    for (const id of tasks) { assert.equal(call(2314, 77, 1)[0].result, UNMET); call(2201, id); const body = nums(call(2202, id)[0].body); for (const [item, n] of Rule.stories[id]) assert.equal(body[body.indexOf(item) + 1], n); assert.equal(call(2202, id)[0].result, T.DONE); }
    assert.equal(call(2314, 77, 1).find(m => m.cmd === 2314).result, 0); assert.equal(pet.id, to); for (const [item] of tasks.flatMap(id => Rule.stories[id])) assert.equal(p.items[item], 0);
  }
  assert.equal(Object.keys(Rule.stories).length, 10);
});
test('布莱克的官方面板也认剧情给的材料', t => { const { p, call } = setup(t), pet = P.create(875, 100, 77); p.bag.push(pet); for (const id of [3013, 3015]) { call(2201, id); call(2202, id); } assert.equal(call(43076, 77, 68)[0].result, 0); assert.equal(pet.id, 2341); });
test('以前看完的剧情进游戏时补发一次', t => {
  const { p, dir } = setup(t); p.tasks[3013] = T.COMPLETE; p.tasks[3015] = T.ACCEPTED; new Store(dir).save(p); const again = () => { const store = new Store(dir), s = new Session({ store, log() {}, send() {} }); store.save(s.player); return s.player.items; };
  again(); const items = again(); assert.deepEqual([items[1701099], items[1701222], items[1701244]], [1, 1, undefined]);
});
test('进化仓：扣材料、变形；等级、性格、天赋、学习力不变，能力和技能按新形态，图鉴登记并存档', t => {
  const { p, call, dir } = setup(t), pet = P.create(1120, 60, 77, { nature: 3, dv: 31, ev: [0, 255, 0, 0, 0, 200] }); p.bag.push(pet); const old = P.statsOf(pet), had = { ...pet };
  assert.equal(call(2314, 77, 1)[0].result, UNMET); assert.equal(pet.id, 1120); p.items[POWER] = 1; const sent = call(2314, 77, 1);
  assert.equal(sent.find(m => m.cmd === 2314).result, 0); assert.equal(nums(sent.find(m => m.cmd === 2508).body)[4], GIANT); assert.deepEqual([pet.id, p.items[POWER]], [GIANT, 0]);
  for (const k of ['level', 'exp', 'nature', 'dv', 'ev', 'catchTime']) assert.deepEqual(pet[k], had[k], k); assert.notDeepEqual(P.statsOf(pet), old); assert.equal(pet.hp, P.statsOf(pet)[0]);
  assert.equal(pet.moves.length, 4); for (const m of pet.moves) assert.ok(P.pets[GIANT].moves.some(([id, l]) => id === m.id && l <= 60)); assert.equal(pet.fifth?.id, P.fifths(pet)[0]);
  assert.ok(sent.some(m => m.cmd === 2394)); assert.equal(new Store(dir).get(p.id).bag[1].id, GIANT); assert.equal(call(2314, 77, 9)[0].result, CANNOT);
});
test('低级形态要先普通进化；战斗中、别的精灵不行；倒下的仍倒下', t => {
  const { s, p, call } = setup(t), low = P.create(1119, 20, 77), down = P.create(1120, 50, 78, {}); down.hp = 0; p.bag.push(low, down); p.items[POWER] = 9; assert.equal(call(2314, 77, 1)[0].result, CANNOT); assert.equal(call(2314, 12345, 1)[0].result, CANNOT);
  s.battle = {}; assert.equal(call(2314, 78, 1)[0].result, CANNOT); s.battle = null; call(2314, 78, 1); assert.deepEqual([down.id, down.hp], [GIANT, 0]); assert.equal(p.items[POWER], 8);
});
test('要多种材料的：点哪个分支都查全部材料', t => {
  const { p, call } = setup(t), pet = P.create(SOLDIER, 100, 77), list = S.branches[SOLDIER]; p.bag.push(pet); assert.equal(list.length, 7); for (const b of list) p.items[b.item] = b.count; p.items[list[6].item]--;
  assert.equal(call(2314, 77, 1)[0].result, UNMET); assert.equal(p.items[list[0].item], list[0].count); p.items[list[6].item]++; assert.equal(call(2314, 77, 5).find(m => m.cmd === 2314).result, 0); assert.equal(pet.id, list[0].to); for (const b of list) assert.equal(p.items[b.item], 0);
});
test('本来就有普通分支的精灵，分支编号不变', () => {
  for (const [id, list] of Object.entries(S.branches)) { const old = P.evolutions[P.pets[id].evolveFlag]; if (!old) continue; const pet = P.create(+id, 100, 1), p = { items: {}, bits: {} }; for (const b of [...old, ...list]) p.items[b.item] = 999; assert.equal(S.machine(p, pet, 1), 0); assert.equal(pet.id, old[0].to); }
});
test('官方面板的命令：按编号，回捕捉时间和编号，并记下完成；付费或错误的精灵不行', t => {
  const { p, call } = setup(t), pet = P.create(1118, 5, 77), e = S.entries.find(v => v.id === 1); p.bag.push(pet); assert.deepEqual([...call(46075, e.bit)[0].body], [0]); assert.deepEqual(nums(call(43078, 1)[0].body), [0]);
  assert.equal(call(43076, 77, 2)[0].result, CANNOT); assert.equal(call(43076, 77, 1)[0].result, UNMET); p.items[POWER] = 1; assert.deepEqual(nums(call(43076, 77, 1).find(m => m.cmd === 43076).body), [77, 1]);
  assert.equal(pet.id, GIANT); assert.deepEqual([...call(46075, e.bit)[0].body], [1]); assert.deepEqual(nums(call(43078, 1)[0].body), [1]); const none = S.entries.find(v => !v.items.length && !S.blocked.includes(v)), other = P.create(none.from[0], 50, 79); p.bag.push(other);
  assert.equal(call(43076, 79, none.id)[0].result, UNMET); p.items[STONE] = Rule.stones; call(43076, 79, none.id); assert.deepEqual([other.id, p.items[STONE]], [none.to, 0]);
});
test('刻印：全能刻印跟着走，专属刻印戴不了就取下；技能石的技能留着', () => {
  const own = +Object.keys(M.marks).find(id => M.marks[id].type === 0 && M.marks[id].pets && !M.marks[id].pets.includes(GIANT)), any = +Object.keys(M.marks).find(id => M.marks[id].type === 3 && !M.marks[id].pets) || 0;
  const pet = P.create(1120, 60, 77), stone = 100001; pet.stone = pet.moves[0].id = +Object.keys(P.moves).find(id => +id > 100000 && !P.pets[GIANT].moves.some(m => m[0] === +id)) || stone; const p = { items: { [POWER]: 1 }, bits: {}, bag: [pet], reserve: [], storage: [], marks: [] };
  for (const id of [own, any].filter(Boolean)) { M.add(p, id); Object.assign(p.marks.at(-1), { pet: 77, hole: p.marks.length - 1, mon: id === any ? 1120 : 0 }); } assert.equal(S.machine(p, pet, 1), 0); assert.ok(pet.moves.some(m => m.id === pet.stone));
  assert.equal(p.marks.find(m => m.id === own).pet, 0); if (any) { const m = p.marks.find(m => m.id === any); assert.deepEqual([m.pet, m.mon], [77, GIANT]); }
});
test('材料来源：BOSS 给原石和背包精灵缺的材料，够了就不再给；野生只小概率给原石', () => {
  const need = S.branches[SOLDIER], p = { items: {}, bag: [P.create(SOLDIER, 100, 1)] }; assert.deepEqual(S.spoils(p, false, () => 0.5), []); assert.deepEqual(S.spoils(p, false, () => 0), [[STONE, 1]]);
  let n = 0; for (; need.some(b => (p.items[b.item] || 0) < b.count); n++) S.spoils(p, true, () => 0.99); assert.equal(n, Rule.wins); for (const b of need) assert.equal(p.items[b.item], b.count); assert.equal(p.items[STONE], 1 + 3 * Rule.boss);
  assert.deepEqual(S.spoils(p, true, () => 0), [[STONE, Rule.boss]]); p.items[STONE] = Rule.limit; assert.deepEqual(S.spoils(p, true, () => 0), []);
  const one = { items: { [STONE]: 0 }, bag: [P.create(1118, 5, 1)] }; assert.ok(!S.spoils(one, true, () => 0.5).some(v => v[0] === POWER)); assert.ok(S.spoils(one, true, () => 0.3).some(v => v[0] === POWER));
});
test('客户端补丁：只改精灵表和进化表，能超进化的精灵在进化仓里有对应的分支', { skip: !fs.existsSync(dll) }, () => {
  const parts = raw => [...Abc.tags(Abc.open(raw).body)], raw = fs.readFileSync(dll), a = parts(raw), z = parts(Fix.fix(raw)); assert.equal(a.length, z.length); const diff = a.map((t, i) => t.data.equals(z[i].data) ? -1 : i).filter(i => i >= 0); assert.equal(diff.length, 2);
  const text = diff.map(i => z[i].data.toString('utf8', 6)), pets = text.find(s => s.includes('<Monster ')), table = text.find(s => s.includes('</CondEvolves>')), flags = Object.fromEntries([...pets.matchAll(/<Monster ID="(\d+)"[^>]*?\sEvolvFlag="(\d+)"/g)].map(m => [m[1], m[2]]));
  for (const [id, list] of Object.entries(S.branches)) { assert.equal(+flags[id], Fix.flagOf(id)); const old = P.evolutions[P.pets[id].evolveFlag] || [], rows = [...table.match(new RegExp(`<Evolve ID="${flags[id]}">(.*?)</Evolve>`))[1].matchAll(/MonTo="(\d+)"/g)].map(m => +m[1]); assert.deepEqual(rows, [...old, ...list].map(b => b.to)); }
  assert.equal((pets.match(/<Monster ID="1120"[^>]*>/)[0].match(/EvolvFlag=/g) || []).length, 1); assert.throws(() => Fix.fix(Buffer.from('not a dll at all')));
});

test('超进化送专属全能刻印：进化后发一次，已经进化的登录时补发，三主宠和别处要自己换的不送', t => {
  const { s, p, dir } = setup(t), AZURE = 2545, GOLD = 40318, mine = () => p.marks?.filter(m => m.id === GOLD).length || 0;
  assert.equal(S.GIFT[AZURE], GOLD); assert.equal(S.GIFT[2220], undefined); assert.ok(Object.values(S.GIFT).every(id => !Rule.markElsewhere.includes(id)));
  const from = +Object.keys(S.branches).find(id => S.branches[id].some(b => b.to === AZURE)), pet = P.create(from, 100, 500), branch = S.branches[from].findIndex(b => b.to === AZURE), { route } = S.branches[from][branch];
  p.bag = [pet]; for (const [id, n] of route.cost) p.items[id] = n * 2; s.changed(); assert.equal(mine(), 0);
  assert.equal(S.machine(p, pet, (P.evolutions[P.pets[from].evolveFlag]?.length || 0) + branch + 1), 0); s.news = []; s.changed(); assert.equal(mine(), 1);
  s.changed(); p.storage.push(P.create(AZURE, 1, 501)); s.changed(); assert.equal(mine(), 1);
  p.marks = []; delete p.evoMarks; s.store.save(p);
  const again = new Session({ store: new Store(dir), log() {}, send() {} }); assert.equal(again.player.marks.filter(m => m.id === GOLD).length, 1);
});
