'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), { S } = require('../src/effects.cjs'), Bosses = require('../src/bosses.cjs'), Hatch = require('../src/hatch.cjs');
const { Writer } = require('../src/bytes.cjs');
let nextId = 998000; const move = (o = {}, effects = [], args = []) => { const id = nextId++; P.moves[id] = { name: '试', category: 1, type: 8, power: 40, pp: 99, accuracy: 100, crit: 0, priority: 0, effects, args, ...o }; return id; };
const IDLE = move({ category: 4, power: 0 }), slots = ids => ids.map(id => ({ id, pp: 50 }));
/** 100 级我方对一只体力 1000、只会发呆的 BOSS；random 固定，不触发几率。 */
function fight(rules, mine, { hp = 1000, theirs = [IDLE], random = () => .5 } = {}) { return new Battle({ userId: 1, bag: [P.create(10, 100, 1, { dv: 31, nature: 0, moves: slots(mine) })], enemy: P.create(10, 50, 0, { dv: 15, nature: 0, moves: slots(theirs) }), boss: { hp, exp: 77, coins: 5, rules }, random }); }
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-boss-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) });
  const call = (cmd, ...v) => { sent = []; s.handle({ cmd, body: new Writer().u32(...v).done() }); return sent; }; return { s, p: s.player, call };
}
test('BOSS 表：编号不重复，技能都已实现，精元能孵出同族精灵', () => {
  const seen = new Set(), base = i => { while (P.pets[P.pets[i].from]) i = P.pets[i].from; return i; };
  for (const b of Bosses.bosses) {
    for (const r of b.regions) { const k = `${b.map}/${r}`; assert.ok(!seen.has(k), k); seen.add(k); } assert.ok(P.pets[b.pet] && b.moves.length && b.hp > 0 && b.exp > 0, b.name);
    for (const m of b.moves) { const lack = { missing: new Set() }; Battle.prototype.effectsOf.call(lack, P.moves[m]); assert.deepEqual([...lack.missing], [], `${b.name} ${P.moves[m].name}`); } if (b.essence) assert.equal(base(Hatch.essences[b.essence].pet), base(b.pet), b.name);
  }
});
test('BOSS 表：每行都写明出处，自定的字段只能是这一行有的数值或规则', () => {
  for (const b of Bosses.bosses) { assert.ok(b.source || b.own, b.name); for (const k of b.own || []) assert.ok(k.startsWith('rules.') ? b.rules?.[k.slice(6)] !== undefined : ['level', 'hp', 'exp', 'coins'].includes(k), `${b.name} ${k}`); }
});
test('每只 BOSS 都能打完一整场而不出错', () => { for (const boss of Bosses.bosses) { const b = new Battle({ userId: 1, bag: Array.from({ length: 6 }, (_, i) => P.create(300, 100, i + 1)), enemy: Bosses.create(boss), boss }); assert.equal(b.foe.pet.hp, boss.hp); for (let i = 0; i < 400 && !b.over; i++) { if (b.me.pet.hp <= 0) b.switchTo(b.me.pets.find(p => p.hp > 0).catchTime); for (const m of b.me.pet.moves) m.pp = 9; b.turn(b.me.pet.moves[0].id); } assert.equal(b.missing.size, 0, boss.name); } });
test('缪斯：四位各带着赢一次才能招募，精元只在招募时给一次', t => {
  const { s, p, call } = setup(t), hit = move({ power: 9999, mustHit: true }), essence = Bosses.bosses.find(b => b.recruit).essence; p.map = 82;
  const fightWith = id => { p.bag = [P.create(id, 100, p.lastCatchTime + id, { dv: 31, moves: slots([hit]) })]; assert.equal(call(11115, id)[0].result, 0); call(2411, 0); for (let i = 0; s.battle && i < 40; i++) { s.battle.foe.pet.hp = 1; s.battle.me.pet.hp = 999; call(2405, hit); } assert.equal(s.battle, null); };
  const beat = () => call(11113).find(x => x.cmd === 11113).body.readUInt32BE(0);
  assert.equal(beat(), 0); assert.notEqual(call(11114)[0].result, 0);
  [70, 261, 798].forEach(fightWith); assert.equal(beat(), 7); assert.equal(p.items[essence], undefined); assert.notEqual(call(11114)[0].result, 0);
  fightWith(2341); assert.equal(beat(), 15); assert.ok(call(11114).some(x => x.cmd === 8004)); assert.equal(p.items[essence], 1); assert.equal(p.tasks[356], 3);
  assert.notEqual(call(11114)[0].result, 0); assert.equal(p.items[essence], 1);
});
test('缪斯面板查任务 99 当作打过盖亚', t => { const { p, call } = setup(t); p.tasks[997] = 3; assert.ok(call(11113).some(x => x.cmd === 41048)); assert.equal(p.tasks[99], 3); });
test('多条命：倒下后满体力复活，最后一次才算赢', () => { const hit = move({ power: 200 }), b = fight({ lives: 1 }, [hit], { hp: 20 }), acts = b.turn(hit); assert.equal(b.over, null); assert.deepEqual([b.foe.pet.hp, acts[1].remain, acts[1].gain], [20, 20, 20]); b.turn(hit); assert.equal(b.over, 'win'); });
test('顺序破防：只有轮到的属性有伤害，打空也算一次', () => {
  const water = move({ type: 2 }), fire = move({ type: 3 }), grass = move({ type: 1 }), miss = move({ type: 3, accuracy: 0 }), b = fight({ order: [2, 3, 1] }, [water, fire, grass, miss]), hit = id => { const h = b.foe.pet.hp; b.turn(id); return h - b.foe.pet.hp > 0; };
  assert.deepEqual([fire, water, water, miss, grass, water].map(hit), [false, true, false, false, true, true]);
});
test('免疫：异常、能力下降、同生共死、按比例扣体力', () => {
  const poison = move({ category: 4, power: 0 }, [11], [100]), weaken = move({ category: 4, power: 0 }, [5], [0, 100, -1]), equal = move({ power: 0 }, [7]), part = move({ power: 0, category: 4 }, [28], [2]);
  const b = fight({ immune: [S.POISON], noDrop: true, noEqualize: true, noPercent: true }, [poison, weaken, equal, part]); for (const id of [poison, weaken, equal, part]) b.turn(id); assert.deepEqual([b.foe.status[S.POISON], b.foe.stages[0], b.foe.pet.hp], [0, 0, 1000]);
  const c = fight({}, [poison, weaken, equal, part]); c.turn(part); assert.equal(c.foe.pet.hp, 500); c.turn(poison); assert.ok(c.foe.status[S.POISON] > 0); assert.ok(!fight({ immune: true }, [poison]).inflict(fight({ immune: true }, [poison]).foe, S.SLEEP));
});
test('反击异常、低体力必定致命、属性无效化、每回合回复、出场强化', () => {
  const hit = move(), bite = move({ power: 10 }), b = fight({ thorns: { status: S.FEAR, chance: 100, turns: 2 }, stages: [0, 0, 2, 0, 0, 0] }, [hit]); assert.equal(b.foe.stages[2], 2); b.turn(hit); assert.ok(b.me.status[S.FEAR] > 0);
  const c = fight({ critBelow: 40 }, [IDLE], { theirs: [bite] }); assert.equal(c.turn(IDLE).find(a => a.move === bite).crit, false); c.foe.pet.hp = 300; assert.equal(c.turn(IDLE).find(a => a.move === bite).crit, true);
  const ghost = move({ type: 12 }); const d = fight({ neutral: true }, [ghost]); assert.equal(d.turn(ghost)[0].rate, 1); const e = fight({ regen: 100 }, [IDLE]); e.foe.pet.hp = 500; e.turn(IDLE); assert.equal(e.foe.pet.hp, 600);
});
test('低体力抢攻与先制：先出手，且不再用属性技能；次数无限', () => { const bite = move({ power: 10 }), b = fight({ rush: 50, freePp: true }, [IDLE], { theirs: [IDLE, bite] }); b.foe.pet.hp = 400; for (let i = 0; i < 60; i++) { b.me.pet.hp = b.me.stats[0]; b.me.pet.moves[0].pp = 9; const a = b.turn(IDLE); assert.deepEqual([a[0].side === b.foe, a[0].move], [true, bite]); } const c = fight({ priority: 2 }, [IDLE]); assert.equal(c.turn(IDLE)[0].side, c.foe); });
test('挑战：按地图和编号找 BOSS，首胜给精元并记完成，再胜只给经验和赛尔豆', t => {
  const { s, p, call } = setup(t), hit = move({ power: 5000, mustHit: true }); assert.equal(call(2411, 0, 1)[0].result, Bosses.NONE); p.map = 22; p.bag[0] = P.create(10, 90, p.bag[0].catchTime, { moves: slots([hit]) });
  const win = () => { call(2411, 0, 1); assert.equal(s.battle.foe.pet.id, 34); assert.equal(s.battle.foe.stats[0], 200); return call(2405, hit); }; let coins = p.coins, out = win(); assert.equal(s.battle, null);
  const push = out.find(x => x.cmd === 41048).body; assert.deepEqual([push.readUInt32BE(0), push.readUInt32BE(4)], [302, 3]); assert.deepEqual([p.tasks[302], p.items[400476], p.coins - coins], [3, 1, 500]); assert.ok(out.find(x => x.cmd === 8004)); assert.ok(out.findIndex(x => x.cmd === 2506) < out.findIndex(x => x.cmd === 8004));
  coins = p.coins; out = win(); assert.ok(!out.some(x => x.cmd === 41048)); assert.deepEqual([p.items[400476], p.coins - coins], [1, 500]); assert.equal(p.items[1400352], 2 * 200 * 25);
});
test('BOSS 捉不到但照常过一回合，胶囊不扣；逃跑没有奖励', t => { const { s, p, call } = setup(t); p.map = 17; p.bag[0] = P.create(10, 100, 5); call(2411, 0, 1); const n = p.items[300001]; const out = call(2409, 300001); assert.deepEqual([out[0].result, out[0].body.readUInt32BE(0), out[1].cmd], [0, 0, 2505]); p.bag[0].hp = Math.max(1, p.bag[0].hp); assert.equal(p.items[300001], n); assert.ok(s.battle); call(2410); assert.equal(s.battle, null); assert.equal(p.tasks[303], undefined); });
test('盖亚走单独的命令', t => { const { s, p, call } = setup(t); p.map = 419; call(2421); assert.equal(s.battle.foe.pet.id, 261); });
test('孵化：放入、不能重复、没到时间不能领、到时领取消耗精元', t => {
  const { p, call } = setup(t); p.items[400107] = 1; assert.equal(call(2315, 400476, 1)[0].result, Hatch.MISSING); assert.equal(call(2315, 400107, 2)[0].result, 0); assert.equal(call(2315, 400107, 1)[0].result, Hatch.STARTED);
  const b = call(42400)[0].body; assert.deepEqual([b.readUInt32BE(0), b.readUInt32BE(8), b.readUInt32BE(12)], [2, 400107, 1]); assert.ok(b.readUInt32BE(16) > 1790); assert.equal(call(2316, 400107, 2)[0].result, Hatch.UNDONE); assert.equal(call(2344, 400107, 2)[0].result, Hatch.NO_BOOST);
  call(42403, 1, 400107, 2); assert.deepEqual([p.hatch, p.items[400107]], [{}, 1]); call(2315, 400107, 4); p.hatch[4].end = 0; const out = call(2316, 400107, 4), pet = p.storage.at(-1); assert.deepEqual([pet.id, pet.level, p.items[400107]], [41, 1, 0]); const a = out.find(x => x.cmd === 8004).body; assert.deepEqual([a.readUInt32BE(4), a.readUInt32BE(8)], [41, pet.catchTime]);
  assert.equal(call(2304, pet.catchTime, 1)[0].result, 0); assert.ok(p.bag.includes(pet)); assert.equal(call(2316, 400107, 4)[0].result, Hatch.IDLE);
});
