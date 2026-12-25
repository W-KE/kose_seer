'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const Abc = require('../src/abc.cjs'), MapFix = require('../src/map-fix.cjs'), { client } = require('../src/config.cjs'), file = path.join(client, MapFix.FILE);
const segments = dll => [...Abc.tags(Abc.open(dll).body)].filter(t => t.code === 82).map(t => t.data.subarray(t.data.indexOf(0, 4) + 1));
test('字节码工具：解析后原样拼回一字不差，变长整数与官方一致', () => {
  assert.deepEqual([0, 127, 128, 300, 2 ** 29].map(Abc.u30), [[0], [127], [128, 1], [172, 2], [128, 128, 128, 128, 2]]); const b = Buffer.from('abcdef'); assert.equal(Abc.splice(b, [[4, 5, Buffer.from('XY')], [1, 2, []]]).toString(), 'acdXYf');
});
test('HashMap 补丁：只动这一个类，改后仍能完整解析，跳转落在指令边界内', { skip: !fs.existsSync(file) }, () => {
  const raw = fs.readFileSync(file), before = segments(raw), after = segments(MapFix.fix(raw)); assert.equal(before.length, after.length);
  const changed = before.map((b, i) => b.equals(after[i]) ? -1 : i).filter(i => i >= 0); assert.equal(changed.length, 1); const a = Abc.parse(before[changed[0]]), z = Abc.parse(after[changed[0]]);
  assert.equal(z.names.at(-1).name, 'sort'); assert.deepEqual(z.names.slice(0, -1), a.names); const m = z.classes.find(c => c.name === 'HashMap').methods, code = n => { const x = z.bodies.get(m[n]); return after[changed[0]].subarray(x.start, x.end); };
  for (const n of ['getKeys', 'getValues', 'eachKey', 'eachValue', 'each2', 'some', 'filter']) { const c = code(n), at = c.indexOf(0x32) + 3, back = at + 4 + c.readIntLE(at + 1, 3); assert.equal(c[at], 0x11, n); assert.equal(c[back], 0x09, n); const go = c.subarray(0, back).lastIndexOf(0x10); assert.equal(c[go + 4 + c.readIntLE(go + 1, 3)] === 0x32 || c.readIntLE(go + 1, 3) > 0, true, n); }
});
test('格式对不上就报错，由服务端改发原文件', () => { assert.throws(() => MapFix.fix(Buffer.from('not a dll at all'))); });
