'use strict';
// 按 git 暂存区内容更新 deploy/baseline/MANIFEST.tsv。先 git add 改动，再运行本脚本，最后 git add MANIFEST.tsv。
// 读暂存区而不是工作区，避免 Windows 的 CRLF 检出算出错误哈希。app/src 不进清单。
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const base = 'deploy/baseline/';
const manifest = path.join(root, base, 'MANIFEST.tsv');
const git = (args, input) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: root, input, maxBuffer: 1 << 30 });

const files = git(['ls-files', '-s', '-z', base]).toString().split('\0').filter(Boolean).map(line => {
  const [info, file] = line.split('\t');
  return { file: file.slice(base.length), blob: info.split(' ')[1] };
}).filter(({ file }) => file !== 'MANIFEST.tsv' && !file.startsWith('app/src/'));

const old = new Map(fs.readFileSync(manifest, 'utf8').split(/\r?\n/).filter(Boolean).map(line => [line.split('\t')[0], line]));
const blobs = git(['cat-file', '--batch'], files.map(f => f.blob).join('\n') + '\n');
let offset = 0;
const lines = files.map(({ file }) => {
  const start = blobs.indexOf(10, offset) + 1;
  const size = Number(blobs.toString('utf8', offset, start - 1).split(' ')[2]);
  const hash = crypto.createHash('sha256').update(blobs.subarray(start, start + size)).digest('hex');
  offset = start + size + 1;
  const [, , mode, owner] = old.get(file)?.split('\t') ?? [];
  return [file, hash, mode ?? (file.startsWith('app/') ? '640' : '644'), owner ?? 'root:kose-seer'].join('\t');
}).sort((a, b) => Buffer.compare(Buffer.from(a.split('\t')[0]), Buffer.from(b.split('\t')[0])));
fs.writeFileSync(manifest, lines.join('\n') + '\n');
const names = new Set(files.map(f => f.file));
console.log(`MANIFEST：${lines.length} 个文件，更新或新增 ${lines.filter(l => old.get(l.split('\t')[0]) !== l).length} 个，移除 ${[...old.keys()].filter(f => !names.has(f)).length} 个`);
