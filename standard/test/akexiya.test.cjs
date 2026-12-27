'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), A = require('../src/akexiya.cjs'), Marks = require('../src/marks.cjs'), { Battle } = require('../src/battle.cjs'), Bosses = require('../src/bosses.cjs');
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4)), PET = 3699, HEART = 1717627;
const noon = Date.UTC(2026, 11, 28, 4) / 1000;
function setup(t) {
  let when = noon;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-akexiya-')), now = A.clock.now; A.clock.now = () => when; t.after(() => { A.clock.now = now; fs.rmSync(dir, { recursive: true }); });
  const sent = [], store = new Store(dir), s = new Session({ store, log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [3, 6].map((id, i) => P.create(id, 100, i + 1));
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; };
  const code = (...v) => call(...v)[0]?.result || 0, read = (...ids) => nums(call(46046, ids.length, ...ids)[0].body).slice(1);
  /** 开战并直接判胜负；dealt 是打掉的体力。返回结果码。 */
  const fight = (cmd, id, won = true, dealt) => {
    const c = code(cmd, id, ...(cmd === 4517 ? [0, 0, 0, 0, 0] : [])); if (c) return c; const b = s.battle; b.over = won ? 'win' : 'lose'; if (won) b.foe.pet.hp = 0; if (dealt !== undefined) b.boss.akexiya.dealt = dealt; s.endBattle(won ? p.id : 0, 0, won); return 0;
  };
  const lent = (id, won) => fight(4517, id, won), own = (id, won, dealt) => fight(41129, id, won, dealt);
  return { s, p, sent, call, code, read, lent, own, days: n => { when = noon + n * 86400; }, pass: n => { when += n; } };
}
/** 直接摆到过了 step 关。 */
const at = (p, step, more) => { p.akexiya = { step, damage: 0, form: 0, at: 0, round: 0, fusion: 0, ...more }; };

test('第一关借女皇打混沌地王：赢了才过，每天三次', t => {
  const { s, p, call, code, read, lent, days } = setup(t);
  call(4517, 822, 0, 0, 0, 0, 0); const b = s.battle; assert.equal(b.me.pet.id, 3293); assert.equal(b.me.stats[0], 3500); assert.equal(b.me.pet.hp, 3500); assert.equal(b.foe.pet.id, 3516); assert.equal(b.foe.stats[0], 3000);
  b.over = 'lose'; s.endBattle(0, 0, false); assert.deepEqual(read(101670, 18661), [0, 1]); lent(822, false); lent(822, false); assert.equal(code(4517, 822, 0, 0, 0, 0, 0), A.LIMIT);
  days(1); assert.equal(lent(822), 0); assert.deepEqual(read(101670, 18661), [1, 1]); assert.equal(code(4517, 822, 0, 0, 0, 0, 0), A.UNMET); assert.deepEqual(p.bag.map(x => x.id), [3, 6], '借出的精灵不进背包');
});
test('第二关抽形态、累积伤害到 50000，形态十分钟一换', t => {
  const { s, p, call, code, read, own, pass, days } = setup(t); assert.equal(code(41129, 13661), A.UNMET); assert.equal(code(42375, 16, 1), A.UNMET); at(p, 1);
  assert.equal(code(42375, 16, 1), 0); const [states, since] = read(101671, 18663), form = states >> 16; assert.ok(form >= 1 && form <= 3); assert.equal(since, noon);
  assert.equal(code(41129, 13661 + form % 3), A.UNMET); pass(10); call(42375, 16, 1); assert.deepEqual(read(101671, 18663), [states, since], '没到时间不重抽');
  own(13660 + form, false, 20000); assert.deepEqual(read(101671, 101670, 18662), [form * 0x10000 + 20000, 1, 1]);
  call(41129, 13660 + form); assert.equal(s.battle.foe.stats[0], 30000, '对手体力就是还差的伤害'); s.battle.over = 'win'; s.battle.foe.pet.hp = 0; s.endBattle(p.id, 0, true);
  assert.deepEqual(read(101671, 101670), [form * 0x10000 + 50000, 2]); days(1); pass(600);
});
test('扫荡之锋三种形态照面板上的说明', () => {
  const fake = { shifts: [], shift(side, i, n) { this.shifts.push([i, n]); }, roll: () => true, lose(side, n) { side.pet.hp -= n; } };
  assert.equal(A.FORMS[0].hooks.boost, 2); assert.equal(A.FORMS[0].hooks.sure, true); assert.equal(A.FORMS[1].hooks.filter(fake, {}, 301), 150); A.FORMS[1].hooks.hurt(fake, {}); assert.deepEqual(fake.shifts, [[1, 1], [3, 1]]);
  const foe = { pet: { hp: 500 } }; assert.equal(A.FORMS[2].rules.priority, 99); A.FORMS[2].hooks.used(fake, {}, foe, { m: { category: 1 } }); assert.equal(foe.pet.hp, 0);
});
test('打扫荡之锋：它回多少血都不影响累计的伤害', t => {
  const { s, p, call, read } = setup(t); at(p, 1, { form: 2, at: noon }); p.bag = [P.create(3699, 100, 1)]; p.bag[0].hpUp = 100000; P.heal(p.bag[0]);
  call(41129, 13662); const b = s.battle; b.random = () => 0.5; const stages = b.foe.stages[1], hit = P.movesOf(p.bag[0]).find(m => m.id === 32451);
  b.turn(hit.id); const dealt = b.boss.akexiya.dealt; assert.ok(dealt > 0); assert.ok(b.foe.stages[1] > stages, '防御形态挨打后双防提升');
  b.foe.pet.hp = b.foe.stats[0]; s.endBattle(0, 1, false); assert.deepEqual(read(101671), [2 * 0x10000 + dealt]);
});
test('第三关借扫荡之锋连过十人，体力三段递增', t => {
  const { s, p, call, code, read, lent, days } = setup(t); at(p, 2); assert.equal(code(4517, 824, 0, 0, 0, 0, 0), A.UNMET, '不能跳');
  const hp = [];
  for (let n = 0; n < 10; n++) {
    if (n === 5) { assert.equal(code(4517, 828, 0, 0, 0, 0, 0), A.LIMIT); days(1); }
    call(4517, 823 + n, 0, 0, 0, 0, 0); assert.equal(s.battle.me.pet.id, 3647); assert.equal(s.battle.foe.pet.id, A.Rule.stage3.rounds[n].pet); hp.push(s.battle.me.stats[0]); s.battle.over = 'win'; s.endBattle(p.id, 0, true);
  }
  assert.deepEqual(hp, [3000, 3000, 3000, 4000, 4000, 4000, 5000, 5000, 5000, 5000]); assert.deepEqual(read(101672, 101670), [10, 3]); assert.equal(A.ABILITIES.length, A.Rule.stage3.rounds.length); assert.equal(lent(832), A.UNMET);
});
test('第四关攒融合进度，输了清零，打赢幻象就过完', t => {
  const { p, read, own, days, code } = setup(t); at(p, 3);
  assert.equal(code(41129, 13668), A.UNMET); own(13664); own(13665); assert.deepEqual(read(101673, 18665), [2, 2]); own(13666, false); assert.deepEqual(read(101673), [0]);
  days(1); own(13664); own(13665); own(13666); days(2); own(13667); assert.deepEqual(read(101673), [4]); assert.equal(code(41129, 13667), A.UNMET); own(13668, false); assert.deepEqual(read(101673, 101670), [0, 3]);
  days(3); for (const id of [13664, 13665, 13666]) own(id); days(4); own(13667); own(13668); assert.deepEqual(read(101670), [4]);
});
test('过完四关兑换阿克希亚，特性和第五技能先锁着；只给一次', t => {
  const { p, call, code, read } = setup(t); assert.equal(code(2901, A.EXCHANGE.reward, 1), A.UNMET); at(p, 4); assert.equal(code(2901, A.EXCHANGE.onekey, 1), A.UNMET, '没买券');
  const [r] = call(2901, A.EXCHANGE.reward, 1), pet = p.bag.find(x => x.id === PET); assert.equal(r.result || 0, 0); assert.ok(pet); assert.deepEqual(pet.locked, { trait: 1, fifth: 1 }); assert.equal(nums(r.body)[3], PET);
  assert.ok(!P.movesOf(pet).some(m => m.id === 32452)); assert.deepEqual(read(101669), [1]); assert.equal(code(2901, A.EXCHANGE.reward, 1), A.TAKEN);
});
test('能力提升：阿克希亚首发打三档，攒冰雪之心换三项', t => {
  const { p, call, code, read, own, days } = setup(t); assert.equal(code(41129, 13669), A.UNMET); at(p, 4); call(2901, A.EXCHANGE.reward, 1); assert.equal(code(41129, 13669), A.UNMET, '要放首发');
  p.bag.unshift(p.bag.pop()); p.bag[0].level = 100; for (const [id, low, high] of [[13669, 1, 2], [13670, 2, 4], [13671, 4, 6]]) { const before = p.items[HEART] || 0; assert.equal(own(id), 0); const got = p.items[HEART] - before; assert.ok(got >= low && got <= high); }
  assert.equal(code(41129, 13669), A.LIMIT); days(1); const before = p.items[HEART]; own(13669, false); assert.equal(p.items[HEART], before, '输了没有');
  p.items[HEART] = 14; assert.equal(code(42375, 19, 1), A.NO_ITEM); p.items[HEART] = 45;
  assert.equal(code(42375, 19, 1), 0); assert.ok(p.marks.some(m => m.id === 41353)); assert.deepEqual(read(101669), [3], '第一个按钮是刻印'); assert.equal(code(42375, 19, 1), A.TAKEN);
  assert.equal(code(42375, 19, 2), 0); assert.deepEqual(read(101669), [7]); assert.equal(code(42375, 19, 3), 0); assert.ok(P.movesOf(p.bag[0]).some(m => m.id === 32452)); assert.equal(p.bag[0].locked, undefined); assert.deepEqual(read(101669), [15]); assert.equal(p.items[HEART], 0);
  assert.ok(Marks.isMark(41353));
});
test('没买一键就发击败命令，回不符合条件', t => {
  const { code } = setup(t); for (const kind of [15, 17, 18]) assert.equal(code(42375, kind, 1), A.UNMET);
});
const battle = (pet, seed = 0) => { pet.hpUp = 100000; pet.hp = P.statsOf(pet)[0]; const foe = { pet: 3516, level: 100, hp: 100000, moves: [31526], coins: 0, exp: 0 }; return new Battle({ userId: 1, bag: [pet], enemy: Bosses.create(foe), boss: foe, random: () => seed }); };
test('特性“希”：受到的伤害逐回合多减，最多减半；锁着时没有', () => {
  const pet = P.create(PET, 100, 1), b = battle(pet), cut = []; for (let i = 0; i < 5; i++) { b.turn(P.movesOf(pet)[0].id); cut.push(b.me.eff.soul.soak); b.me.pet.hp = b.me.stats[0]; } assert.deepEqual(cut, [20, 30, 40, 50, 50]);
  const locked = P.create(PET, 100, 2, { locked: { trait: 1 } }); assert.equal(battle(locked).me.eff.soul, undefined);
});
test('千雪 祭挂上冰之祝福，下一回合起生效', () => {
  const pet = P.create(PET, 100, 1); P.learnFifth(pet); const b = battle(pet, 0.3); b.turn(32452); assert.equal(b.me.eff.obless.critOdds, 50); assert.equal(b.missing.size, 0);
});
