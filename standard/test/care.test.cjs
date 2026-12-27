'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), { Battle } = require('../src/battle.cjs'), P = require('../src/pets.cjs'), Care = require('../src/care.cjs'), Traits = require('../src/traits.cjs'), Shop = require('../src/shop.cjs'), L = require('../src/layouts.cjs'), { Writer } = require('../src/bytes.cjs');
const DV = 300668, NATURE = 300025, ATK_NATURE = 300119, ANY_NATURE = 300649, HP5 = 300665, HP8 = 300666, OPEN = 300053, RESET_TRAIT = 300054, RESET = 300024, DOWN = 300026, FORGET_ATK = 300037, FORGET = 300650, FRUIT = 300203, INJECT_ATK = 300619, INJECT = 300651, SEVEN = 300748, UP = 300772, THREE = 300993, FIVE = 300762;
function setup(t, items = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-care-')); t.after(() => fs.rmSync(dir, { recursive: true })); let sent = [];
  const s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }); Object.assign(s.player.items, items);
  const call = (cmd, ...v) => { sent = []; const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); s.handle({ cmd, body: b }); return sent[0]; };
  const pet = s.player.bag[0]; return { s, p: s.player, pet, call, use: id => call(2326, pet.catchTime, id) };
}
test('天赋改造：重抽、不动等级性格，满 31 时拒绝且不扣', t => {
  const { p, pet, use } = setup(t, { [DV]: 2, 300878: 1, 300791: 1 }); pet.dv = 5; const before = [pet.level, pet.nature]; assert.equal(use(DV).result, 0); assert.deepEqual([pet.level, pet.nature], before); assert.ok(pet.dv >= 0 && pet.dv <= 31); assert.equal(p.items[DV], 1);
  pet.dv = 7; use(300878); assert.equal(pet.dv, 8); use(300791); assert.equal(pet.dv, 31); assert.equal(use(DV).result, Care.DV_FULL); assert.equal(p.items[DV], 1);
});
test('性格：重塑换成别的，生成剂按官方几率，指定性格', t => {
  const { p, pet, call, use } = setup(t, { [NATURE]: 1, [ATK_NATURE]: 1, [ANY_NATURE]: 2 }); pet.nature = 1; use(NATURE); assert.notEqual(pet.nature, 1); pet.nature = 20; use(ATK_NATURE); assert.ok([0, 1, 2, 3].includes(pet.nature));
  const q = { ...P.create(1, 5, 1), nature: 20 }; Care.use(q, ATK_NATURE, () => .09); assert.equal(q.nature, 1); q.nature = 20; Care.use(q, ATK_NATURE, () => .11); assert.equal(q.nature, 2);
  pet.nature = 0; assert.equal(call(2343, pet.catchTime, 18, ANY_NATURE).result, 0); assert.equal(pet.nature, 18); assert.equal(call(2343, pet.catchTime, 18, ANY_NATURE).result, Care.CANNOT); assert.equal(call(2343, pet.catchTime, 99, ANY_NATURE).result, Care.CANNOT); assert.equal(p.items[ANY_NATURE], 1);
  assert.equal(call(2343, pet.catchTime, 1, NATURE).result, Care.CANNOT);
});
test('体力上限：累计最多 20 点，面板能读到', t => {
  const { p, pet, call, use } = setup(t, { [HP5]: 1, [HP8]: 3 }); const max = P.statsOf(pet)[0]; use(HP5); assert.deepEqual([P.statsOf(pet)[0], pet.hp], [max + 5, max + 5]); use(HP8); use(HP8); assert.equal(call(4525, pet.catchTime).body.readUInt32BE(0), 20); assert.equal(P.statsOf(pet)[0], max + 20); assert.equal(use(HP8).result, Care.CANNOT); assert.equal(p.items[HP8], 1);
});
test('学习力：果实、注入、遗忘，都守单项 255 和总和 510', t => {
  const { p, pet, call, use } = setup(t, { [FRUIT]: 5, [INJECT_ATK]: 1, [INJECT]: 3, [FORGET_ATK]: 2, [FORGET]: 1 });
  assert.equal(call(2197, pet.catchTime, FRUIT).result, 0); assert.equal(pet.ev[1], 30); pet.ev = [0, 250, 0, 0, 0, 0]; call(2197, pet.catchTime, FRUIT); assert.equal(pet.ev[1], 255); assert.equal(call(2197, pet.catchTime, FRUIT).result, Care.EV_FULL); assert.equal(p.items[FRUIT], 3);
  pet.ev = [0, 10, 0, 0, 0, 0]; assert.equal(call(9278, pet.catchTime, 1, 0, 0).result, 0); assert.deepEqual([pet.ev[1], p.items[INJECT_ATK], p.items[INJECT]], [255, 0, 3]); assert.equal(call(9278, pet.catchTime, 5, 0, 1).result, 0); assert.deepEqual(pet.ev, [0, 255, 0, 0, 0, 255]);
  assert.equal(call(9278, pet.catchTime, 2, 0, 1).result, Care.EV_SUM); assert.equal(call(9278, pet.catchTime, 5, 0, 1).result, Care.EV_FULL); assert.equal(p.items[INJECT], 2);
  assert.equal(use(FORGET_ATK).result, 0); assert.equal(pet.ev[1], 0); assert.equal(use(FORGET_ATK).result, Care.CANNOT); use(FORGET); assert.deepEqual(pet.ev, [0, 0, 0, 0, 0, 0]);
});
test('特性：开启、重组、指定、升星和各种拒绝', t => {
  const { p, pet, call, use } = setup(t, { [OPEN]: 2, [RESET_TRAIT]: 2, [SEVEN]: 1, [UP]: 1, [THREE]: 2, [FIVE]: 2 }); assert.equal(use(RESET_TRAIT).result, Care.NO_TRAIT); assert.equal(call(43603, pet.catchTime, UP).result, Care.NO_TRAIT);
  assert.equal(use(OPEN).result, 0); const first = pet.trait; assert.ok(Traits.POOL.includes(first)); assert.equal(use(OPEN).result, Care.HAS_TRAIT); use(RESET_TRAIT); assert.notEqual(pet.trait, first); assert.ok(Traits.POOL.includes(pet.trait)); assert.deepEqual([p.items[OPEN], p.items[RESET_TRAIT]], [1, 1]);
  pet.trait = 1006; call(43603, pet.catchTime, SEVEN); assert.equal(pet.trait, 1023); call(43603, pet.catchTime, UP); assert.equal(Traits.traits[pet.trait].star, 1); call(43603, pet.catchTime, THREE); assert.equal(Traits.traits[pet.trait].star, 3); assert.equal(call(43603, pet.catchTime, THREE).result, Care.LOW_STAR); call(43603, pet.catchTime, FIVE); assert.deepEqual([Traits.traits[pet.trait].star, Traits.traits[pet.trait].name], [5, '会心']); assert.equal(call(43603, pet.catchTime, FIVE).result, Care.NO_STAR);
  assert.equal(Traits.POOL.length, 48); assert.ok(!Traits.POOL.some(id => ['反弹', '吸血'].includes(Traits.traits[id].name))); for (const id of Traits.POOL) assert.ok(Traits.atStar(id, 5), Traits.traits[id].name);
  const fused = Object.keys(P.pets).find(id => P.pets[id].fused); assert.equal(Care.use(P.create(+fused, 5, 1), OPEN), Care.FUSED);
});
test('降级与还原', t => {
  const { pet, use } = setup(t, { [DOWN]: 2, [RESET]: 1 }); use(DOWN); assert.deepEqual([pet.level, pet.exp], [4, P.expOf(pet, 4)]); Object.assign(pet, P.create(2, 40, pet.catchTime, { ev: [9, 9, 0, 0, 0, 0], trait: 1024, hpUp: 5, form: 2 })); use(RESET);
  assert.deepEqual([pet.id, pet.form, pet.level, pet.exp, pet.ev, pet.trait, pet.hpUp], [1, undefined, 1, 0, [0, 0, 0, 0, 0, 0], 1024, 5]); assert.ok(pet.moves.length && pet.moves.every(m => P.pets[1].moves.some(([id, l]) => id === m.id && l === 1))); assert.equal(pet.hp, P.statsOf(pet)[0]); assert.equal(use(DOWN).result, Care.CANNOT);
});
test('1 级没有技能可学的精灵也至少有一个技能', () => { const id = Object.keys(P.pets).find(i => P.pets[i].moves.length && !P.pets[i].moves.some(([, l]) => l <= 1)); assert.equal(P.create(+id, 1, 1).moves.length, 1); });
test('背包里直接用体力和活力药剂', t => { const { p, pet, use } = setup(t, { 300011: 3, 300016: 3 }); assert.equal(use(300011).result, Care.CANNOT); pet.hp = 0; assert.equal(use(300011).result, 0); assert.equal(pet.hp, Math.min(20, P.statsOf(pet)[0])); pet.moves[0].pp = 0; use(300016); assert.equal(pet.moves[0].pp, 5); assert.deepEqual([p.items[300011], p.items[300016]], [2, 2]); });
test('回包与精灵资料包的字段顺序', t => {
  const { pet, use } = setup(t, { [HP5]: 1 }); const b = use(HP5).body, s = P.statsOf(pet); assert.deepEqual([b.readUInt32BE(0), b.readUInt32BE(4), b.readUInt32BE(24), b.readUInt32BE(28), b.readUInt32BE(32), b.readUInt32BE(40)], [pet.catchTime, 1, pet.nature, pet.dv, 5, s[0]]); assert.equal(b.readUInt32BE(48 + 24), s[3] && s[1]); assert.equal(b.length, 48 + 24 + 20 + 4 + pet.moves.length * 8);
  const plain = L.pet(new Writer(), pet).done(); pet.trait = 1006; const e = L.pet(new Writer(), pet).done(), at = 4 + 16 + 22 * 4 + 40 + 32; assert.equal(e.length, plain.length + 24); assert.deepEqual([e.readUInt16BE(at), e.readUInt32BE(at + 2), e[at + 6], e.readUInt16BE(at + 8), e[at + 10], e[at + 12]], [1, 0, 1, 28, 1, 5]);
});
test('没有道具、对战中都不能用', t => { const { s, pet, use, p } = setup(t); assert.equal(use(DV).result, Care.CANNOT); p.items[DV] = 1; s.wild = [{ id: 46, level: 3 }]; s.handle({ cmd: 2408, body: Buffer.alloc(4) }); assert.equal(use(DV).result, Care.CANNOT); assert.equal(p.items[DV], 1); });
test('商城：培养道具都能买，兑换编号对得上', t => { const { p } = setup(t); p.diamonds = 9999; for (const id of [240001, 240002, 240003, 240018, 240037, 240038, 240078, 240143, 240144, 240145, 240163, 240166, 257518, 257524, 257536, 257548]) assert.equal(Shop.buyWithDiamonds(p, id, 1), 0, `${id}`); });
/* —— 特性在对战里 —— */
const duel = (mine, theirs, seq, move = 10001) => { let i = 0; const make = (trait, id, t) => P.create(id, 50, t, { nature: 20, dv: 0, trait, moves: [{ id: move, pp: 9 }] }), b = new Battle({ userId: 1, bag: [make(mine, 1, 1)], enemy: make(theirs, 1, 0), random: () => Array.isArray(seq) ? seq[i++ % seq.length] : seq }), acts = b.turn(move); return { b, mine: acts.find(a => a.side === b.me), foe: acts.find(a => a.side === b.foe) }; };
test('特性：增伤、减伤、暴击、命中', () => {
  const base = duel(0, 0, .5).mine.damage; assert.ok(duel(1065, 0, .5).mine.damage >= base); assert.ok(duel(2144, 0, .5).mine.damage > base); assert.ok(duel(0, 2078, .5).mine.damage < base); assert.equal(duel(2146, 0, .5).mine.damage, base); // 普通攻击是物理，精神不起作用
  const near = 1.5 / 16; assert.equal(duel(0, 0, near).mine.crit, false); assert.equal(duel(1023, 0, near).mine.crit, true); assert.equal(duel(1023, 1063, near).mine.crit, false);
  const s = { trait: Traits.traits[1022] }, d = { trait: Traits.traits[1025] }; assert.equal(Traits.accuracy(s, d), 0); assert.equal(Traits.accuracy(s, {}), 5); assert.equal(Traits.accuracy({}, d), -5);
});
test('特性：瞬杀、虚无、顽强、反弹、吸血、回神', () => {
  const b = { roll: () => true, log: [], heal(x, n) { this.log.push(['heal', x.name, n]); }, lose(x, n) { this.log.push(['lose', x.name, n]); }, inflict(x, i) { this.log.push(['inflict', x.name, i]); }, shift(x, i, n) { this.log.push(['shift', x.name, i, n]); } }, side = (name, id, hp = 100) => ({ name, trait: Traits.traits[id] || null, pet: { hp }, stats: [100] }), hit = { category: 1, type: 8 }, spell = { category: 2, type: 8 };
  assert.equal(Traits.damage(b, side('a', 1027), side('b', 0), hit, 5), 100); assert.equal(Traits.damage(b, side('a', 0), side('b', 1060), hit, 5), 0); assert.equal(Traits.damage(b, side('a', 1061), side('b', 0), hit, 5), 40); assert.equal(Traits.damage(b, side('a', 1061), side('b', 0), spell, 5), 5); assert.equal(Traits.damage(b, side('a', 0), side('b', 1059), hit, 5), 1);
  assert.equal(Traits.endure(b, side('b', 1026), 100), 99); assert.equal(Traits.endure(b, side('b', 1026), 50), 50);
  const run = (x, y, m, hp) => { b.log = []; Traits.after(b, side('a', x), side('b', y, hp), m, 50); return b.log; };
  assert.deepEqual(run(2188, 2187, hit), [['heal', 'a', 3], ['lose', 'a', 60]]); assert.deepEqual(run(0, 1028, hit, 12), [['heal', 'b', 100]]); assert.deepEqual(run(0, 1028, hit, 13), []); assert.deepEqual(run(0, 1029, hit), [['inflict', 'a', 0]]); assert.deepEqual(run(0, 1029, spell), []); assert.deepEqual(run(0, 1035, spell), [['shift', 'a', 0, -1]]); assert.deepEqual(run(0, 1041, hit), [['shift', 'b', 0, 1]]); assert.deepEqual(run(1067, 0, spell), [['inflict', 'b', 2]]); assert.deepEqual(run(1069, 0, hit), [['inflict', 'b', 6]]);
});
