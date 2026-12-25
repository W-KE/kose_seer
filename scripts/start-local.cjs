'use strict';
/**
 * 本地一键启动：检查依赖和资源清单，启动游戏服务与网页客户端，并给出一次性注册链接。
 * 用法：node scripts/start-local.cjs [--no-open]   （Windows 可双击根目录的 start-local.bat）
 * 存档在 deploy/baseline/app/data/seer.db；按 Ctrl+C 停止并存档。
 */
const { spawn, execSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const base = path.resolve(__dirname, '../deploy/baseline');
const app = path.join(base, 'app');
const client = path.join(base, 'client');
const webPort = Number(process.env.PORT || 18760);
const origin = `http://127.0.0.1:${webPort}`;
const children = [];
let stopping = false;

const listening = port => new Promise(resolve => {
  const socket = net.connect({ host: '127.0.0.1', port });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

function installDependencies(dir) {
  // npm 每次安装都会写 node_modules/.package-lock.json；锁文件比它新就重装
  const lock = path.join(dir, 'package-lock.json');
  const installed = path.join(dir, 'node_modules/.package-lock.json');
  if (fs.existsSync(installed) && fs.statSync(installed).mtimeMs >= fs.statSync(lock).mtimeMs) return;
  console.log(`安装依赖：${path.relative(base, dir)}`);
  execSync('npm ci --no-audit --no-fund', { cwd: dir, stdio: 'inherit' });
}

/** 原版素材按需从 GitHub 下载，这份清单记录每个文件的大小和校验值。 */
async function ensureResourceTree() {
  const target = path.join(client, 'resource-tree.json');
  if (fs.existsSync(target)) return;
  const commit = fs.readFileSync(path.join(client, 'asset-cache.cjs'), 'utf8').match(/const commit = '([0-9a-f]{40})'/)[1];
  console.log('下载素材清单……');
  const response = await fetch(`https://api.github.com/repos/hex3f/Reseer/git/trees/${commit}?recursive=1`, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`素材清单下载失败：GitHub 返回 ${response.status}，稍后重试或检查网络`);
  const tree = await response.json();
  if (tree.sha !== commit || tree.truncated || !tree.tree?.length) throw new Error('素材清单不完整，请重试');
  fs.writeFileSync(target + '.tmp', JSON.stringify(tree));
  fs.renameSync(target + '.tmp', target);
}

function start(name, args, cwd, options) {
  const child = spawn(process.execPath, args, { cwd, ...options });
  children.push(child);
  child.once('exit', code => {
    if (stopping) return;
    // 控制台里按 Ctrl+C 或输入 exit 时，游戏服务存档后以 0 退出
    if (code === 0) { console.log(`${name}已停止`); stop(0); }
    else { console.error(`${name}异常退出（代码 ${code}）`); stop(1); }
  });
  return child;
}

async function waitFor(port, name) {
  for (let i = 0; i < 120; i++) {
    if (await listening(port)) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`${name}没有在 60 秒内启动`);
}

/** 库里只存哈希，与 InvitationRepository.Create 相同。 */
function createInvite(dbPath) {
  const Database = require(path.join(app, 'node_modules/better-sqlite3'));
  const db = new Database(dbPath, { fileMustExist: true, timeout: 5000 });
  try {
    const code = crypto.randomBytes(16).toString('hex');
    db.prepare('INSERT INTO invitations (code_hash, expires_at) VALUES (?, ?)')
      .run(crypto.createHash('sha256').update(code).digest('hex'), Math.floor(Date.now() / 1000) + 86400);
    return code;
  } finally { db.close(); }
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  // 终端里的 Ctrl+C 会同时发给子进程，游戏服务自己存档退出；这里只等它，超时才强制结束
  const alive = () => children.filter(child => child.exitCode === null && child.signalCode === null);
  if (code) for (const child of alive()) child.kill('SIGINT');
  const deadline = Date.now() + 12000;
  const timer = setInterval(() => {
    const rest = alive();
    // 网页服务没有存档，游戏服务退出后直接结束
    if (rest.length && !rest.includes(children[0])) rest.forEach(child => child.kill());
    if (!rest.length || Date.now() > deadline) {
      rest.forEach(child => child.kill());
      clearInterval(timer);
      process.exit(code);
    }
  }, 200);
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error(`需要 Node.js 20 以上，当前 ${process.version}`);
  const config = JSON.parse(fs.readFileSync(path.join(app, 'config/server.json'), 'utf8'));
  const gamePort = config.services.game.port;
  for (const port of [gamePort, webPort]) {
    if (await listening(port)) throw new Error(`端口 ${port} 已被占用，游戏可能已经在运行：${origin}`);
  }
  installDependencies(app);
  installDependencies(client);
  await ensureResourceTree();

  fs.mkdirSync(path.join(app, 'logs'), { recursive: true });
  const webLog = fs.openSync(path.join(app, 'logs/web.log'), 'w');
  start('游戏服务', ['dist/index.js', '--game'], app, { stdio: 'inherit' });
  await waitFor(gamePort, '游戏服务');
  start('网页服务', ['server.cjs'], client, {
    stdio: ['ignore', webLog, webLog],
    env: { ...process.env, PORT: String(webPort), KOSE_TCP_PORT: String(gamePort), PUBLIC_ORIGIN: origin },
  });
  await waitFor(webPort, '网页服务');

  const invite = createInvite(path.resolve(app, config.database.path));
  console.log(`\n游戏已启动：${origin}/\n注册新账号：${origin}/register.html#invite=${invite}\n（链接 24 小时内可用一次。首次进入各场景要下载素材，会慢一些。）\n按 Ctrl+C 停止并存档。\n`);
  if (!process.argv.includes('--no-open') && process.platform === 'win32') {
    spawn('explorer.exe', [`${origin}/`], { detached: true, stdio: 'ignore' }).unref();
  }
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(1));
main().catch(error => { console.error(`启动失败：${error.message}`); stop(1); });
