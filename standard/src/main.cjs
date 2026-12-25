'use strict';
/** 单进程服务：官方客户端文件（只读归档）+ 网页入口 + WebSocket 游戏连接。只监听本机。 */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { WebSocketServer } = require('ws');
const config = require('./config.cjs'), { Splitter, pack } = require('./packet.cjs'), { DEFAULT_KEY } = require('./cipher.cjs'), { cancelRepeats } = require('./loader-fix.cjs');
if (!fs.existsSync(path.join(config.client, 'Client.swf'))) { console.error(`找不到标准版客户端归档：${config.client}\n用环境变量 SEER_STANDARD_DIR 指定位置。`); process.exit(1); }
if (!fs.existsSync(path.join(config.generated, 'maps.json'))) require('../tools/export-data.cjs').run();
const { Session } = require('./game.cjs'), { Store } = require('./store.cjs');
const store = new Store(), ruffle = path.dirname(require.resolve('@ruffle-rs/ruffle')), missing = new Set();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.swf': 'application/x-shockwave-flash', '.xml': 'text/xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*";
/** 官方配置里的外网地址改到本机；其余原样保留。 */
function serverXml(origin) {
  return fs.readFileSync(path.join(config.client, 'config/Server.xml'), 'utf8').replace(/<http url="[^"]*" url1="[^"]*"/, `<http url="${origin}/ip.txt" url1="${origin}/ip.txt"`).replace(/<murl url="[^"]*"/, `<murl url="${origin}/notice"`).replace(/<cdn url="[^"]*"/, `<cdn url="${origin}/cdn"`)
    .replace(/<(Email|DirSer|Visitor|SubServer) ip="[^"]*" port="[^"]*"/g, `<$1 ip="${config.gameHost}" port="${config.gamePort}"`);
}
/** 登录程序拿到会话号后会跳过账号密码页：米米号 4 字节 + 会话 16 字节。 */
const page = () => fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('{{loaderFix}}', () => `(${cancelRepeats})(window)`).replace('{{sid}}', config.userId.toString(16).padStart(8, '0') + '0'.repeat(31) + '1').replace('{{uid}}', config.userId).replace('{{host}}', config.gameHost).replace('{{port}}', config.gamePort);
const server = http.createServer((q, s) => {
  const send = (code, type, body) => { s.writeHead(code, { 'Content-Type': type, 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); s.end(q.method === 'HEAD' ? undefined : body); };
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { return send(400, MIME['.txt'], ''); }
  if (p === '/' || p === '/index.html') return send(200, MIME['.html'], page());
  if (p === '/ip.txt') return send(200, MIME['.txt'], `${config.gameHost}:${config.gamePort}|${config.gameHost}:${config.gamePort}`);
  if (p === '/config/Server.xml') return send(200, MIME['.xml'], serverXml(`http://${q.headers.host}`));
  if (p === '/notice' || p === '/cdn') return send(200, MIME['.txt'], '');
  if (p === '/font') return fs.readFile(config.font, (e, d) => e ? (log('缺字体', config.font, '（用 SEER_STANDARD_FONT 指定一个中文字体）'), send(404, MIME['.txt'], '')) : send(200, 'font/ttf', d));
  // 官方版本清单放在归档的 _archive 目录
  const manifest = p.match(/^\/version\/(version\d+\.swf)$/);
  const [root, rel] = manifest ? [path.join(config.archive, '_archive'), manifest[1]] : p.startsWith('/ruffle/') ? [ruffle, p.slice(8)] : [config.client, p.slice(1)], file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep) || p.includes('\0')) return send(403, MIME['.txt'], '');
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { if (!missing.has(p)) { missing.add(p); log('缺文件', p, ''); } return send(404, MIME['.txt'], ''); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (q.method === 'HEAD') return s.end(); fs.createReadStream(file).on('error', () => s.destroy()).pipe(s);
  });
});
const log = (kind, a, b) => console.log(`${new Date().toTimeString().slice(0, 8)} ${kind} ${a} ${b}`);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
server.on('upgrade', (q, socket, head) => { const o = q.headers.origin; if (new URL(q.url, 'http://x').pathname !== '/socket' || o !== `http://${q.headers.host}`) return socket.destroy(); wss.handleUpgrade(q, socket, head, ws => connect(ws)); });
function connect(ws) {
  const splitter = new Splitter(), session = new Session({ store, log, send: (cmd, uid, result, body) => ws.readyState === 1 && ws.send(pack(cmd, uid, result, body, splitter.plain ? null : splitter.key)) });
  splitter.key = DEFAULT_KEY;
  // 换密钥放在会话里，1001 的回包仍用旧密钥发出
  Object.defineProperty(session, 'key', { get: () => splitter.key, set: v => { splitter.key = v; } });
  log('连接', '建立', ''); ws.on('message', d => { try { splitter.push(Buffer.from(d), p => session.handle(p)); } catch (e) { console.error(e); ws.close(); } });
  ws.on('close', () => log('连接', '断开', session.counts.size ? `未实现命令 ${[...session.counts].map(([k, n]) => `${k}×${n}`).join(' ')}` : ''));
}
server.listen(config.port, '127.0.0.1', () => console.log(`标准版：http://127.0.0.1:${config.port}`));
