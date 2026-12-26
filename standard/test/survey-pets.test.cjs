'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { archive } = require('../src/config.cjs'), there = fs.existsSync(path.join(archive, 'client'));
const O = require('../tools/obtainable.cjs'), SRC = path.join(__dirname, '../src');
test('会造出或改变精灵的源文件都核对过', () => {
  const givers = fs.readdirSync(SRC).filter(f => f.endsWith('.cjs') && f !== 'pets.cjs' && /\bP\.create\(|\btransform\(/.test(fs.readFileSync(path.join(SRC, f), 'utf8'))).map(f => f.slice(0, -4));
  assert.deepEqual(givers.filter(f => !O.CHECKED.includes(f)), [], '有新的发放点，请补进 tools/obtainable.cjs');
});
test('现在能得到的：各种途径都推得到，断掉的推不到', { skip: !there }, () => {
  const { pets, R } = O.obtainable(), how = id => pets.get(id)?.how;
  assert.equal(how(10), '野外'); assert.equal(how(48), 'BOSS'); assert.equal(how(50), '进化'); assert.equal(how(301), '融合'); assert.equal(how(2189), '超进化'); assert.equal(how(2739), '精灵王试炼'); assert.equal(how(2845), '新手剧情');
  assert.ok(pets.has(1), '收集计划第一组凑得齐'); assert.ok(pets.has(669), '第四组凑不齐，但图鉴等级奖励也给'); assert.ok(!pets.has(83), '依依是 BOSS，捉不到也没有精元'); assert.equal(how(167), 'BOSS');
  for (const [id, h] of pets) if (h.via) assert.ok(pets.has(h.via), `${id} 的来源也要能得到`); assert.equal([...pets.keys()].filter(id => !R.book.pets.includes(id)).length, 0);
});
test('去掉一处来源，后面的就断了；补上一只，后面的跟着有', { skip: !there }, () => {
  const R = O.load(), cut = O.obtainable({ ...R, bosses: R.bosses.filter(b => b.name !== '阿克希亚') }); assert.ok(!cut.pets.has(48) && !cut.pets.has(50)); const back = cut.unlock(48); assert.ok(back.has(48) && back.has(49) && back.has(50));
  const dark = O.obtainable({ ...R, dark: [] }); assert.ok(!dark.pets.has(167) && !dark.pets.has(170)); assert.deepEqual([...dark.unlock([167, 170])].sort((a, b) => a - b), [167, 168, 169, 170, 171]);
});
test('因子要攒得够才算', { skip: !there }, () => {
  const R = O.load(), item = Object.keys(R.Spet.factors).find(i => !R.Spet.factors[i].need && !O.obtainable(R).pets.has(R.Spet.factors[i].pet)), f = R.Spet.factors[item], line = n => ({ ...R, Newcomer: { gifts: { 1: { items: [[+item, n]] } } } });
  assert.ok(!O.obtainable(line(f.cost - 1)).pets.has(f.pet)); assert.ok(O.obtainable(line(f.cost)).pets.has(f.pet));
});
test('官方来源的归类，和文档标记', { skip: !there }, () => {
  const S = require('../tools/survey-pets.cjs'), event = (kind, panel, pets) => ({ kind, panel, pets, name: panel, effort: 1 }), s = S.survey([event('solo', 'A', [1000]), event('sale', 'B', [1001 - 1, 95]), event('notice', 'FinalActivityPanel', [2607])]), of = id => s.list.find(r => r.id === id);
  assert.deepEqual(of(1000).kinds, ['活动', '付费']); assert.equal(of(95).kind, '付费'); assert.equal(of(96).kind, '付费'); assert.ok(of(96).inherited); assert.equal(of(2607).clues.some(c => c.why.includes('FinalActivityPanel')), false); assert.equal(of(167).kind, 'BOSS'); assert.equal(of(167).egg, 400109); assert.equal(of(10).kind, '野外');
  assert.ok(s.foes.includes(15020)); assert.equal(s.list.length + s.foes.length, Object.keys(s.O.R.P.pets).length); assert.ok(S.sources(s).find(r => r.id === 1000).supers.includes(2710));
  assert.equal(S.fill('a<!-- 甲开始 -->旧<!-- 甲结束 -->b', { 甲: '新' }), 'a<!-- 甲开始 -->\n新\n<!-- 甲结束 -->b'); assert.throws(() => S.fill('', { 甲: '' }), /标记/);
});
