'use strict';
// 容器入口：启动游戏服务（含 GM 后台）和网页服务；任一退出则整体退出，由 Docker 重启。
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const app = path.join(__dirname, 'app');
const db = path.join(app, 'data/seer.db');
const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
}

function run(name, cwd, args, env) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
  child.once('exit', code => {
    if (stopping) { if (name === '游戏服务' && code) process.exitCode = code; return; }
    console.error(`${name}退出（代码 ${code}）`);
    stop(1);
  });
  children.push(child);
}

const listening = port => new Promise(resolve => {
  const socket = net.connect({ host: '127.0.0.1', port });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

/** 还没有任何账号时，在日志里打印一个邀请码。 */
function firstInvite() {
  const Database = require(path.join(app, 'node_modules/better-sqlite3'));
  const conn = new Database(db, { readonly: true, fileMustExist: true });
  const { n } = conn.prepare('SELECT COUNT(*) AS n FROM accounts').get();
  conn.close();
  if (n === 0) spawn(process.execPath, [path.join(__dirname, 'invite')], { stdio: 'inherit' });
}

async function main() {
  process.on('SIGTERM', () => stop(0));
  process.on('SIGINT', () => stop(0));
  run('游戏服务', app, ['dist/index.js', '--game', '--gm'], { GM_ENABLED: process.env.GM_ENABLED ?? 'true' });
  while (!stopping && !await listening(9999)) await new Promise(resolve => setTimeout(resolve, 500));
  if (stopping) return;
  run('网页服务', path.join(__dirname, 'client'), ['server.cjs'], {
    HOST: '0.0.0.0', PORT: '18760', KOSE_TCP_PORT: '9999', ALLOW_ANY_HOST: '1', SEER_DB_PATH: db,
  });
  console.log('游戏已启动，网页端口 18760');
  try { firstInvite(); } catch (error) { console.error('无法检查账号，请手动运行 invite：', error.message); }
}
main();
