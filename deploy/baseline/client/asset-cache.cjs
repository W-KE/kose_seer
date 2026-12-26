'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const commit = '29bf4ac9db970cec3e98cd1a64f233600c1ad162';
const tree = JSON.parse(fs.readFileSync(path.join(__dirname, 'resource-tree.json')));
if (tree.sha !== commit) throw new Error('Unexpected resource commit');
const assetBase = (process.env.ASSET_BASE || 'https://raw.githubusercontent.com/hex3f/Reseer').replace(/\/+$/, '');
// 自己的素材池（scripts/asset-pool/serve.cjs），写到版本为止，例如 http://地址:18780/reseer/2026-01-20_1207；填了就不去 GitHub，文件照样核对
const assetPool = (process.env.ASSET_POOL || '').trim().replace(/\/+$/, '');
if (assetPool && !/^https?:\/\/[^/]+\/[^/]+\/[^/]+$/.test(assetPool)) throw new Error(`ASSET_POOL 要写成 http://地址:端口/来源/版本，现在是 ${assetPool}`);
const encode = file => file.split('/').map(encodeURIComponent).join('/');
const entries = new Map(tree.tree.filter(e => e.type === 'blob').map(e => [e.path, e]));
const pending = new Map();
// 运行时记录写进 assets/（不入库）；仓库里的那份只作初始内容
const manifestPath = path.join(__dirname, 'assets', 'download-manifest.json');
const manifest = JSON.parse(fs.readFileSync(fs.existsSync(manifestPath) ? manifestPath : path.join(__dirname, 'download-manifest.json')));
module.exports = async function fetchAsset(relative) {
  const source = 'gameres/root/' + relative;
  const entry = entries.get(source);
  if (!entry) return null;
  if (pending.has(source)) return pending.get(source);
  const task = (async () => {
    const response = await fetch(assetPool ? `${assetPool}/${encode(relative)}` : `${assetBase}/${commit}/${encode(source)}`, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`Asset HTTP ${response.status}: ${relative}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const blob = crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    // Docker 镜像里的清单由 git 树生成，没有 size；git SHA-1 已包含长度
    if ((entry.size !== undefined && bytes.length !== entry.size) || blob !== entry.sha) throw new Error(`Asset checksum failed: ${relative}`);
    const target = path.join(__dirname, 'assets', relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
    manifest[relative] = {path: relative, size: bytes.length, git_blob: blob, sha256: crypto.createHash('sha256').update(bytes).digest('hex')};
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    console.log('VERIFIED', relative, bytes.length);
    return target;
  })();
  pending.set(source, task);
  try { return await task; } finally { pending.delete(source); }
};
