'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { Session } = require('../src/game.cjs'), { Store } = require('../src/store.cjs'), P = require('../src/pets.cjs'), TrainDoor = require('../src/train-door.cjs'), Hatch = require('../src/hatch.cjs'), Gate = require('../src/gate-fix.cjs'), { Open } = Gate, Config = require('../src/config-fix.cjs'), O = require('../tools/obtainable.cjs');
const Rule = TrainDoor.Rule, { UNMET, NO_PET } = TrainDoor;
const nums = b => Array.from({ length: b.length >> 2 }, (_, i) => b.readUInt32BE(i * 4));
function setup(t, map = 503) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-train-door-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  const sent = [], s = new Session({ store: new Store(dir), log() {}, send: (cmd, u, result, body) => sent.push({ cmd, result, body }) }), p = s.player; p.bag = [P.create(2739, 100, 1)]; p.map = map;
  const call = (cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); sent.length = 0; s.handle({ cmd, body: b }); return [...sent]; };
  const reply = (...v) => call(...v).find(m => m.cmd === v[0]);
  const finish = won => { const b = s.battle; assert.ok(b, '没有对战'); if (won) { b.foe.pet.hp = 0; b.team.length = 0; b.over = 'win'; } else { b.me.pets.forEach(x => { x.hp = 0; }); b.over = 'lose'; } s.endBattle(won ? p.id : 0, 0, won); };
  return { s, p, call, reply, finish };
}
function playGate(x, type, mode, mystery = false) {
  assert.equal(x.reply(9101, type, mode).result, 0);
  for (let layer = 1; layer <= 10; layer++) {
    if (mystery && layer <= 9) { const n = nums(x.reply(4460).body)[0]; assert.ok(n >= 1 && n <= 14, '迷之门属性 ' + n); }
    const r = x.reply(9102); assert.equal(r.result, 0, `第 ${layer} 层开打`); assert.ok(x.s.battle, `第 ${layer} 层没有开战`); x.finish(true);
  }
}
test('十六扇门都有十层、守关首领、精元和自定出处', () => {
  assert.equal(Rule.gates.length, 16); assert.deepEqual(Rule.gates.map(g => g.type), Array.from({ length: 16 }, (_, i) => i + 1));
  for (const g of Rule.gates) {
    assert.ok(P.pets[g.pet] && P.pets[g.boss], g.name);
    assert.ok(!P.pets[g.pet].from, g.name + ' 奖励精灵要是最初形态'); let cur = g.boss; while (P.pets[cur].from) cur = P.pets[cur].from; assert.equal(cur, g.pet, g.name + ' 首领要是这条线的最终形态');
    assert.ok(Hatch.essences[g.essence] && Hatch.essences[g.essence].pet === g.pet, g.name + ' 的精元');
    assert.equal(typeof g.source, 'string'); assert.ok(g.source.length > 0, g.name); assert.ok(Array.isArray(g.own.normal) && Array.isArray(g.own.hero), g.name);
    for (const mode of ['normal', 'hero']) {
      assert.equal(g[mode].length, 10, g.name + '/' + mode);
      g[mode].forEach((layer, i) => {
        const count = i < 6 ? 1 : 2; assert.equal(layer.foes.length, count, `${g.name}/${mode} 第 ${i + 1} 层对手数`);
        for (const f of layer.foes) { assert.ok(P.pets[f.pet], `${g.name}/${mode} 第 ${i + 1} 层精灵 ${f.pet}`); assert.ok(f.level >= 1 && f.level <= 100); if (mode === 'hero') assert.equal(f.level, 100); }
      });
      assert.ok(g[mode][9].foes.some(f => f.pet === g.boss), `${g.name}/${mode} 第 10 层要有首领`);
    }
  }
  const M = Rule.mystery; assert.equal(M.essence, 400421); assert.equal(Hatch.essences[M.essence].pet, M.pet); assert.deepEqual(M.final.foes.map(f => [f.pet, f.hp]), [[1171, 2000], [1383, 3000]]);
  assert.deepEqual(Rule.gates[11].hero[9].foes.map(f => [f.pet, f.hp]), [[804, 1800], [1149, 1800]]);
  assert.deepEqual(Rule.gates[2].hero[9].foes.map(f => f.pet), [312, 1008]);
  assert.deepEqual(Rule.gates[0].hero[9].foes.map(f => f.pet), [811, 983]);
  assert.deepEqual(Rule.gates[12].hero[9].foes.map(f => f.pet), [432, 1171]);
});
test('9101/9102：不在作战实验室不给进，勇者先通普通，胜了才进下一层，首胜得精元', t => {
  const x = setup(t, 1); assert.equal(x.reply(9101, 3, 0).result, UNMET); assert.equal(x.s.trainDoor, undefined);
  x.p.map = 503; assert.equal(x.reply(9101, 99, 0).result, UNMET); assert.equal(x.reply(9101, 3, 1).result, UNMET, '没通普通不能进勇者');
  assert.equal(x.reply(9106).body.length, 4); assert.deepEqual(nums(x.reply(9106).body), [0]);
  const g = Rule.gates[2]; // 超能
  assert.equal(x.reply(9101, 3, 0).result, 0);
  assert.equal(x.reply(9102).result, 0); assert.equal(x.s.battle.foe.pet.id, g.normal[0].foes[0].pet); assert.equal(x.s.battle.foe.pet.level, g.normal[0].foes[0].level);
  x.finish(false); x.p.bag.forEach(P.heal); assert.equal(x.s.trainDoor.layer, 1, '输了留在这一层');
  assert.equal(x.reply(9102).result, 0); assert.equal(x.s.battle.foe.pet.id, g.normal[0].foes[0].pet); x.finish(true); assert.equal(x.s.trainDoor.layer, 2, '赢了一层进下一层');
  for (let layer = 2; layer <= 10; layer++) {
    assert.equal(x.reply(9102).result, 0); const spec = g.normal[layer - 1]; assert.equal(x.s.battle.foe.pet.id, spec.foes[0].pet); assert.deepEqual(x.s.battle.team.map(v => v.enemy.id), spec.foes.slice(1).map(f => f.pet));
    x.finish(true); if (layer < 10) assert.equal(x.s.trainDoor.layer, layer + 1);
  }
  assert.equal(x.s.trainDoor.done, true); assert.equal(x.p.items[g.essence], 1); assert.equal(x.s.trainDoor.type, 3);
  assert.equal(x.reply(9102).result, UNMET, '通关后这一趟不能再开打');
  assert.deepEqual(nums(x.reply(9106).body), [1 << 4], '超能普通勋章是第 3 门偶数位');
  assert.equal(x.reply(9103).result, 0); assert.equal(x.s.trainDoor, null);
  assert.equal(x.reply(9101, 3, 1).result, 0, '通了普通可以进勇者');
  for (let layer = 1; layer <= 10; layer++) { assert.equal(x.reply(9102).result, 0); if (layer === 10) assert.deepEqual(x.s.battle.team.map(v => v.enemy.id), [1008]); x.finish(true); }
  assert.equal(x.p.items[g.essence], 1, '勇者再通不再给精元'); assert.deepEqual(nums(x.reply(9106).body), [(1 << 4) | (1 << 5)]);
});
test('中途离开要从头开始；没有可出战精灵不给开打；新地图会清掉本次进度', t => {
  const x = setup(t); assert.equal(x.reply(9102).result, UNMET, '没进门不给开打');
  assert.equal(x.reply(9101, 1, 0).result, 0); assert.equal(x.reply(9102).result, 0); x.finish(true); assert.equal(x.s.trainDoor.layer, 2);
  x.p.bag.forEach(p => { p.hp = 0; }); assert.equal(x.reply(9102).result, NO_PET); x.p.bag.forEach(P.heal);
  assert.equal(x.reply(9103).result, 0); assert.equal(x.reply(9102).result, UNMET);
  assert.equal(x.reply(9101, 1, 0).result, 0); assert.equal(x.s.trainDoor.layer, 1);
  x.call(2001, 0, 1147, 480, 300); assert.equal(x.s.trainDoor, null); assert.equal(x.reply(9102).result, UNMET);
});
test('9104/9105 接待室任务回包，9106 各位对应', t => {
  const x = setup(t); assert.deepEqual(nums(x.reply(9104, 1).body), [0, 0, 0]); assert.equal(x.reply(9105, 1, 1).result, 0);
  x.p.trainDoor = { normal: 0b101, hero: 0b10, essence: 0, mystery: 0 }; assert.deepEqual(nums(x.reply(9106).body), [(1 << 0) | (1 << 4) | (1 << 3)]);
  x.p.trainDoor = { normal: 1 << 14, hero: 1 << 15, essence: 0, mystery: 0 }; assert.deepEqual(nums(x.reply(9106).body), [((1 << 28) | (1 << 31)) >>> 0]);
});
test('打通三扇门拿到精元并孵出精灵；普通打通的 20 只都变成能得到', t => {
  const x = setup(t);
  for (const type of [3, 10, 13]) playGate(x, type, 0);
  for (const [type, pet] of [[3, 1007], [10, 1126], [13, 1170]]) {
    const g = Rule.gates.find(v => v.type === type); assert.equal(x.p.items[g.essence], 1);
    assert.equal(Hatch.put(x.p, g.essence, 1), 0); x.p.hatch[1].end = 0; const got = Hatch.take(x.p, 1, () => 123456); assert.equal(got.code, 0); assert.equal(got.pet.id, pet); assert.ok(x.p.storage.some(p => p.id === pet));
  }
  const o = O.obtainable();
  for (const id of [1007, 1008, 1050, 1051, 1082, 1083, 1098, 1099, 1110, 1111, 1126, 1127, 1137, 1138, 1170, 1171, 1207, 1208, 1382, 1383]) assert.ok(o.pets.has(id), '应该能得到 ' + id);
  assert.equal(o.pets.get(1007).how, 'BOSS'); assert.match(o.pets.get(1007).note, /训练师之门超能系擂主/); assert.ok(o.pets.has(1993) && o.pets.has(2122) && o.pets.has(983));
});
test('迷之门要十四扇单属性门普通全通；前九层随机属性，十层林克鼠+弗洛斯，精元只给一次', t => {
  const x = setup(t); assert.equal(x.reply(9101, 100, 0).result, UNMET);
  x.p.trainDoor = { normal: (1 << 14) - 1, hero: 0, essence: 0, mystery: 0 };
  assert.equal(x.reply(9101, 100, 0).result, 0);
  for (let layer = 1; layer <= 9; layer++) {
    const type = nums(x.reply(4460).body)[0]; assert.ok(type >= 1 && type <= 14); assert.equal(x.s.trainDoor.type, type);
    assert.equal(x.reply(9102).result, 0); const spec = Rule.gates.find(g => g.type === type).hero[layer - 1]; assert.equal(x.s.battle.foe.pet.id, spec.foes[0].pet); x.finish(true);
  }
  assert.equal(x.reply(4460).result, 0, '第十层也可以查询');
  assert.equal(x.reply(9102).result, 0); assert.deepEqual([x.s.battle.foe.pet.id, x.s.battle.foe.stats[0]], [1171, 2000]); assert.deepEqual(x.s.battle.team.map(v => [v.enemy.id, v.hp]), [[1383, 3000]]); x.finish(true);
  assert.equal(x.p.items[400421], 1); assert.equal(x.p.trainDoor.mystery, 1);
  assert.equal(x.reply(9103).result, 0); assert.equal(x.reply(9101, 100, 0).result, 0);
  for (let layer = 1; layer <= 10; layer++) { if (layer <= 9) x.reply(4460); assert.equal(x.reply(9102).result, 0); x.finish(true); }
  assert.equal(x.p.items[400421], 1, '迷之门精元只给一次');
});
function readZipEntry(zip, wanted) {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06')); assert.ok(end >= 0, '不是 ZIP'); const count = zip.readUInt16LE(end + 10); let p = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) { const n = zip.readUInt16LE(p + 28), size = 46 + n + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32), name = zip.subarray(p + 46, p + 46 + n).toString(), local = zip.readUInt32LE(p + 42), from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28), comp = zip.readUInt16LE(p + 10); const data = zip.subarray(from, from + zip.readUInt32LE(p + 20)); if (name === wanted) return (comp ? zlib.inflateRawSync(data) : data).toString('utf8'); p += size; }
  return null;
}
test('入口：地图 503 放行、场景提示拿掉、原版装置保留，HUD 加绝版地图与任务面板图标，不在地图上补图标', { skip: !fs.existsSync(path.join(require('../src/config.cjs').client, 'dll')) }, () => {
  assert.ok(Open.maps.includes(503)); assert.ok(Open.scenes.includes(503)); assert.ok(Open.panels.includes('TrainDoorEnterPanel'), 'TrainDoorEnterPanel 在 ModulesToRemoveXMLInfo 的已结束名单里，要放行');
  const xml = '<map id="102" replaceMapId="1147"/><map id="503" name="作战实验室" replaceMapId="1147"/><map id="110" name="暗黑武斗场" replaceMapId="1147"/>'; assert.equal(Gate.mapXml(xml), '<map id="102" replaceMapId="1147"/><map id="503" name="作战实验室"/><map id="110" name="暗黑武斗场"/>');
  const dir = path.join(require('../src/config.cjs').client); const raw = fs.readFileSync(path.join(dir, Config.FILE.replace(/^\//, ''))), fixed = Config.fix(raw), before = readZipEntry(raw, Config.ENTRY), after = readZipEntry(fixed, Config.ENTRY);
  assert.ok(before.includes('texingqianghuamianban" x="280"') && before.includes('mecha_ares_alliance_training" x="227"'));
  assert.ok(!after.includes('trainDoorEntry') && !after.includes('darkArenaGate'), '绝版地图入口统一走面板，不再往地图上补图标');
  const iconsBefore = readZipEntry(raw, Config.ICON_ENTRY), iconsAfter = readZipEntry(fixed, Config.ICON_ENTRY);
  assert.ok(!iconsBefore.includes('LegacyMapsTaskMainPanel')); assert.ok(iconsAfter.includes('ui="TanSuoZhiNan_icon" tips="绝版地图与任务"')); assert.ok(iconsAfter.includes('mouseClickFunc="app:LegacyMapsTaskMainPanel"'));
  assert.ok(fs.existsSync(path.join(dir, 'resource/uiIcon/TanSuoZhiNan_icon.swf')), '图标素材在归档里');
  assert.ok(!Object.keys(Config.ALIASES).some(k => k.includes('trainDoorEntry') || k.includes('darkArenaGate')));
  const Legacy = require('../src/legacy-panel.cjs'), swf = Legacy.swf(); assert.ok(swf.length > 1000 && zlib.inflateSync(swf.subarray(8)).includes(Buffer.from('LegacyMapsTaskMainPanel')));
  const legacy = JSON.parse(Legacy.json()); const maps = legacy.sections.flatMap(s => s.items).filter(i => i.map != null).map(i => i.map); assert.ok(maps.includes(503) && maps.includes(110));
  const Abc = require('../src/abc.cjs'), rawCore = fs.readFileSync(path.join(dir, 'dll/RobotCoreDLL.swf')), bodyText = s => [...Abc.tags(Abc.open(s).body)].filter(t => t.code === 87 || t.code === 82).map(t => t.data.toString('utf8')).join('\n');
  assert.ok(/name="door_1" hit="comp_1" fun="onTrainDoor"/.test(bodyText(rawCore))); assert.ok(/fun="onTrainDoor"\s+des="训练师之门"/.test(bodyText(rawCore))); assert.ok(bodyText(rawCore).includes('moduleName="app/TrainDoorEnterPanel"'));
  assert.ok(!bodyText(Gate.panels(rawCore)).includes('moduleName="app/TrainDoorEnterPanel"'), '放行后 503 原版 onTrainDoor 打开面板不会再被“活动已结束”拦下');
  const mapXml = s => [...Abc.tags(Abc.open(s).body)].filter(t => t.code === 87 && t.data.includes('<map id="503"') && t.data.includes('replaceMapId')).map(t => t.data.toString('utf8', 6)).join('\n');
  assert.ok(mapXml(rawCore).includes('replaceMapId')); assert.ok(!mapXml(Gate.maps(rawCore)).includes('<map id="503" name="作战实验室" x="480" y="405" super="102" sound="BGM_002" replaceMapId')); assert.ok(mapXml(Gate.maps(rawCore)).includes('replaceMapId="1147"'), '别的地图重定向不动');
});
test('场景补丁把 503 的“已消失在时空中”提示也拿掉', { skip: !fs.existsSync(path.join(require('../src/config.cjs').client, 'dll')) }, () => {
  const Abc = require('../src/abc.cjs'), raw = fs.readFileSync(path.join(require('../src/config.cjs').client, 'dll/RobotAppDLL.swf')), calls = buf => { const out = {}; for (const t of Abc.tags(Abc.open(buf).body)) { if (t.code !== 82) continue; let q = 4; while (t.data[q++]); const data = t.data.subarray(q), abc = Abc.parse(data), at = abc.strings.findIndex(v => v?.startsWith('精灵太空站已消失')); if (at < 0) continue; for (const c of abc.classes) { const m = abc.bodies.get(c.methods.init); if (/^MapProcess_/.test(c.name) && m && data.subarray(m.start, m.end).includes(Buffer.from([0x2c, ...Abc.u30(at)]))) out[c.name] = 1; } } return Object.keys(out); };
  const before = calls(raw), after = calls(Gate.scenes(raw)); assert.ok(before.includes('MapProcess_503') && before.includes('MapProcess_110') && before.includes('MapProcess_10030')); assert.deepEqual(before.filter(n => !after.includes(n)).sort(), ['MapProcess_10030', 'MapProcess_110', 'MapProcess_503']);
});
