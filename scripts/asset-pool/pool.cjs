'use strict';
/**
 * 素材文件池：同样的内容只存一份，每个版本是一份文件列表，按列表能还原出完整目录。
 *   objects/前两位/SHA-256   文件本体，只增不改
 *   lists/来源/版本.tsv       路径、大小、SHA-256，用制表符隔开
 * 版本写成官方发布的“日期_时间”（北京时间），例如 2026-12-17_2159；只补了文件的，后面加 _补日期_时间。
 *
 * 用法：node scripts/asset-pool/pool.cjs 命令，池子默认在仓库旁边的 seer-pool/，用 --pool 目录 或环境变量 SEER_POOL 换位置
 *   add 来源/版本 目录 [--link]       目录入池并写列表。--link 对 client、data 用硬链接，不多占空间，要和池子在同一个盘
 *   fill 来源/版本 目录 [--link]      列表已经有了、池子还缺文件时，从一个旧目录里取哈希对得上的补进来，省得重新传
 *   verify [来源/版本] [--full]       核对列表里的文件都在、大小对；--full 连内容一起核对
 *   rebuild 来源/版本 新目录 [--link] 还原出完整目录。--link 不多占空间，但改里面的文件会连池子一起改坏，只能读
 *   gc [--delete]                     列出没有任何列表用到的文件；加 --delete 才真的删
 */
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads'), { execFileSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const NAME = /^[a-z][a-z0-9-]*\/\d{4}-\d\d-\d\d_\d{4}(_补\d{4}-\d\d-\d\d_\d{4})?$/, HASH = /^[0-9a-f]{64}$/;
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), object = (pool, h) => path.join(pool, 'objects', h.slice(0, 2), h);
const listFile = (pool, name) => { if (!NAME.test(name || '')) throw new Error(`版本写成“来源/日期_时间”，例如 standard/2026-12-17_2159，不能是 ${name}`); return path.join(pool, 'lists', name + '.tsv'); };
/** 列表里的路径只能在目录以内。 */
const inside = p => p && !/[\\:\0]/.test(p) && !p.split('/').some(s => !s || s === '.' || s === '..');
function parse(text) { return text.split(/\r?\n/).filter(Boolean).map((l, i) => { const [file, size, hash] = l.split('\t'); if (!inside(file) || !/^\d+$/.test(size) || !HASH.test(hash)) throw new Error(`列表第 ${i + 1} 行不对：${l.slice(0, 80)}`); return { file, size: +size, hash }; }); }
const read = (pool, name) => { const f = listFile(pool, name); if (!fs.existsSync(f)) throw new Error(`没有这份列表：${name}`); return parse(fs.readFileSync(f, 'utf8')); };
const format = rows => rows.map(r => `${r.file}\t${r.size}\t${r.hash}\n`).join('');
/** 所有列表的名字。 */
const lists = pool => { const root = path.join(pool, 'lists'), kinds = fs.existsSync(root) ? fs.readdirSync(root) : []; return kinds.flatMap(k => fs.readdirSync(path.join(root, k)).filter(f => f.endsWith('.tsv')).map(f => `${k}/${f.slice(0, -4)}`)).sort(); };
const walk = (r, d = '') => fs.readdirSync(path.join(r, d), { withFileTypes: true }).flatMap(e => { if (e.isSymbolicLink()) throw new Error(`不收符号链接：${d + e.name}`); return e.isDirectory() ? walk(r, d + e.name + '/') : [d + e.name]; });
/** 先写到旁边再改名，中途断掉不会留下半个文件。 */
function place(from, to, link) {
  if (link) try { return fs.linkSync(from, to); } catch (e) { if (e.code === 'EEXIST') return; if (e.code !== 'EMLINK') throw ['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP'].includes(e.code) ? new Error('这里不能用硬链接（要在同一个盘，而且文件系统支持），去掉 --link 再试，会改成复制') : e; }
  const temp = `${to}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`; try { fs.copyFileSync(from, temp); fs.renameSync(temp, to); } catch (e) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || !fs.existsSync(to)) throw e; /* 另一个线程刚存好同样的内容，Windows 不让覆盖 */ } finally { fs.rmSync(temp, { force: true }); }
}
const JOBS = {
  add({ pool, root, link }, file) {
    const from = path.join(root, file), b = fs.readFileSync(from), hash = sha(b), to = object(pool, hash), size = b.length;
    if (fs.existsSync(to)) { if (fs.statSync(to).size !== size) throw new Error(`池子里的 ${hash} 已经坏了，先运行 verify --full`); return { file, size, hash }; }
    // 归档自己的记录以后还会变，只有官方文件和导出的数据才能共用一份
    fs.mkdirSync(path.dirname(to), { recursive: true }); place(from, to, link && /^(client|data)\//.test(file)); if (!link && sha(fs.readFileSync(to)) !== hash) throw new Error(`写进池子后内容不对：${file}`); return { file, size, hash, fresh: true };
  },
  fill({ pool, root, link }, { file, size, hash }) {
    // 怀旧版的素材缓存没有 client/ 这一层，两种目录都认
    for (const p of [file, file.replace(/^client\//, '')]) { const from = path.join(root, p); let s; try { s = fs.statSync(from); } catch { continue; } if (!s.isFile() || s.size !== size || sha(fs.readFileSync(from)) !== hash) continue; const to = object(pool, hash); fs.mkdirSync(path.dirname(to), { recursive: true }); place(from, to, link && !/^_archive\//.test(file)); if (sha(fs.readFileSync(to)) !== hash) throw new Error(`写进池子后内容不对：${file}`); return true; }
    return false;
  },
  verify({ pool, full }, { hash, size }) { const f = object(pool, hash); let s; try { s = fs.statSync(f); } catch { return { hash, why: '找不到' }; } return s.size !== size ? { hash, why: '大小不同' } : full && sha(fs.readFileSync(f)) !== hash ? { hash, why: '内容不同' } : null; },
  rebuild({ pool, root, link }, { file, hash }) { const to = path.join(root, file); fs.mkdirSync(path.dirname(to), { recursive: true }); place(object(pool, hash), to, link); return sha(fs.readFileSync(to)) === hash ? null : { file, why: '内容不同' }; },
};
/** 分给几个线程做，结果按原来的顺序放回；一个出错就全部停下。 */
async function parallel(job, options, items, N = Math.min(6, items.length)) {
  const out = new Array(items.length), workers = []; if (!items.length) return out;
  try { await Promise.all(Array.from({ length: N }, (_, i) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: { job, options, items: items.filter((_, k) => k % N === i) } }); workers.push(w); w.once('error', no); w.once('message', r => { r.forEach((v, k) => { out[k * N + i] = v; }); ok(); }); }))); } finally { await Promise.all(workers.map(w => w.terminate())); }
  return out;
}
async function add(pool, name, root, link = false) {
  const f = listFile(pool, name), files = walk(root).sort((a, b) => a < b ? -1 : 1), odd = files.find(p => !inside(p) || /[\t\r\n]/.test(p)); if (!files.length) throw new Error(`目录是空的：${root}`); if (odd) throw new Error(`文件名不能入池：${odd}`);
  const rows = await parallel('add', { pool, root, link }, files), text = format(rows);
  if (fs.existsSync(f)) { if (fs.readFileSync(f, 'utf8') !== text) throw new Error(`${name} 已经有列表，内容和这个目录不一样。旧列表不改，补了文件请另起名字：${name}_补日期_时间`); } else { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
  return { files: rows.length, bytes: rows.reduce((t, r) => t + r.size, 0), fresh: rows.filter(r => r.fresh).length };
}
const unique = rows => [...new Map(rows.map(r => [r.hash, r])).values()];
async function verify(pool, names = lists(pool), full = false) { const rows = unique(names.flatMap(n => read(pool, n))); return { objects: rows.length, bytes: rows.reduce((t, r) => t + r.size, 0), bad: (await parallel('verify', { pool, full }, rows)).filter(Boolean) }; }
/** 按已有的列表从旧目录补文件。同样的内容可能在旧目录里只剩一处，所以每个路径都试。 */
async function fill(pool, name, root, link = false) {
  if (!fs.existsSync(root)) throw new Error(`找不到目录：${root}`); const rows = read(pool, name), lost = () => rows.filter(r => !fs.existsSync(object(pool, r.hash))), before = lost(); await parallel('fill', { pool, root, link }, before);
  const rest = unique(lost()); return { filled: unique(before).length - rest.length, missing: rest.length, bytes: rest.reduce((t, r) => t + r.size, 0) };
}
async function rebuild(pool, name, root, link = false) {
  const rows = read(pool, name); if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error(`目标目录要是空的：${root}`);
  return { files: rows.length, bad: (await parallel('rebuild', { pool, root, link }, rows)).filter(Boolean) };
}
function gc(pool, remove = false) {
  const used = new Set(lists(pool).flatMap(n => read(pool, n).map(r => r.hash))), root = path.join(pool, 'objects'), idle = (fs.existsSync(root) ? walk(root) : []).filter(f => !used.has(path.basename(f)));
  if (remove && !used.size) throw new Error('一份列表都没有，不删'); const bytes = idle.reduce((t, f) => t + fs.statSync(path.join(root, f)).size, 0); if (remove) for (const f of idle) fs.unlinkSync(path.join(root, f)); return { idle, bytes };
}
module.exports = { NAME, object, parse, read, lists, add, fill, verify, rebuild, gc, home };
if (!isMainThread && workerData?.job) parentPort.postMessage(workerData.items.map(x => JOBS[workerData.job](workerData.options, x)));
else if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
/** 仓库旁边的 seer-pool；在 git 工作目录里运行也算到主仓库旁边。 */
function home() { return path.resolve(__dirname, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: __dirname }).toString().trim(), '../../seer-pool'); }
async function main() {
  const args = process.argv.slice(2), at = args.indexOf('--pool'), given = at < 0 ? process.env.SEER_POOL : args.splice(at, 2)[1], flags = new Set(args.filter(a => a.startsWith('--'))), [command, name, dir] = args.filter(a => !a.startsWith('--'));
  const pool = given ? path.resolve(given) : home(), gb = n => (n / 1e9).toFixed(2) + ' GB';
  if (command === 'add' && dir) { const r = await add(pool, name, path.resolve(dir), flags.has('--link')); console.log(`${name}：${r.files} 个文件，${gb(r.bytes)}，新存进池子 ${r.fresh} 个`); }
  else if (command === 'fill' && dir) { const r = await fill(pool, name, path.resolve(dir), flags.has('--link')); console.log(`${name}：补进 ${r.filled} 份，${r.missing ? `还缺 ${r.missing} 份，${gb(r.bytes)}` : '已经齐了'}`); }
  else if (command === 'verify') { const r = await verify(pool, name ? [name] : lists(pool), flags.has('--full')); r.bad.slice(0, 50).forEach(b => console.log(`  ${b.why}：${b.hash}`)); console.log(`${r.objects} 份内容，${gb(r.bytes)}，${flags.has('--full') ? '内容' : '大小'}${r.bad.length ? `有问题的 ${r.bad.length} 份` : '全部正确'}`); if (r.bad.length) process.exitCode = 1; }
  else if (command === 'rebuild' && dir) { const r = await rebuild(pool, name, path.resolve(dir), flags.has('--link')); r.bad.slice(0, 50).forEach(b => console.log(`  ${b.why}：${b.file}`)); console.log(`${name}：还原 ${r.files} 个文件，${r.bad.length ? `不对的 ${r.bad.length} 个` : '全部核对正确'}${flags.has('--link') ? '。这些文件和池子是同一份，不要改' : ''}`); if (r.bad.length) process.exitCode = 1; }
  else if (command === 'gc') { const r = gc(pool, flags.has('--delete')); r.idle.slice(0, 50).forEach(f => console.log('  ' + f)); console.log(`没有列表用到的 ${r.idle.length} 个，${gb(r.bytes)}${r.idle.length ? flags.has('--delete') ? '，已删除' : '。确认后加 --delete 删除' : ''}`); }
  else { console.error('命令：add 来源/版本 目录 [--link]、fill 来源/版本 目录 [--link]、verify [来源/版本] [--full]、rebuild 来源/版本 新目录 [--link]、gc [--delete]'); process.exitCode = 1; }
}
