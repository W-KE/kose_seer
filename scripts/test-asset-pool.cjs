'use strict';
// 素材文件池和网页接口，用临时目录，不需要归档。用法: node --test scripts/test-asset-pool.cjs
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), P = require('./asset-pool/pool.cjs'), { create } = require('./asset-pool/serve.cjs');
const A = 'demo/2026-10-11_0900', B = 'demo/2026-10-12_2100';
function setup(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-pool-')); t.after(() => fs.rmSync(d, { recursive: true })); const put = (r, o) => { for (const [f, v] of Object.entries(o)) { const p = path.join(d, r, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } return path.join(d, r); };
  return { d, pool: path.join(d, 'pool'), put, old: put('old', { 'client/Map/1.swf': '地图旧', 'client/a.swf': '同', 'client/b.swf': '同', '_archive/log.txt': '记录' }), now: put('now', { 'client/Map/1.swf': '地图新', 'client/a.swf': '同' }) };
}
const files = r => Object.fromEntries(fs.readdirSync(r, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => { const p = path.join(e.parentPath, e.name); return [path.relative(r, p).replaceAll('\\', '/'), fs.readFileSync(p, 'utf8')]; }));
test('同样的内容只存一份，每个版本都能原样还原', async t => {
  for (const link of [false, true]) {
    const { d, pool, old, now } = setup(t); assert.deepEqual([(await P.add(pool, A, old, link)).fresh > 2, (await P.add(pool, B, now, link)).fresh], [true, 1]); assert.equal((await P.verify(pool, undefined, true)).objects, 4);
    for (const [n, from] of [[A, old], [B, now]]) { const to = path.join(d, 'out', path.basename(n)); assert.deepEqual((await P.rebuild(pool, n, to, link)).bad, []); assert.deepEqual(files(to), files(from)); }
    await assert.rejects(P.rebuild(pool, A, old), /空的/);
  }
});
test('归档的记录文件不和池子共用一份，改了不影响池子', async t => { const { pool, old } = setup(t); await P.add(pool, A, old, true); fs.writeFileSync(path.join(old, '_archive/log.txt'), '改过了'); assert.deepEqual((await P.verify(pool, [A], true)).bad, []); });
test('同名版本不能换内容，重复入池没有影响', async t => { const { pool, old, now } = setup(t); await P.add(pool, A, old); assert.equal((await P.add(pool, A, old)).fresh, 0); await assert.rejects(P.add(pool, A, now), /已经有列表/); assert.deepEqual(P.lists(pool), [A]); await P.add(pool, A + '_补2027-01-10_1530', now); });
test('版本名和列表里的路径都要合规', async t => {
  const { pool, old } = setup(t); for (const n of ['demo/r1', 'demo/2026-10-11', '../x/2026-10-11_0900', '']) await assert.rejects(P.add(pool, n, old), /版本写成/); const h = 'a'.repeat(64);
  for (const p of ['../x', 'a/../../x', '/etc/x', 'C:/x', 'a\\b']) assert.throws(() => P.parse(`${p}\t1\t${h}`), /第 1 行/); assert.equal(P.parse(`a/b c.swf\t1\t${h}\r\n`)[0].file, 'a/b c.swf');
});
test('按列表从旧目录补文件：两种目录都认，内容不对的不收', async t => {
  for (const link of [false, true]) {
    const { d, pool, old, put } = setup(t); await P.add(pool, A, old); const empty = path.join(d, `p-${link}`), list = `lists/${A}.tsv`; fs.cpSync(path.join(pool, list), path.join(empty, list));
    const cache = put(`cache-${link}`, { 'Map/1.swf': '地图坏', 'b.swf': '同' }); assert.deepEqual(await P.fill(empty, A, cache, link), { filled: 1, missing: 2, bytes: 15 }); assert.deepEqual((await P.fill(empty, A, old, link)), { filled: 2, missing: 0, bytes: 0 }); assert.deepEqual((await P.verify(empty, undefined, true)).bad, []);
  }
});
test('缺了、坏了的都能查出来', async t => {
  const { pool, now } = setup(t); await P.add(pool, B, now); const [x, y] = P.read(pool, B); fs.writeFileSync(P.object(pool, x.hash), Buffer.alloc(x.size)); fs.rmSync(P.object(pool, y.hash));
  assert.deepEqual((await P.verify(pool)).bad.map(b => b.why), ['找不到']); assert.deepEqual((await P.verify(pool, undefined, true)).bad.map(b => b.why).sort(), ['内容不同', '找不到'].sort());
});
test('清理只删没有列表用到的，默认只列出来', async t => {
  const { pool, old, now } = setup(t); await P.add(pool, A, old); await P.add(pool, B, now); assert.equal(P.gc(pool).idle.length, 0); fs.rmSync(path.join(pool, 'lists', A + '.tsv')); assert.equal(P.gc(pool).idle.length, 2); assert.equal(P.gc(pool, true).idle.length, 2); assert.equal(P.gc(pool).idle.length, 0);
  assert.deepEqual((await P.verify(pool, undefined, true)).bad, []); fs.rmSync(path.join(pool, 'lists'), { recursive: true }); assert.throws(() => P.gc(pool, true), /不删/);
});
test('网页接口：按版本取到各自的内容，可以永久缓存，别的都拒绝', async t => {
  const { pool, old, now } = setup(t); await P.add(pool, A, old); await P.add(pool, B, now); const s = create(pool); await new Promise(ok => s.listen(0, '127.0.0.1', ok)); t.after(() => { s.closeAllConnections(); s.close(); }); const get = (p, o) => fetch(`http://127.0.0.1:${s.address().port}${p}`, o);
  assert.equal(await (await get(`/${A}/Map/1.swf`)).text(), '地图旧'); const r = await get(`/${B}/map/1.SWF`); assert.equal(await r.text(), '地图新'); assert.equal(r.headers.get('content-type'), 'application/x-shockwave-flash'); assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal((await get(`/${B}/map/1.swf`, { headers: { 'If-None-Match': r.headers.get('etag') } })).status, 304); assert.equal(await (await get(`/${A}/_archive/log.txt`)).text(), '记录'); const h = P.read(pool, B)[0].hash; assert.equal(await (await get(`/objects/${h.slice(0, 2)}/${h}`)).text(), '地图新');
  assert.deepEqual(await (await get('/lists/')).json(), [A, B]); assert.equal(P.parse(await (await get(`/lists/${B}.tsv`)).text()).length, 2); const head = await get(`/${A}/a.swf`, { method: 'HEAD' }); assert.equal(head.headers.get('content-length'), '3');
  assert.match(await (await get('/reports/')).text(), /还没有记录/); fs.mkdirSync(path.join(pool, 'reports/demo'), { recursive: true }); fs.writeFileSync(path.join(pool, 'reports', B + '.md'), '# 改了什么'); assert.match(await (await get('/reports/')).text(), new RegExp(`href="/reports/${B}.md"`)); assert.equal(await (await get(`/reports/${B}.md`)).text(), '# 改了什么');
  for (const p of ['/reports/demo/..%2f..%2flists.md', '/reports/demo/none.md', `/${B}/b.swf`, '/demo/2020-01-01_0000/a.swf', `/${A}/..%2f..%2flists`, '/lists/..%2fx.tsv', '/objects/aa/' + 'b'.repeat(64)]) assert.equal((await get(p)).status, 404, p); assert.equal((await get('/%zz')).status, 400); assert.equal((await get('/lists/', { method: 'POST' })).status, 405);
});
