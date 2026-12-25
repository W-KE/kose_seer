'use strict';
/** 单进程服务：官方客户端文件（只读归档）+ 网页入口 + WebSocket 游戏连接。只监听本机。 */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { WebSocketServer } = require('ws');
const config = require('./config.cjs'), { Splitter, pack } = require('./packet.cjs'), { DEFAULT_KEY } = require('./cipher.cjs'), { cancelRepeats } = require('./loader-fix.cjs'), OrderFix = require('./order-fix.cjs'), MapFix = require('./map-fix.cjs'), Files = require('./files.cjs');
if (!fs.existsSync(path.join(config.client, 'Client.swf'))) { console.error(`找不到标准版客户端归档：${config.client}\n用环境变量 SEER_STANDARD_DIR 指定位置（Docker 里是把归档目录挂载到 /archive）。`); process.exit(1); }
if (!fs.existsSync(path.join(config.generated, 'kinds.json'))) require('../tools/export-data.cjs').run();
const { Session } = require('./game.cjs'), { STARTERS } = require('./collect.cjs'), { Store } = require('./store.cjs'), EvolveFix = require('./evolve-fix.cjs'), ConfigFix = require('./config-fix.cjs'), BlankClip = require('./blank-clip.cjs'), RedoFix = require('./redo-fix.cjs'), IconFix = require('./icon-fix.cjs'), Font = require('./font.cjs'), { Accounts, Refused, SESSION_TTL } = require('./accounts.cjs'), Gm = require('./gm.cjs');
const store = new Store(), accounts = new Accounts(), online = new Map(), gm = new Gm.Gm({ accounts, store, online }), ruffle = path.dirname(require.resolve('@ruffle-rs/ruffle')), missing = new Set();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.swf': 'application/x-shockwave-flash', '.xml': 'text/xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
/** host 是浏览器访问用的地址，游戏连接走同一个地址。 */
const csp = host => `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' ws://${host} wss://${host}`;
/** 官方配置里的外网地址改到本机；其余原样保留。 */
function serverXml(origin) {
  return fs.readFileSync(path.join(config.client, 'config/Server.xml'), 'utf8').replace(/<http url="[^"]*" url1="[^"]*"/, `<http url="${origin}/ip.txt" url1="${origin}/ip.txt"`).replace(/<murl url="[^"]*"/, `<murl url="${origin}/notice"`).replace(/<cdn url="[^"]*"/, `<cdn url="${origin}/cdn"`)
    .replace(/<(Email|DirSer|Visitor|SubServer) ip="[^"]*" port="[^"]*"/g, `<$1 ip="${config.gameHost}" port="${config.gamePort}"`);
}
/** 登录程序拿到会话号后会跳过账号密码页：米米号 4 字节 + 会话 16 字节。 */
const page = user => fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('{{loaderFix}}', () => `(${cancelRepeats})(window)`).replace('{{sid}}', user.uid.toString(16).padStart(8, '0') + '0'.repeat(31) + '1').replaceAll('{{font}}', Font.NAME).replace('{{uid}}', user.uid).replace('{{host}}', config.gameHost).replace('{{port}}', config.gamePort);
/** 发送时现改的客户端文件，各只改一次；改不了就原样发。补的场景图标归档里没有，用 ALIASES 指定的图来改。 */
const PATCHES = { [MapFix.FILE]: MapFix.fix, [EvolveFix.FILE]: EvolveFix.fix, [ConfigFix.FILE]: ConfigFix.fix, ...Object.fromEntries([...RedoFix.FILES.map(f => [f, RedoFix.fix]), ...Object.keys(ConfigFix.ALIASES).map(f => [f, IconFix.fix])]) }, fixed = {};
const library = f => { if (fixed[f]) return fixed[f]; const raw = fs.readFileSync(path.join(config.client, ConfigFix.ALIASES[f] || f)); try { fixed[f] = PATCHES[f](raw); } catch (e) { log('未修补', f, e.message); fixed[f] = raw; } return fixed[f]; };
/** 登录、注册的网页和管理后台（构建好的 admin/dist）。 */
const html = name => fs.readFileSync(path.join(__dirname, name)), ADMIN = path.join(__dirname, '../admin/dist'), COOKIE = 'seer_standard';
const cookie = q => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w.]+)`).exec(q.headers.cookie || '')?.[1], visitor = q => accounts.check('play', cookie(q));
const setCookie = (value, age, https) => ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}` });
/** 读 JSON 请求体；只收本站页面自己发来的（浏览器一定会带上 Origin），别的网站不能代发。 */
async function json(q) {
  if (!sameHost(q.headers.origin, q.headers.host)) throw new Refused('请从本站页面操作', 403);
  let text = ''; for await (const d of q.setEncoding('utf8')) if ((text += d).length > 1e5) throw new Refused('内容太长', 413); try { return Object(JSON.parse(text || '{}')); } catch { throw new Refused('请求格式不对'); }
}
/** 账号相关的提交：注册、登录。 */
async function account(p, q, reply, https) {
  try {
    const body = await json(q); if (p === '/account/register') { if (!STARTERS.includes(body.starter)) throw new Refused('请选择你的初始精灵'); const user = await accounts.register(body); store.create(user.uid, { nick: user.nick, starter: body.starter }); log('注册', user.uid, user.admin ? '（第一个账号，设为管理员）' : ''); return reply(200, { success: true, uid: user.uid, admin: user.admin }); }
    const user = await accounts.verify(body.email, body.password, q.socket.remoteAddress); reply(200, { success: true }, setCookie(accounts.token('play', user), SESSION_TTL, https));
  } catch (e) { if (!(e instanceof Refused)) console.error(e); reply(e instanceof Refused ? e.code : 500, { success: false, error: e instanceof Refused ? e.message : '服务器内部错误' }); }
}
/** 后台接口：读操作不带请求体。 */
async function api(p, q, reply) {
  let body = {}; if (q.method !== 'GET') try { body = await json(q); } catch (e) { return reply(e.code || 400, { success: false, error: e.message }); }
  reply(...await Gm.handle(gm, { method: q.method, path: p, query: Object.fromEntries(new URL(q.url, 'http://x').searchParams), body, token: (q.headers.authorization || '').replace(/^Bearer /, ''), from: q.socket.remoteAddress }));
}
const server = http.createServer((q, s) => {
  const host = q.headers.host || ''; if (!/^[\w.:[\]-]+$/.test(host)) { s.writeHead(400); return s.end(); } const CSP = csp(host), https = String(q.headers['x-forwarded-proto'] || '').startsWith('https');
  const send = (code, type, body, more) => { s.writeHead(code, { 'Content-Type': type, 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...more }); s.end(q.method === 'HEAD' ? undefined : body); };
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { return send(400, MIME['.txt'], ''); }
  const reply = (code, body, more) => send(code, MIME['.json'], JSON.stringify(body), { ...more, 'Cache-Control': 'no-store' });
  if (p === '/' || p === '/index.html') { const user = visitor(q); return send(200, MIME['.html'], user ? page(user) : html('login.html')); }
  if (p === '/register') return send(200, MIME['.html'], html('register.html')); if (p === '/logout') return send(302, MIME['.txt'], '', { Location: '/', ...setCookie('', 0, https) });
  if (p === '/account/register' || p === '/account/login') return q.method === 'POST' ? account(p, q, reply, https) : send(405, MIME['.txt'], ''); if (p === '/health') return reply(200, { status: 'ok' }); if (p.startsWith('/api/')) return api(p.slice(5), q, reply);
  if (p === '/admin') return send(302, MIME['.txt'], '', { Location: '/admin/' });
  if (p.startsWith('/admin/')) { const f = path.resolve(ADMIN, p.slice(7)), hit = f.startsWith(ADMIN + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : path.join(ADMIN, 'index.html'); return fs.readFile(hit, (e, d) => e ? send(404, MIME['.txt'], '后台还没有构建：在 standard 目录运行 npm run admin') : send(200, MIME[path.extname(hit)] || 'application/octet-stream', d)); }
  if (p === '/ip.txt') return send(200, MIME['.txt'], `${config.gameHost}:${config.gamePort}|${config.gameHost}:${config.gamePort}`);
  if (p === '/config/Server.xml') return send(200, MIME['.xml'], serverXml(`${https ? 'https' : 'http'}://${host}`));
  if (p === '/notice' || p === '/cdn') return send(200, MIME['.txt'], '');
  if (p === '/font') return fs.readFile(config.font, (e, d) => e ? (log('缺字体', config.font, '（用 SEER_STANDARD_FONT 指定一个中文字体）'), send(404, MIME['.txt'], '')) : send(200, 'font/ttf', Font.prepare(d)));
  if (OrderFix.FILES.test(p)) return fs.readFile(path.join(config.client, p), 'utf8', (e, d) => e ? send(404, MIME['.txt'], '') : send(200, MIME['.json'], OrderFix.reorder(d)));
  if (p === BlankClip.FILE) return send(200, MIME['.swf'], BlankClip.build());
  if (PATCHES[p]) return send(200, MIME['.swf'], library(p));
  // 官方版本清单放在归档的 _archive 目录
  const manifest = p.match(/^\/version\/(version\d+\.swf)$/);
  const [root, rel] = manifest ? [path.join(config.archive, '_archive'), manifest[1]] : p.startsWith('/ruffle/') ? [ruffle, p.slice(8)] : [config.client, p.slice(1)], file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep) || p.includes('\0')) return send(403, MIME['.txt'], '');
  Files.find(root, rel).then(hit => {
    if (!hit) { if (!missing.has(p)) { missing.add(p); log('缺文件', p, ''); } return send(404, MIME['.txt'], ''); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(hit.file).toLowerCase()] || 'application/octet-stream', 'Content-Length': hit.size, 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (q.method === 'HEAD') return s.end(); fs.createReadStream(hit.file).on('error', () => s.destroy()).pipe(s);
  });
});
const log = (kind, a, b) => console.log(`${new Date().toTimeString().slice(0, 8)} ${kind} ${a} ${b}`);
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
const sameHost = (origin, host) => { try { return new URL(origin).host === host; } catch { return false; } };
server.on('upgrade', (q, socket, head) => { const o = q.headers.origin; if (new URL(q.url, 'http://x').pathname !== '/socket' || !sameHost(o, q.headers.host)) return socket.destroy(); const user = visitor(q); if (!user) return socket.destroy(); wss.handleUpgrade(q, socket, head, ws => connect(ws, user.uid)); });
function connect(ws, uid) {
  const splitter = new Splitter(), session = new Session({ store, uid, entered, log, send: (cmd, uid, result, body) => ws.readyState === 1 && ws.send(pack(cmd, uid, result, body, splitter.plain ? null : splitter.key)) });
  splitter.key = DEFAULT_KEY;
  // 换密钥放在会话里，1001 的回包仍用旧密钥发出
  Object.defineProperty(session, 'key', { get: () => splitter.key, set: v => { splitter.key = v; } });
  /** 真正进了游戏才算在线（登录程序会先开几条短连接）；同一个账号再进，先前的那个就断开。 */
  const me = { session, close: () => ws.close() }; function entered() { const old = online.get(uid); online.set(uid, me); if (old && old !== me) old.close(); accounts.entered(uid); }
  log('连接', '建立', uid); ws.on('message', d => { try { splitter.push(Buffer.from(d), p => session.handle(p)); } catch (e) { console.error(e); ws.close(); } });
  ws.on('close', () => { if (online.get(uid) === me) online.delete(uid); log('连接', '断开', session.counts.size ? `未实现命令 ${[...session.counts].map(([k, n]) => `${k}×${n}`).join(' ')}` : ''); });
}
fs.readFile(config.font, (e, d) => { try { const lost = e ? '' : Font.lacks(Font.prepare(d)); if (lost) log('字体不全', config.font, `缺“${lost}”，界面上这些字会空着，请用 SEER_STANDARD_FONT 换一个`); } catch (x) { log('字体没法检查', config.font, x.message); } });
server.listen(config.port, config.host, () => {
  console.log(`标准版：http://${config.host}:${config.port}`);
  if (!accounts.users().length) console.log(`还没有账号。注册邀请码：${accounts.invite({ note: '首个账号' })}\n打开 http://服务器地址:${config.port}/register 注册，第一个注册的就是后台管理员；后台在 /admin`);
});
// 容器里是 1 号进程，不处理信号的话停止要等到超时。存档每次改动都已落盘。
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
