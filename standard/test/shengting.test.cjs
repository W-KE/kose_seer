'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), S = require('../src/shengting.cjs'), Daily = require('../src/daily.cjs'), Shop = require('../src/shop.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), REI = 3406, TOKEN = 1713673;
const at = (day, h = 12) => Date.UTC(2026, 11, 27 + day, h - 8) / 1000;
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-rei-')), now = S.clock.now; let when = at(1); S.clock.now = () => when; t.after(() => { S.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [3, 6].map((id, i) => P.create(id, 100, i + 1));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; }, code = (cmd, ...v) => call(cmd, ...v).find(m => m.cmd === cmd)?.result ?? 0;
  const read = (...ids) => nums(call(46046, ids.length, ...ids).find(m => m.cmd === 46046).body).slice(1);
  /** 开战后直接定胜负。 */
  const fight = (id, won = true, set) => { const c = code(41129, id); if (c) return c; const b = s.battle; set?.(b); if (won) b.foe.pet.hp = 0; s.endBattle(won ? p.id : 0, 0, won); p.bag.forEach(P.heal); return 0; };
  return { s, p, sent, call, code, read, fight, go: w => { when = w; }, w: () => p.shengting };
}
const stage = (p, step, more = {}) => { p.shengting = { step, damage: [0, 0, 0], force: 0, stones: [0, 0, 0], last: [0, 0, 0], weak: 0, ...more }; };
test('配置：对手都有精灵和技能，对战里没有没做的效果', () => {
  for (const v of [...S.Rule.forms, ...S.Rule.training, S.Rule.spirit, ...S.Rule.beasts, S.Rule.power]) assert.ok(P.pets[v.pet]);
  const { boss, bag } = S.borrowed(); assert.equal(boss.team.length, 2); assert.equal(bag[0].id, REI); assert.deepEqual(bag[0].moves.map(m => m.id), S.Rule.lend.moves);
});
test('自我突破：借精灵连打三种雷伊，赢了过第一关，不给经验', t => {
  const { s, p, call, code, read } = setup(t), level = p.bag[0].exp; let sent = call(4517, 587, 0, 0, 0, 0, 0); assert.ok(sent.some(m => m.cmd === 4517) && sent.some(m => m.cmd === 2503));
  const b = s.battle; assert.equal(b.me.pet.id, REI); assert.equal(b.me.stats[0], S.Rule.lend.hp); assert.deepEqual(b.foe.pets.map(x => x.id), S.Rule.forms.map(v => v.pet));
  const move = () => { b.foe.pet.hp = 1; b.me.pet.hp = b.me.stats[0]; return call(2405, S.Rule.lend.moves[3]); };
  b.random = () => 0.3; for (const next of S.Rule.forms.slice(1)) { sent = move(); assert.ok(sent.some(m => m.cmd === 2407), '换下一种形态'); assert.equal(b.foe.pet.id, next.pet); assert.equal(b.foe.pet.hp, next.hp); }
  move(); assert.equal(s.battle, null); assert.deepEqual(read(101245), [1]); assert.equal(p.bag[0].exp, level); assert.equal(code(4517, 587, 0, 0, 0, 0, 0), S.UNMET);
});
test('雷电训练：按打掉的体力累计，每天六次，三个都满了过关', t => {
  const { p, read, fight, go } = setup(t); assert.equal(fight(10087), S.UNMET); stage(p, 1);
  fight(10087, false, b => { b.foe.pet.hp -= 300; }); assert.deepEqual(read(101246, 101247, 101248, 18282), [300, 0, 0, 1]); fight(10087); fight(10087); assert.deepEqual(read(101246), [2000]); assert.equal(fight(10087), S.TAKEN);
  fight(10088); fight(10088); fight(10089); assert.equal(fight(10089, false), S.LIMIT); go(at(2, 0)); fight(10089); assert.deepEqual(read(101245, 18282), [2, 1]);
});
test('圣灵考验：打赢掉三种道具，超过上限清零，提炼每天三次', t => {
  const { p, read, fight, code, go, w } = setup(t); stage(p, 2); const real = Math.random; t.after(() => { Math.random = real; }); Math.random = () => 0.99;
  for (let i = 1; i <= 3; i++) { fight(10090); assert.deepEqual(w().stones, [3 * i, 3 * i, 3 * i]); } assert.deepEqual(read(101247, 101248), [9 | 9 << 8 | 9 << 16, 3 | 3 << 8 | 3 << 16]); fight(10090); assert.deepEqual(w().stones, [0, 0, 0]);
  assert.equal(code(42343, 11, 2), S.UNMET); for (let i = 0; i < 3; i++) { w().stones = [10, 10, 9]; assert.equal(code(42343, 11, 2), 0); } assert.deepEqual(read(101246, 18283), [87, 3]); w().stones = [10, 10, 10]; assert.equal(code(42343, 11, 2), S.LIMIT); go(at(2)); assert.equal(code(42343, 11, 2), 0); assert.deepEqual(read(101245), [3]);
});
test('终极试炼：打赢神兽削弱实力，按条件打赢削 2%，实力越低特效越少', t => {
  const { s, p, read, fight, code, go, w } = setup(t); stage(p, 3); const weak = (id, set) => { const before = w().weak; assert.equal(fight(id, true, set), 0); return w().weak - before; }, slain = info => b => { b.fatal = info; };
  assert.equal(weak(10091, slain({ crit: true, m: { category: 1 } })), 2); assert.equal(weak(10091, slain({ crit: false, m: { category: 1 } })), 1); assert.equal(weak(10093, slain({ m: { category: 2 } })), 2); assert.equal(weak(10092, b => { b.me.pet.hp--; }), 1); assert.equal(weak(10092), 2); assert.equal(code(41129, 10094), S.LIMIT); assert.deepEqual(read(101246, 18284), [8, 5]);
  go(at(2)); const status = P.movesOf(p.bag[0]).find(m => P.moves[m.id].category === 4).id; assert.equal(weak(10094, b => { b.me.slot = { id: status }; }), 2);
  for (const v of S.Rule.might) { w().weak = 100 - Math.max(v.above, 5); const f = S.fight(p, 10095); assert.equal(f.boss.hp, v.hp); assert.equal(!!f.boss.hooks.seal, v.seal); assert.equal(f.boss.rules.priority, v.first ? 99 : 4); assert.ok(f.boss.hooks.hurt && f.boss.hooks.round); }
  w().weak = 100; assert.equal(fight(10098), 0); assert.deepEqual(read(101245), [4]); assert.equal(s.battle, null);
});
test('终极试炼的特性：打中它会麻痹，每回合受固定伤害；神兽免疫异常、技能必中', t => {
  const { s, p, call, w } = setup(t); stage(p, 3, { weak: 100 }); call(41129, 10098); const b = s.battle; b.random = () => 0.5; assert.equal(b.foe.stats[0], 6000);
  b.foe.eff.level.hurt(b, b.foe, b.me); assert.ok(b.me.status[0] > 0); const hp = b.me.pet.hp; b.foe.eff.level.round(b, b.foe, b.me); assert.equal(hp - b.me.pet.hp, 220);
  s.endBattle(0, 0, false); p.bag.forEach(P.heal); w().weak = 0; call(41129, 10091); assert.equal(s.battle.foe.stats[0], 2500); assert.equal(s.battle.foe.rules.immune, true); assert.ok(s.battle.foe.eff.level.sureAim);
});
test('领圣霆雷伊：过完四关只能领一次，特性和第五技能锁着', t => {
  const { p, read, code, sent } = setup(t); stage(p, 3); assert.equal(code(42343, 8, 2), S.UNMET); stage(p, 4); assert.equal(code(42343, 8, 2), 0); assert.ok(sent.some(m => m.cmd === 8004));
  const got = p.storage.find(x => x.id === REI); assert.equal(got.level, 1); assert.deepEqual(got.locked, { trait: 1, fifth: 1 }); assert.deepEqual(read(101244), [1]); assert.equal(code(42343, 8, 2), S.TAKEN); assert.equal(p.week.count[Daily.KIND.PET], 1);
});
test('能力提升：赢一场一个圣霆之兆，每天五次，30 个换三件套', t => {
  const { p, read, fight, code, go } = setup(t); stage(p, 4); assert.equal(fight(10099), S.UNMET); code(42343, 8, 2);
  fight(10099, false); assert.equal(p.items[TOKEN] || 0, 0); for (let i = 0; i < 4; i++) fight(10099); assert.equal(fight(10099), S.LIMIT); assert.equal(p.items[TOKEN], 4); assert.deepEqual(read(18285), [5]); go(at(2)); fight(10099); assert.equal(p.items[TOKEN], 5);
  const rei = p.storage.find(x => x.id === REI); p.items[TOKEN] = 29; assert.equal(code(42343, 13, 1), S.UNMET); p.bag.unshift(rei); assert.equal(code(42343, 13, 1), S.NO_ITEM); rei.level = 100; p.items[TOKEN] = 30; assert.equal(code(42343, 13, 1), 0);
  assert.equal(p.items[TOKEN], 0); assert.equal(rei.locked, undefined); assert.equal(rei.fifth.id, 30949); assert.equal(p.marks.filter(m => m.id === 40979).length, 1); assert.deepEqual(read(101244), [3]); assert.equal(fight(10099), S.UNMET); assert.equal(code(42343, 13, 1), S.TAKEN);
});
test('花钻石：没做的商品提示已下架，挑战次数买得到', t => {
  const { p, read, fight, call } = setup(t); stage(p, 1); p.diamonds = 20;
  for (const product of [250856, 250858]) assert.equal(call(1104, product, 0x10000).find(m => m.cmd === 1104).result, Shop.GONE);
  assert.equal(S.buy(p, 250850, 1).code, S.UNMET); fight(10087, false); assert.equal(S.buy(p, 250850, 1).code, 0); assert.equal(p.diamonds, 2); assert.equal(S.exchange(p, 10351).code, 0); assert.deepEqual(read(18282), [0]); assert.equal(S.buy(p, 250855, 1).code, S.UNMET);
  p.shengting.day.final = 5; assert.equal(S.buy(p, 250855, 1).code, Shop.NO_DIAMONDS);
});

test('至尊获得：按过了几关买对应那一档，直接领圣霆雷伊和三件套', t => {
  const { p, call, code, read, sent } = setup(t); stage(p, 1); p.diamonds = 900; const buy = id => { const b = Buffer.alloc(6); b.writeUInt32BE(id, 0); b.writeUInt16BE(1, 4); return b; };
  assert.equal(S.buy(p, 250842, 1).code, S.UNMET); assert.equal(S.buy(p, 250843, 1).code, Shop.NO_DIAMONDS); assert.equal(code(42343, 8, 1), S.UNMET);
  p.diamonds = 1000; assert.equal(S.buy(p, 250843, 1).code, 0); assert.equal(p.diamonds, 52); assert.equal(code(42343, 8, 1), 0); assert.ok(sent.some(m => m.cmd === 8004));
  const rei = p.storage.find(x => x.id === REI); assert.deepEqual([rei.level, rei.locked], [1, undefined]); assert.equal(p.marks.filter(m => m.id === S.Rule.power.mark).length, 1); assert.deepEqual(read(101244), [3]);
  assert.equal(S.buy(p, 250843, 1).code, S.TAKEN);
});

test('一键：只卖正做到那一关的，买了按面板发的命令生效', t => {
  const { p, code, read } = setup(t); p.diamonds = 2000;
  assert.equal(S.buy(p, 250847, 1).code, S.UNMET); assert.equal(S.buy(p, 250846, 1).code, 0); assert.equal(code(42343, 9, 1), 0); assert.deepEqual(read(101245), [1]);
  assert.equal(S.buy(p, 250851, 1).code, 0); assert.equal(code(42343, 10, 2), 0); assert.deepEqual(read(101246, 101247), [0, 3000]); assert.equal(code(42343, 10, 1), S.UNMET);
  assert.equal(S.buy(p, 250847, 1).code, 0); assert.equal(code(42343, 9, 2), 0); assert.equal(S.buy(p, 250853, 1).code, 0); assert.equal(code(42343, 11, 1), 0); assert.ok(p.shengting.stones.some(n => n > 0));
  assert.equal(p.diamonds, 2000 - 58 - 58 - 158 - 5);
});
