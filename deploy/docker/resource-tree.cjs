'use strict';
// 用法：在素材仓库里运行 node resource-tree.cjs <提交> <输出文件>
const { execFileSync } = require('node:child_process');
const [sha, output] = process.argv.slice(2);
const listing = execFileSync('git', ['ls-tree', '-r', '-z', sha, 'gameres/root/'], { maxBuffer: 1 << 28 }).toString();
const tree = listing.split('\0').filter(Boolean).map(line => {
  const tab = line.indexOf('\t');
  const [, type, blob] = line.slice(0, tab).split(' ');
  return { path: line.slice(tab + 1), type, sha: blob };
});
require('node:fs').writeFileSync(output, JSON.stringify({ sha, tree }));
