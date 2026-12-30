'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { client } = require('../src/config.cjs'), Fix = require('../src/config-fix.cjs'), Blank = require('../src/blank-clip.cjs'), Abc = require('../src/abc.cjs');
/** 按目录区逐个解开，返回 名字 → 内容。 */
function unzip(b) {
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06')), out = new Map(); let p = b.readUInt32LE(end + 16);
  for (let i = b.readUInt16LE(end + 10); i--;) { const n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42); assert.equal(b.toString('latin1', at, at + 4), 'PK\x03\x04'); const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(from, from + b.readUInt32LE(p + 20)), v = b.readUInt16LE(p + 10) ? zlib.inflateRawSync(d) : d; assert.equal(v.length, b.readUInt32LE(p + 24)); out.set(b.toString('utf8', p + 46, p + 46 + n), v); p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32); }
  assert.equal(p, end); return out;
}
test('场景配置：“三主宠进阶”改成打开官方的三主宠面板，补五个新图标和太空站的两个入口，HUD 补绝版地图与任务，别的文件和别的图标一字不差', () => {
  const raw = fs.readFileSync(path.join(client, Fix.FILE)), old = unzip(raw), now = unzip(Fix.fix(raw)); assert.deepEqual([...now.keys()], [...old.keys()]);
  for (const [name, v] of old) if (name !== Fix.ENTRY && name !== Fix.ICON_ENTRY) assert.ok(v.equals(now.get(name)), name);
  const lines = m => m.get(Fix.ENTRY).toString('utf8').split('\n'), before = lines(old), added = [...Object.keys(Fix.ALIASES).map(f => path.basename(f, '.swf')), 'careerTaskBtn'], rest = lines(now).filter(l => !added.some(n => l.includes(`name="${n}"`))), changed = rest.filter((l, i) => l !== before[i]); assert.equal(rest.length, before.length); assert.equal(lines(now).length, before.length + added.length * 2);
  assert.equal(changed.length, 2); for (const l of changed) assert.match(l, /name="(threePetUpgrade|ThreePetRedoBtn)".*type="module">app\/ThreePetRedoPanel</); assert.ok(fs.existsSync(path.join(client, 'module/com/robot/module/app/ThreePetRedoPanel.swf')));
  const icons = m => m.get(Fix.ICON_ENTRY).toString('utf8').split(/\r?\n/), iconsBefore = icons(old), iconsAfter = icons(now), extra = iconsAfter.filter(l => !iconsBefore.includes(l));
  assert.equal(iconsAfter.length, iconsBefore.length + 1); assert.equal(extra.length, 1); assert.match(extra[0], /ui="TanSuoZhiNan_icon" tips="绝版地图与任务".*mouseClickFunc="app:LegacyMapsTaskMainPanel"/); assert.ok(iconsBefore.every(l => iconsAfter.includes(l)));
});
test('任务档案缺的页图：长度对得上，导出 item 类，字节码能完整解析，里面有 party 和 tab', () => {
  const b = Blank.build(), tags = [...Abc.tags(b.subarray(8))]; assert.equal(b.readUInt32LE(4), b.length); assert.equal(tags.at(-1).code, 0);
  const code = Abc.parse(tags.find(t => t.code === 82).data.subarray(5)); assert.deepEqual(code.classes.map(c => c.name), ['item']); const last = tags.filter(t => t.code === 39).at(-1).data; for (const n of ['party', 'tab']) assert.ok(last.includes(Buffer.from(n + '\0')));
  assert.ok(!fs.existsSync(path.join(client, Blank.FILE)));
});
