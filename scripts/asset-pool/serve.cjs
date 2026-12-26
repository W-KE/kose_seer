'use strict';
/**
 * 从文件池提供素材，像 CDN 一样按地址取，不用先还原出目录。只读，默认只监听本机。
 *   /来源/版本/路径        例如 /standard/2026-12-17_2159/resource/map/32.swf，大小写不限；官方文件不用写 client/，导出的数据写 data/…
 *   /objects/前两位/哈希   按内容取
 *   /lists/                所有版本；/lists/来源/版本.tsv 是一份列表
 * 用法：node scripts/asset-pool/serve.cjs [--pool 目录]，HOST、PORT 换监听地址，默认 127.0.0.1:18780。
 * 素材版权归淘米，不要放到公网；给别人用就走 Tailscale 之类的私有网络。
 */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { pipeline } = require('node:stream'), Pool = require('./pool.cjs');
const MIME = { swf: 'application/x-shockwave-flash', xml: 'text/xml', json: 'application/json', txt: 'text/plain; charset=utf-8', html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', mp3: 'audio/mpeg', tsv: 'text/tab-separated-values; charset=utf-8' };
const FOREVER = 'public, max-age=31536000, immutable';
function create(pool) {
  const loaded = new Map();
  /** 路径 → 列表里的一行。列表写好就不改，读一次就够。 */
  const index = name => { if (!loaded.has(name)) loaded.set(name, new Map(Pool.read(pool, name).map(r => [r.file.toLowerCase(), r]))); return loaded.get(name); };
  return http.createServer((q, s) => {
    const send = (code, body = '', head = {}) => { s.writeHead(code, { 'Content-Type': MIME.txt, 'X-Content-Type-Options': 'nosniff', ...head, 'Content-Length': Buffer.byteLength(body) }); s.end(q.method === 'HEAD' ? undefined : body); };
    if (q.method !== 'GET' && q.method !== 'HEAD') return send(405, '', { Allow: 'GET, HEAD' });
    /** 哈希就是内容，拿它当 ETag；地址对应的内容永远不变，可以一直缓存。 */
    const file = (hash, type) => {
      const head = { ETag: `"${hash}"`, 'Cache-Control': FOREVER, 'X-Content-Type-Options': 'nosniff' }; if ((q.headers['if-none-match'] || '').split(',').some(t => t.trim().replace(/^W\//, '') === head.ETag)) { s.writeHead(304, head); return s.end(); }
      fs.open(Pool.object(pool, hash), 'r', (e, fd) => { if (e) return send(e.code === 'ENOENT' ? 404 : 500, '池子里没有这个文件'); fs.fstat(fd, (e, st) => { if (e) { fs.close(fd); return send(500); } s.writeHead(200, { ...head, 'Content-Type': type, 'Content-Length': st.size }); if (q.method === 'HEAD') { fs.close(fd); return s.end(); } pipeline(fs.createReadStream(null, { fd }), s, () => {}); }); });
    };
    try {
      const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1), object = /^objects\/([0-9a-f]{2})\/(\1[0-9a-f]{62})$/.exec(p); if (object) return file(object[2], 'application/octet-stream');
      if (p === 'lists/' || p === 'lists') return send(200, JSON.stringify(Pool.lists(pool)), { 'Content-Type': MIME.json, 'Cache-Control': 'no-cache' });
      const list = /^lists\/(.+)\.tsv$/.exec(p); if (list) return Pool.lists(pool).includes(list[1]) ? send(200, fs.readFileSync(path.join(pool, 'lists', list[1] + '.tsv')), { 'Content-Type': MIME.tsv, 'Cache-Control': FOREVER }) : send(404, '没有这个版本');
      const [kind, version, ...rest] = p.split('/'), name = `${kind}/${version}`; if (!loaded.has(name) && !Pool.lists(pool).includes(name)) return send(404, '没有这个版本');
      const at = rest.join('/').toLowerCase(), row = index(name).get('client/' + at) || index(name).get(at); if (!row) return send(404, '这个版本里没有这个文件'); file(row.hash, MIME[path.extname(row.file).slice(1).toLowerCase()] || 'application/octet-stream');
    } catch (e) { if (e instanceof URIError || e instanceof TypeError) return send(400); console.error(e); send(500); }
  });
}
module.exports = { create };
if (require.main === module) {
  const at = process.argv.indexOf('--pool'), pool = path.resolve(at > 0 ? process.argv[at + 1] : process.env.SEER_POOL || Pool.home()), host = process.env.HOST || '127.0.0.1', port = Number(process.env.PORT || 18780), names = Pool.lists(pool);
  if (!names.length) { console.error(`${pool} 里还没有任何版本，先用 pool.cjs add 入池`); process.exit(1); } create(pool).listen(port, host, () => console.log(`素材池 http://${host}:${port}/，有 ${names.join('、')}`)); for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
}
