'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const Check = require('../src/archive-check.cjs'), { archive, client, generated } = require('../src/config.cjs'), there = fs.existsSync(path.join(client, 'Client.swf'));
const folder = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-archive-')); t.after(() => fs.rmSync(d, { recursive: true })); return d; };
test('核对归档：缺的和内容不同的都报出来，对得上的不报', t => {
  const d = folder(t); fs.writeFileSync(path.join(d, 'a'), '1'); fs.writeFileSync(path.join(d, 'b'), '2'); const key = { a: Check.sha('1'), b: Check.sha('旧'), c: Check.sha('3') };
  assert.deepEqual(Check.problems(d, { key }), [{ file: 'b', why: '内容不同' }, { file: 'c', why: '找不到' }]);
  assert.equal(Check.report('标题', [], '怎么办'), ''); assert.match(Check.report('标题', Check.problems(d, { key }), '怎么办'), /标题\n  内容不同：b\n  找不到：c\n怎么办/);
});
test('试打补丁：打不上的报出原因，打得上的留下改好的内容', t => {
  const d = folder(t), done = {}; fs.writeFileSync(path.join(d, 'x'), 'x'); fs.writeFileSync(path.join(d, 'y'), 'y');
  const bad = Check.unpatched(d, { PATCHES: { '/x': b => b + '!', '/y': () => { throw new Error('与预期不同'); }, '/z': b => b }, source: f => f === '/z' ? '/x' : f }, done);
  assert.deepEqual(bad, [{ file: '/y', why: '与预期不同' }]); assert.equal(String(done['/x']), 'x!'); assert.equal(String(done['/z']), 'x');
});
test('导出数据的标记：没有标记、归档版本变了，都要重新导出', t => {
  const d = folder(t), lock = { key: { a: '1' } }; assert.equal(Check.fresh(d, lock), false); Check.stamp(d, lock); assert.equal(Check.fresh(d, lock), true); assert.equal(Check.fresh(d, { key: { a: '2' } }), false);
});
test('现在的归档与 data/archive.json 一致，补丁全部打得上', { skip: !there }, () => {
  assert.deepEqual(Check.problems(archive), []); const patches = require('../src/patches.cjs'); assert.deepEqual(Check.unpatched(client, patches), []);
  for (const f of Object.keys(patches.PATCHES)) assert.ok(Check.load().key['client' + patches.source(f)], f + ' 没有记在 data/archive.json 里');
});
test('导出数据读到的归档文件都记在 data/archive.json 里', { skip: !there }, t => {
  const real = fs.readFileSync, root = path.resolve(archive) + path.sep, seen = new Set(); t.mock.method(console, 'log', () => {});
  t.mock.method(fs, 'readFileSync', (f, ...a) => { const p = path.resolve(String(f)); if (p.startsWith(root)) seen.add(p.slice(root.length).replaceAll('\\', '/')); return real(f, ...a); }); const written = []; t.mock.method(fs, 'writeFileSync', f => { written.push(path.resolve(f)); });
  require('../tools/export-data.cjs').run(); assert.ok(seen.size > 30 && written.every(f => f.startsWith(path.resolve(generated)))); assert.deepEqual([...seen].filter(f => !Check.load().key[f]), []);
});
