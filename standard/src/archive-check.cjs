'use strict';
/**
 * 启动时核对归档版本。data/archive.json 记着这版代码按哪一版归档写的，以及服务端真正要读、要改的文件的哈希；
 * 归档换了版本而补丁或数据没跟上时，在这里就停下，不等玩家点到才发现。只读这些关键文件，全部文件用 tools/check-archive.cjs 核对。
 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const LOCK = path.join(__dirname, '../data/archive.json'), TOOLS = path.join(__dirname, '../tools'), STAMP = '.source';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const load = () => JSON.parse(fs.readFileSync(LOCK, 'utf8'));
/** 关键文件里缺了或内容不同的：[{ file, why }]。 */
function problems(archive, lock = load()) {
  const out = [];
  for (const [file, want] of Object.entries(lock.key)) {
    let b; try { b = fs.readFileSync(path.join(archive, file)); } catch { out.push({ file, why: '找不到' }); continue; }
    if (sha(b) !== want) out.push({ file, why: '内容不同' });
  }
  return out;
}
/** 逐个试打补丁，打不上的：[{ file, why }]。done 收下改好的内容，发送时直接用。 */
function unpatched(client, { PATCHES, source }, done = {}) {
  const out = [];
  for (const file of Object.keys(PATCHES)) try { done[file] = PATCHES[file](fs.readFileSync(path.join(client, source(file)))); } catch (e) { out.push({ file, why: e.message }); }
  return out;
}
/** generated/ 是由哪些内容导出的：关键文件的版本加导出脚本和手工数据。换行符不计，Windows 和 Linux 算出来一样。 */
function sourceOf(lock = load()) {
  const data = path.dirname(LOCK), code = [...['export-data.cjs', 'super-evolution.cjs'].map(f => path.join(TOOLS, f)), path.join(data, 'wild-pets.json'), path.join(__dirname, 'amf3.cjs')];
  return sha(JSON.stringify([lock.key, code.map(f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'))]));
}
/** 导出的数据和现在的归档、导出脚本是不是一套。 */
const fresh = (generated, lock) => { try { return fs.readFileSync(path.join(generated, STAMP), 'utf8') === sourceOf(lock); } catch { return false; } };
const stamp = (generated, lock) => fs.writeFileSync(path.join(generated, STAMP), sourceOf(lock));
/** 给人看的说明；没有问题返回空字符串。 */
function report(title, list, hint) { return list.length ? [title, ...list.slice(0, 12).map(p => `  ${p.why}：${p.file}`), ...(list.length > 12 ? [`  另有 ${list.length - 12} 个`] : []), hint].join('\n') : ''; }
module.exports = { LOCK, STAMP, sha, load, problems, unpatched, sourceOf, fresh, stamp, report };
