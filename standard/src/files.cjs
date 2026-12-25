'use strict';
/** 按路径找文件，大小写对不上也能找到：归档存自 Windows，客户端请求的大小写不一定和磁盘一致，在 Linux 上直接打开会找不到。 */
const fs = require('node:fs/promises'), path = require('node:path');
const listed = new Map();
/** 目录内“小写名 → 真名”。归档只读，列一次就够；只在直接打开失败时才列。 */
const names = dir => { if (!listed.has(dir)) listed.set(dir, fs.readdir(dir).then(l => new Map(l.map(n => [n.toLowerCase(), n])), () => { listed.delete(dir); return new Map(); })); return listed.get(dir); };
const stat = f => fs.stat(f).then(s => s.isFile() ? { file: f, size: s.size } : null, () => null);
async function find(root, rel) {
  const direct = path.resolve(root, rel); if (!direct.startsWith(root + path.sep)) return null; const hit = await stat(direct); if (hit) return hit;
  let dir = root; for (const part of path.relative(root, direct).split(path.sep)) { const real = (await names(dir)).get(part.toLowerCase()); if (!real) return null; dir = path.join(dir, real); }
  return stat(dir);
}
module.exports = { find, names };
