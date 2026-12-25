'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { pipeline } = require('node:stream');
const { WebSocketServer } = require('ws');
const fetchAsset = require('./asset-cache.cjs');
const battleAssetCache = require('./battle-asset-cache.cjs')(__dirname);
let BetterSqlite3 = null;
function loadAccountGuideProgress(uid) {
  if (!BetterSqlite3) {
    BetterSqlite3 = require(path.resolve(__dirname, '../app/node_modules/better-sqlite3'));
  }
  const dbPath = process.env.SEER_DB_PATH || path.resolve(__dirname, '../app/data/seer.db');
  const db = new BetterSqlite3(dbPath, { readonly: true, fileMustExist: true });
  try {
    const player = db.prepare('SELECT user_id, nick FROM players WHERE user_id = ?').get(uid);
    if (!player) return null;
    const owned = new Set();
    for (const row of db.prepare('SELECT pet_id FROM player_pet_collection WHERE owner_id = ?').all(uid)) {
      const id = Number(row.pet_id);
      if (id > 0) owned.add(id);
    }
    let bagCount = 0;
    const petsRow = db.prepare('SELECT pet_list FROM player_pets WHERE owner_id = ?').get(uid);
    if (petsRow && petsRow.pet_list) {
      try {
        const list = JSON.parse(petsRow.pet_list);
        if (Array.isArray(list)) {
          bagCount = list.length;
          for (const p of list) {
            const id = Number(p && (p.petId || p.id));
            if (id > 0) owned.add(id);
          }
        }
      } catch {}
    }
    const unhatched = new Set();
    try {
      for (const row of db.prepare('SELECT result_pet FROM player_soul_beads WHERE owner_id = ? AND result_pet > 0').all(uid)) {
        const id = Number(row.result_pet);
        if (id > 0) unhatched.add(id);
      }
    } catch {}
    let rogueTower = { currentFloor: 1, bestFloor: 0, buffs: [] };
    try {
      const rt = db.prepare('SELECT current_floor, best_floor, buffs FROM player_rogue_tower WHERE owner_id = ?').get(uid);
      if (rt) {
        let buffs = [];
        try { buffs = JSON.parse(rt.buffs || '[]'); } catch {}
        rogueTower = {
          currentFloor: Math.max(1, Number(rt.current_floor || 1)),
          bestFloor: Math.max(0, Number(rt.best_floor || 0)),
          buffs: Array.isArray(buffs) ? buffs : [],
        };
      }
    } catch {}
    let traitCrystals = 0;
    try {
      const tc = db.prepare('SELECT crystals FROM player_trait_crystals WHERE owner_id = ?').get(uid);
      traitCrystals = Number(tc?.crystals || 0);
    } catch {}
    let bountyClears = [];
    try {
      bountyClears = db.prepare('SELECT bounty_id FROM player_bounty_clears WHERE owner_id = ?').all(uid).map(r => String(r.bounty_id));
    } catch {}
    return {
      uid: Number(player.user_id),
      nick: String(player.nick || ''),
      ownedPetIds: [...owned].sort((a, b) => a - b),
      unhatchedPetIds: [...unhatched].sort((a, b) => a - b),
      bagCount,
      rogueTower,
      traitCrystals,
      bountyClears,
      syncedAt: new Date().toISOString(),
    };
  } finally {
    db.close();
  }
}
const port = Number(process.env.PORT || 18760);
const upstreamPort = Number(process.env.KOSE_TCP_PORT || 49199);
const origin = process.env.PUBLIC_ORIGIN || `http://127.0.0.1:${port}`;
const expectedHost = new URL(origin).host;
// ALLOW_ANY_HOST=1 (Docker): any address works (LAN IP, VPN, reverse proxy), but the socket must come from the same page.
const anyHost = process.env.ALLOW_ANY_HOST === '1';
const hostAllowed = host => anyHost ? /^[\w.\-:[\]]+$/.test(host || '') : host === expectedHost;
const originAllowed = req => anyHost
  ? hostAllowed(req.headers.host) && (req.headers.origin || '').replace(/^https?:\/\//, '') === req.headers.host
  : req.headers.origin === origin;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm', '.xml': 'application/xml', '.swf': 'application/x-shockwave-flash', '.txt': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  if (!hostAllowed(req.headers.host)) { res.writeHead(403).end(); return; }
  let url, pathname;
  try { url = new URL(req.url, origin); pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400).end(); return; }
  if (pathname.includes('..') || pathname.includes('\\')) { res.writeHead(400).end(); return; }
  if (pathname === '/api/guide/account') {
    res.setHeader('Cache-Control', 'no-store');
    const uid = Number(url.searchParams.get('uid'));
    if (!Number.isInteger(uid) || uid <= 0 || uid > 2147483647) {
      const body = JSON.stringify({ error: 'invalid_uid' });
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) }).end(body);
      return;
    }
    try {
      const data = loadAccountGuideProgress(uid);
      if (!data) {
        const body = JSON.stringify({ error: 'not_found' });
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) }).end(body);
        return;
      }
      const body = JSON.stringify(data);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) }).end(body);
    } catch (error) {
      console.error('GUIDE_ACCOUNT_SYNC', error);
      const body = JSON.stringify({ error: 'internal_error' });
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) }).end(body);
    }
    return;
  }
  if (pathname === '/battle-assets-version.json') {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = JSON.stringify(battleAssetCache.refresh());
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }).end(body);
    } catch (error) {
      console.error('BATTLE_ASSET_VERSION', error);
      res.writeHead(500).end();
    }
    return;
  }
  const files = pathname === '/' ? [path.join(__dirname, 'index.html')]
    : pathname.startsWith('/ruffle/') ? [path.join(__dirname, 'node_modules/@ruffle-rs/ruffle', pathname.slice(8))]
    : ['overlay', 'assets'].map(root => path.join(__dirname, root, pathname));
  let file = files.find(f => fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file && !pathname.startsWith('/ruffle/')) {
    try { file = await fetchAsset(pathname.slice(1)); }
    catch (error) { console.error(error.message); res.writeHead(502).end(); return; }
  }
  if (!file) { console.log('MISSING', pathname); res.writeHead(404).end(); return; }
  console.log('ASSET', pathname);
  let fd;
  try { fd = fs.openSync(file, 'r'); }
  catch (error) { console.error(error.message); res.writeHead(500).end(); return; }
  const stat = fs.fstatSync(fd, { bigint: true });
  // Uncached files still revalidate on every use, so a deployment is seen at once while unchanged files answer 304.
  const policy = battleAssetCache.cacheControl(pathname, stat, url.searchParams.get('__battle_v'));
  const etag = `"${stat.dev}-${stat.ino}-${stat.size}-${stat.mtimeNs}"`;
  // Ruffle's ExternalInterface.call runs JS through new Function, so 'unsafe-eval' is required. Sent before the 304 branch so revalidated pages pick it up.
  res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' ${anyHost ? `ws://${req.headers.host} wss://${req.headers.host}` : origin.replace(/^http/, 'ws')}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'`);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', policy === 'no-store' ? 'no-cache' : policy);
  if ((req.headers['if-none-match'] || '').split(',').some(tag => tag.trim() === etag)) {
    fs.closeSync(fd);
    res.writeHead(304).end();
    return;
  }
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  // pipeline closes the file when the client aborts a download; pipe() kept those descriptors open.
  pipeline(fs.createReadStream(file, { fd }), res, () => {});
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/socket' || !originAllowed(req)) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws));
});
wss.on('connection', ws => {
  console.log('WS_CONNECTED');
  const tcp = net.connect({ host: '127.0.0.1', port: upstreamPort });
  tcp.on('data', bytes => { if (ws.readyState === 1) ws.send(bytes); });
  ws.on('message', bytes => tcp.write(bytes));
  ws.on('close', () => tcp.destroy());
  ws.on('error', () => tcp.destroy());
  tcp.on('close', () => ws.close());
  tcp.on('error', () => ws.close(1011));
});
server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`CLIENT_LAB ${origin}`));
