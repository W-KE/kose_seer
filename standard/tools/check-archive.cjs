#!/usr/bin/env node
'use strict';
/**
 * 核对整个归档，只读不写：docker exec seer-standard check-archive（本机 node tools/check-archive.cjs）。
 * 默认只看文件在不在、大小对不对；加 --full 连内容（SHA-256）一起核对，约 40 GB，机械硬盘上要很久。
 * 清单默认用归档自带的 _archive/files.jsonl（只有 client）；--list 文件 换成“路径、大小、SHA-256”用制表符隔开的清单。
 */
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
if (!isMainThread) {
  const { root, rows, full } = workerData, bad = [];
  for (const [file, size, want] of rows) {
    const at = path.join(root, file); let s; try { s = fs.statSync(at); } catch { bad.push([file, '找不到']); continue; }
    if (s.size !== size) bad.push([file, '大小不同']);
    else if (full) try { if (crypto.createHash('sha256').update(fs.readFileSync(at)).digest('hex') !== want) bad.push([file, '内容不同']); } catch (e) { bad.push([file, `读不出来（${e.code}）`]); }
  }
  parentPort.postMessage(bad);
} else main().catch(e => { console.error(e.message); process.exitCode = 1; });
function read(archive, list) {
  if (list) return fs.readFileSync(list, 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('\t')).map(([f, n, h]) => [f, +n, h]);
  const m = new Map(); for (const l of fs.readFileSync(path.join(archive, '_archive/files.jsonl'), 'utf8').split('\n').filter(Boolean)) { const f = JSON.parse(l); m.set(f.name, ['client/' + f.name, f.size, f.sha256]); } return [...m.values()];
}
async function main() {
  const args = process.argv.slice(2), at = args.indexOf('--list'), full = args.includes('--full'), { archive } = require('../src/config.cjs'), Check = require('../src/archive-check.cjs');
  if (at >= 0 && !args[at + 1]) throw new Error('--list 后面要写清单文件');
  const rows = read(archive, at >= 0 ? args[at + 1] : null), N = 6; console.log(`归档 ${archive}，共 ${rows.length} 个文件，${full ? '核对内容' : '只核对大小，加 --full 核对内容'}`);
  const bad = (await Promise.all(Array.from({ length: N }, (_, i) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: { root: archive, full, rows: rows.filter((_, k) => k % N === i) } }); w.once('message', ok); w.once('error', no); })))).flat();
  const key = Check.problems(archive).map(p => [p.file, p.why]); for (const [f, why] of bad.slice(0, 50)) console.log(`  ${why}：${f}`); if (bad.length > 50) console.log(`  另有 ${bad.length - 50} 个`);
  for (const [f, why] of key) console.log(`  服务端要用的文件${why}：${f}`);
  console.log(bad.length || key.length ? `有问题：清单里 ${bad.length} 个，服务端要用的 ${key.length} 个` : `全部正常，适用于归档 ${Check.load().version}`); if (bad.length || key.length) process.exitCode = 1;
}
