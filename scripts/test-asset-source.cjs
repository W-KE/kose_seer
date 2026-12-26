'use strict';
// 怀旧版从哪里取素材：默认地址、ASSET_POOL 素材池、校验和出错。不联网。用法: node --test scripts/test-asset-source.cjs
const test = require('node:test'), assert = require('node:assert'), crypto = require('node:crypto'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const client = path.join(__dirname, '../deploy/baseline/client'), commit = /const commit = '([0-9a-f]{40})'/.exec(fs.readFileSync(path.join(client, 'asset-cache.cjs'), 'utf8'))[1], NAME = 'resource/map/中 1.swf', BODY = Buffer.from('素材内容');
async function setup(t, env, reply = BODY) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-source-')), asked = [], server = http.createServer((q, s) => { asked.push(decodeURIComponent(q.url)); if (reply === 404) { s.writeHead(404); s.end(); } else s.end(reply); }); await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(root, { recursive: true }); delete process.env.ASSET_POOL; delete process.env.ASSET_BASE; });
  fs.copyFileSync(path.join(client, 'asset-cache.cjs'), path.join(root, 'asset-cache.cjs')); fs.writeFileSync(path.join(root, 'download-manifest.json'), '{}');
  fs.writeFileSync(path.join(root, 'resource-tree.json'), JSON.stringify({ sha: commit, tree: [{ path: 'gameres/root/' + NAME, type: 'blob', size: BODY.length, sha: crypto.createHash('sha1').update(`blob ${BODY.length}\0`).update(BODY).digest('hex') }] }));
  for (const [k, v] of Object.entries(env)) process.env[k] = v.replace('HOST', `http://127.0.0.1:${server.address().port}`); t.mock.method(console, 'log', () => {}); return { root, asked, load: () => require(path.join(root, 'asset-cache.cjs')) };
}
test('没有设置素材池：照旧按提交号从仓库地址取', async t => { const { asked, load } = await setup(t, { ASSET_BASE: 'HOST/' }); assert.deepEqual(fs.readFileSync(await load()(NAME)), BODY); assert.deepEqual(asked, [`/${commit}/gameres/root/${NAME}`]); });
test('设置了素材池：只从池子取，优先于 ASSET_BASE', async t => { const { asked, load } = await setup(t, { ASSET_POOL: 'HOST/reseer/2026-01-20_1207/', ASSET_BASE: 'http://127.0.0.1:1' }); assert.deepEqual(fs.readFileSync(await load()(NAME)), BODY); assert.deepEqual(asked, [`/reseer/2026-01-20_1207/${NAME}`]); });
test('池子给错内容或没有这个文件：报错，不留下文件', async t => {
  for (const [reply, why] of [[Buffer.from('别的版本内容'), /checksum/], [404, /HTTP 404/]]) { const { root, load } = await setup(t, { ASSET_POOL: 'HOST/reseer/2026-01-20_1207' }, reply); await assert.rejects(load()(NAME), why); assert.equal(fs.existsSync(path.join(root, 'assets', NAME)), false); }
});
test('清单里没有的文件不去问，地址写得不全启动时就报错', async t => { const { asked, load } = await setup(t, { ASSET_POOL: 'HOST/reseer/2026-01-20_1207' }); assert.equal(await load()('resource/none.swf'), null); assert.deepEqual(asked, []); const b = await setup(t, { ASSET_POOL: 'HOST' }); assert.throws(b.load, /ASSET_POOL 要写成/); });
