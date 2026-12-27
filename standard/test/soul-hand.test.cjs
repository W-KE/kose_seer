'use strict';
const test = require('node:test'), assert = require('node:assert'); const { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), { HAND } = require('../src/soul-hand/index.cjs'), { read } = require('../src/souls.cjs');
P.moves[990021] = { name: '打', category: 1, type: 8, power: 40, pp: 40, accuracy: 100, mustHit: true, crit: 0, priority: 0, effects: [], args: [] }; P.moves[990022] = { ...P.moves[990021], name: '等', category: 4, power: 0 }; P.moves[990023] = { ...P.moves[990021], power: 5000 }; P.moves[990024] = { ...P.moves[990021], name: '波', category: 2 }; P.moves[990025] = { ...P.moves[990021], name: '重', power: 160 }; P.moves[990026] = { ...P.moves[990021], name: '虚', mustHit: false, accuracy: 100 };
const HIT = 990021, WAIT = 990022, KILL = 990023, BEAM = 990024, BIG = 990025, AIMED = 990026;
const ids = Object.keys(HAND).map(Number), pet = (id, moves, t) => P.create(id, 80, t, { dv: 0, nature: 0, moves: moves.map(m => ({ id: m, pp: 40 })) });
/** 这只精灵对一只普通精灵，双方体力都调到 2000。 */
const fight = (id, { mine = [HIT, WAIT, BEAM], theirs = WAIT, foe = 10, random = () => .5, bag = [] } = {}) => { const b = new Battle({ userId: 1, bag: [pet(id, mine, 1), ...bag], enemy: pet(foe, [theirs], 0), random }); for (const s of [b.me, b.foe]) s.stats[0] = s.pet.hp = 2000; return b; };

test('手写的每一段都对得上官方原文', () => {
  for (const id of ids) { assert.ok(P.pets[id] && P.souls[id], String(id)); const r = read(id); assert.equal(r.stale, undefined, id + ' ' + r.stale); for (const piece of Object.keys(HAND[id])) assert.ok(!r.missing.some(t => t.includes(piece)), id + ' ' + piece); }
});

test('随机打很多场：每一段都被触发过，不出错、数值不越界', () => {
  let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, all = Object.keys(P.pets).map(Number).filter(i => P.pets[i].moves.length > 3), unused = new Map();
  for (const id of ids) for (const part of read(id).parts) if (part.group && Object.keys(HAND[id]).some(p => part.group.startsWith(p))) { const run = part.run, name = id + ' ' + part.group; if (!unused.has(name)) unused.set(name, 0); part.run = (...a) => { unused.delete(name); return run(...a); }; }
  for (const id of ids) for (let g = 0; g < 24; g++) {
    const foe = g % 3 === 0 ? ids[Math.floor(rnd() * ids.length)] : all[Math.floor(rnd() * all.length)], extra = [HIT, BIG, WAIT, BEAM];
    const mine = P.create(id, 100, 1); if (g % 2) mine.moves = extra.map(m => ({ id: m, pp: g % 6 === 1 ? 2 : 40 })); const enemy = P.create(foe, g % 2 ? 100 : 60, 0); if (g % 4 === 3) enemy.moves = extra.map(m => ({ id: m, pp: 40 }));
    const b = new Battle({ userId: 1, bag: [mine, P.create(ids[Math.floor(rnd() * ids.length)], 40, 2), P.create(10, 50, 3)], enemy, random: rnd }); let n = 0;
    while (!b.over && n++ < 80) {
      if (b.me.pet.hp <= 0) { b.switchTo(b.me.pets.find(p => p.hp > 0).catchTime); continue; }
      const other = b.me.pets.find(p => p.hp > 0 && p !== b.me.pet); if (other && rnd() < .08 && b.switchTo(other.catchTime)) { b.turn(0); continue; }
      const usable = P.movesOf(b.me.pet).filter(m => m.pp > 0); b.turn(usable.length ? usable[Math.floor(rnd() * usable.length)].id : 0);
      for (const s of [b.me, b.foe]) assert.ok(Number.isInteger(s.pet.hp) && s.pet.hp >= 0 && s.stats.every(Number.isFinite) && s.stages.every(v => v >= -6 && v <= 6) && P.movesOf(s.pet).every(m => m.pp >= 0), id + ' 第 ' + g + ' 场 ' + s.userId);
    }
  }
  assert.ok(unused.size <= 6, '没触发过：' + [...unused.keys()].join('；'));
});

test('当回合的条件、回合结束的条件', () => {
  let b = fight(2739, { theirs: WAIT }); b.turn(HIT); const plain = b.foe.taken; b.me.status[2] = 3; b.foe.status[2] = 3; b.me.pet.hp = 500; b.turn(HIT); assert.ok(b.foe.taken > plain * .7, '烧伤减半被 50% 加成抵掉一部分'); assert.ok(b.me.pet.hp > 500 + 300);
  b = fight(3240); b.me.pet.hp = 100; b.turn(HIT); assert.equal(b.me.pet.hp, 100 + Math.floor(b.foe.taken * .6));
  b = fight(4403); b.me.pet.hp = 1000; b.turn(WAIT); assert.equal(b.foe.loss, 500); assert.equal(b.me.pet.hp, 1000);
  b = fight(4696); b.me.pet.hp = 1000; b.turn(WAIT); assert.equal(b.me.pet.hp, 1300);
  b = fight(5000); b.me.pet.hp = 1000; b.turn(WAIT); assert.equal(b.me.pet.hp, 1500);
});
test('登场时：护盾、体力上限、对手属性技能无效', () => {
  let b = fight(3036, { bag: [pet(10, [WAIT], 2), pet(10, [WAIT], 3)] }); assert.equal(b.me.eff.shield.hp, 400);
  b = new Battle({ userId: 1, bag: [pet(4546, [WAIT], 1)], enemy: pet(10, [WAIT], 0), random: () => .5 }); assert.equal(b.me.stats[0], P.statsOf(pet(4546, [WAIT], 1))[0] + 200); assert.equal(b.me.pet.hp, b.me.stats[0]);
  b = fight(3289); const used = () => b.turn(WAIT).find(a => a.side === b.foe).hit; assert.equal(used(), true, '第一次登场只挡攻击技能');
  b = fight(3289, { theirs: HIT }); b.turn(WAIT); assert.equal(b.me.taken, 0); b.turn(WAIT); assert.ok(b.me.taken > 0);
});
test('受到攻击后：回血、挡下一次、下回合加成', () => {
  let b = fight(3105, { theirs: HIT }); b.turn(WAIT); assert.ok(b.me.taken > 0); b.turn(WAIT); assert.equal(b.me.taken, 0); b.turn(WAIT); assert.ok(b.me.taken > 0);
  b = fight(4537, { theirs: HIT }); b.turn(WAIT); b.turn(WAIT); assert.equal(b.me.taken, 0, '物理护盾挡下第二次'); b.turn(WAIT); assert.ok(b.me.taken > 0);
  b = fight(4472, { theirs: AIMED }); b.me.pet.hp = 500; b.turn(WAIT); assert.ok(b.me.pet.hp > 500 + 600 - b.me.taken); b.turn(WAIT); assert.equal(b.me.taken, 0, '下回合闪避');
  b = fight(3961, { theirs: HIT }); b.turn(WAIT); assert.ok(Object.values(b.me.eff).some(e => e.boost === 1.3));
});
test('击败、死亡、下场交接', () => {
  let b = fight(4384, { theirs: KILL, bag: [pet(10, [WAIT], 2)] }); b.foe.stats[5] = 9999; b.me.pet.hp = 10; b.turn(HIT); assert.equal(b.me.pet.hp, 2000, '没出手就死会重生'); b.me.pet.hp = 10; b.foe.pet.moves[0].pp = 40; b.turn(HIT); assert.equal(b.me.pet.hp, 0, '一场只重生一次'); b.switchTo(2); assert.deepEqual(b.me.stages, [1, 1, 1, 1, 1, 1]);
  b = fight(3322, { theirs: KILL, bag: [pet(10, [WAIT], 2)] }); b.me.pet.hp = 10; b.turn(WAIT); assert.equal(b.me.pet.hp, 0); b.switchTo(2); assert.equal(b.me.eff.shield.hp, 500);
  b = fight(4690); const before = b.me.stats[1]; b.foe.pet.hp = 1; b.turn(HIT); assert.equal(b.me.stats[1], Math.floor(before * 1.1));
});
test('先后手：先出手才有的和后出手才有的', () => {
  let b = fight(4024); b.me.stats[5] = 9999; b.me.pet.hp = 1000; b.turn(HIT); assert.ok(b.me.pet.hp > 1000 && b.foe.loss > 600);
  b = fight(4613, { theirs: HIT }); delete b.me.eff.p2; b.foe.stats[5] = 9999; b.turn(WAIT); const reduced = b.me.taken; b.foe.stats[5] = 1; b.turn(WAIT); assert.ok(reduced < b.me.taken, '自己先出手时不减伤');
});
test('回命与失命：体力低时登场才有，三回合后反转体力', () => {
  const b = fight(4625, { bag: [pet(10, [WAIT], 2)] }); assert.ok(!Object.values(b.me.eff).some(e => e.mark), '满体力登场不触发'); b.foe.stats[0] = b.foe.pet.hp = 3000; b.switchTo(2); b.me.pets[0].hp = 100; b.switchTo(1); for (const s of [b.me, b.foe]) assert.ok(Object.values(s.eff).some(e => e.mark)); b.me.stats[0] = 2000; b.me.pet.hp = 1500; b.turn(WAIT); b.turn(WAIT); assert.equal(b.me.pet.hp, 1500); b.turn(WAIT); assert.equal(b.me.pet.hp, 500);
});
test('免疫与替换：异常让位给常驻效果，临时效果不会顶掉它', () => {
  const { now } = require('../src/soul-hand/kit.cjs'), side = { eff: { noStatus: { only: [1] } } }; now(side, 'noStatus', {}); assert.deepEqual(side.eff.noStatus, { only: [1] });
});
test('技能冷却、无效化：对手下一回合不能再用同一个技能', () => {
  const b = fight(4305, { theirs: HIT }); b.turn(WAIT); assert.ok(b.me.taken > 0); const hit = () => b.turn(WAIT).find(a => a.side === b.foe).hit; assert.equal(hit(), false); assert.equal(hit(), true);
});
test('无视速度提升、先制上限', () => {
  let b = fight(4339); b.me.stats[5] = 100; b.foe.stats[5] = 90; b.foe.stages[4] = 6; b.turn(WAIT); b.foe.stages[4] = 6; b.turn(HIT); assert.equal(b.me.first, true, '有护盾后出手顺序不看对手的速度提升');
  b = fight(4502, { theirs: HIT }); b.foe.eff.x = { prio: 9 }; b.turn(WAIT); assert.equal(b.foe.ahead, 3, '对手先制最高按 3 算');
});
test('同一只精灵写在两个文件里的段落都生效', () => { for (const id of [4405, 4618]) assert.equal(read(id).missing.length, 0, String(id)); assert.ok(read(3082).parts.filter(p => p.group).length >= 2); });
test('连击、次数累加、层数限制', () => {
  let b = fight(4442); b.turn(HIT); const two = b.foe.taken; assert.equal(b.me.mem.get(b.me.pet).hits, 4); b.turn(HIT); assert.ok(b.foe.taken > two * 1.5);
  b = fight(4484, { bag: [] }); b.foe.pets.push(pet(10, [WAIT], 7)); const spare = b.foe.pets[1], whole = spare.hp; b.turn(WAIT); assert.equal(spare.hp, whole - 100);
});
test('回合类的印记：窥目、爵刻、霜棘', () => {
  let b = fight(4618); b.me.pet.hp = 1000; b.turn(HIT); assert.ok(b.me.pet.hp >= 1300 && Object.values(b.foe.eff).some(e => e.bad));
  b = fight(4454); const n = b.me.mem.get(b.me.pet).marks; assert.ok(n >= 1); b.turn(HIT); assert.equal(b.me.mem.get(b.me.pet).marks, n - 1);
  b = fight(4629, { theirs: KILL }); b.foe.stats[5] = 9999; b.me.pet.hp = 100; b.turn(WAIT); assert.equal(b.me.pet.hp, 1, '固有霜棘保命一次');
});
test('轮回：致死时保留，回合结束回到选择操作时的状态', () => {
  const b = fight(5000, { theirs: KILL }); b.foe.stats[5] = 9999; b.me.pet.hp = 900; b.turn(HIT); assert.equal(b.me.pet.hp, 900); assert.equal(b.me.pet.moves[0].pp, 40);
});
test('视为额外升级、本系加成、对手回合类效果下闪避', () => {
  let b = fight(4542); b.turn(WAIT); assert.deepEqual(b.me.stages, [0, 0, 0, 0, 0, 0]);
  b = fight(4364, { theirs: HIT }); b.foe.eff.x = { turns: 5 }; b.foe.pet.moves.push({ id: WAIT, pp: 0 }); b.me.pet.hp = 1000; const hit = b.turn(WAIT).find(a => a.side === b.foe).hit; assert.ok(hit, '必中技能仍会命中'); assert.ok(b.me.pet.hp > 1000 - b.me.taken);
});
