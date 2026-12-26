'use strict';
/**
 * 生成素材版本目录：一个本地网页，查一个素材在各来源里有哪些版本、谁在用、我们改过几次、入口还在不在。
 * 用法：node scripts/asset-catalog/build.cjs [--home 上级目录] [--standard 标准版代码目录] [--out 输出目录]
 * 归档只读；网页含官方文件名单，只在本机看，默认写到仓库外的 seer-versions/catalog/。
 */
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads'), { execFileSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const blobOf = b => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'), sha = b => crypto.createHash('sha256').update(b).digest('hex');
const { time, release, roll, manifest: parse, body, unzip, icons, removed, bare, attrs, hint } = require('../asset-pool/official.cjs'), manifest = file => parse(fs.readFileSync(file));
/** git log --raw 的输出 → 路径 → [{ blob, commit, date, subject }]，新的在前。 */
function parseLog(text, prefix) {
  const out = new Map(); let c = null;
  for (const l of text.split('\n')) if (l.startsWith('@')) { const [commit, date, ...s] = l.slice(1).split('\t'); c = { commit, date, subject: s.join(' ') }; } else if (l.startsWith(':')) { const [meta, file] = l.split('\t'), blob = meta.split(' ')[3], k = file.slice(prefix.length); (out.get(k) || out.set(k, []).get(k)).push({ blob, ...c }); }
  return out;
}
/** 同一个素材的各来源归并成版本：内容相同算一版，按来源顺序编号。 */
function versions(list) { const seen = []; return list.map(x => { const id = x.blob || x.sha; let i = seen.indexOf(id); if (i < 0) i = seen.push(id) - 1; return { ...x, version: i }; }); }
module.exports = { parseLog, versions };
if (!isMainThread) {
  parentPort.postMessage(workerData.map(([k, s, file, hash, scan]) => { const b = fs.readFileSync(file), r = [k, s, hash ? blobOf(b) : '', b.length, hash === 2 ? sha(b) : '']; let said = ''; if (scan) try { said = hint(body(b)); } catch { /* 个别文件本来就不完整 */ } return [...r, said]; }));
} else if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });

async function main() {
  const args = process.argv.slice(2), arg = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : path.resolve(args[i + 1] || ''); }, git = (...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd: __dirname, maxBuffer: 1 << 28 }).toString();
  const repo = git('rev-parse', '--show-toplevel').trim(), home = arg('--home', path.resolve(__dirname, git('rev-parse', '--git-common-dir').trim(), '../..')), at = (...p) => path.join(home, ...p), prefix = 'deploy/baseline/client/overlay/';
  const roots = { classic: at('seer-classic/client'), standard: at('seer-standard/client'), overlay: path.join(repo, prefix) }, store = at('seer-versions'), out = arg('--out', path.join(store, 'catalog')), standard = arg('--standard', at('kose_seer-standard/standard'));
  const treeFile = path.join(store, 'reseer/resource-tree.json'); for (const f of [...Object.values(roots), treeFile]) if (!fs.existsSync(f)) throw new Error(`找不到 ${f}`);
  const walk = (r, d = '') => fs.readdirSync(path.join(r, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(r, d + e.name + '/') : [d + e.name]);
  const all = new Map(), row = name => { const k = name.toLowerCase(); return all.get(k) || all.set(k, { name, from: {}, tags: {} }).get(k); };
  const day = s => time(s).slice(0, 10);
  for (const [n, x] of Object.entries(JSON.parse(fs.readFileSync(at('seer-classic/_archive/files.json'), 'utf8')))) row(n).from.classic = { size: x.size, sha: x.sha256, date: day(x.modified) };
  for (const l of fs.readFileSync(at('seer-standard/_archive/files.jsonl'), 'utf8').split('\n').filter(Boolean)) { const x = JSON.parse(l); row(x.name).from.standard = { size: x.size, sha: x.sha256, date: day(x.modified) }; }
  const tree = JSON.parse(fs.readFileSync(treeFile)), pinned = /const commit = '([0-9a-f]{40})'/.exec(fs.readFileSync(path.join(repo, 'deploy/baseline/client/asset-cache.cjs'), 'utf8'))?.[1];
  if (tree.sha !== pinned) throw new Error(`${treeFile} 是 ${tree.sha} 的，怀旧版现在用的是 ${pinned}，请换成同一提交的清单`);
  for (const e of tree.tree) if (e.type === 'blob' && e.path.startsWith('gameres/root/')) row(e.path.slice(13)).from.reseer = { size: e.size, blob: e.sha };
  for (const n of walk(roots.overlay)) row(n).from.overlay = {};
  // 只有要和别的来源比的文件才读内容；提示文字只在面板和配置里找
  const jobs = []; for (const [k, r] of all) for (const s of Object.keys(roots)) if (r.from[s]) {
    const several = Object.keys(r.from).length > 1, scan = s === 'standard' && /\.(swf|xml|json)$/i.test(r.name) && /^(module|dll|config)\/|^resource\/(xml|appRes)\//.test(r.name); if (several || scan || s === 'overlay') jobs.push([k, s, path.join(roots[s], r.name), s === 'overlay' ? 2 : several ? 1 : 0, scan]);
  }
  const N = 8, hints = new Map(); await Promise.all(Array.from({ length: N }, (_, i) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: jobs.filter((_, k) => k % N === i) }); w.once('error', no); w.once('message', list => { for (const [k, s, blob, size, sum, hint] of list) { Object.assign(all.get(k).from[s], blob && { blob }, { size }, sum && { sha: sum }); if (hint) hints.set(k, hint); } ok(); }); })));
  for (const [k, h] of hints) all.get(k).tags.hint = h;
  const prexml = fs.readFileSync(path.join(roots.standard, 'resource/xml/prexml.swf')), before = icons(unzip(prexml, 'mapobject_config.xml'));
  const panelRow = p => { const base = 'module/com/robot/module/', k = [p, 'app/' + p].map(x => base + x + '.swf').find(x => all.has(x.toLowerCase())); return row(k || base + p + '.swf'); };
  for (const x of removed(fs.readFileSync(at('seer-standard/data/RobotCoreDLL/ModulesToRemoveXMLInfo.xml'), 'utf8'))) (panelRow(x.panel).tags.removed ||= []).push(x);
  for (const o of before) for (const p of o.panels) (panelRow(p).tags.icons ||= []).push({ icon: o.icon, tip: o.tip });
  const notes = JSON.parse(fs.readFileSync(path.join(__dirname, 'notes.json'), 'utf8')); for (const e of notes.entries) (panelRow(e.panel).tags.popup ||= []).push(e);
  // 标准版发送时现改的文件；图标配置改前改后一比，就知道恢复了哪些面板的入口
  let patched = 0; const fixes = path.join(standard, 'src/patches.cjs');
  if (fs.existsSync(fixes)) {
    const { PATCHES, source } = require(fixes); for (const f of Object.keys(PATCHES)) { if (source(f) !== f) continue; row(f.slice(1)).tags.patched = true; patched++; }
    const was = new Set(before.flatMap(o => o.panels.map(p => o.icon + p))); for (const o of icons(unzip(PATCHES['/resource/xml/prexml.swf'](prexml), 'mapobject_config.xml'))) for (const p of o.panels) if (!was.has(o.icon + p)) (panelRow(p).tags.restored ||= []).push({ icon: o.icon, tip: o.tip });
  } else console.log(`没有 ${fixes}，目录里不含“标准版发送时修改”和“已恢复入口”。用 --standard 指定标准版代码目录。`);
  const log = parseLog(git('log', '--raw', '--no-abbrev', '--no-renames', '--format=@%h%x09%as%x09%s', 'HEAD', '--', ':/' + prefix), prefix); for (const [n, list] of log) if (all.has(n.toLowerCase())) row(n).tags.log = list;
  for (const [n, o] of Object.entries(notes.origins)) row(n).tags.origin = o;
  // 官方历次清单里的修改日期
  const dir = path.join(store, 'standard/official-manifests'), files = [...(fs.existsSync(dir) ? fs.readdirSync(dir).map(f => path.join(dir, f)) : []), ...fs.readdirSync(at('seer-standard/_archive')).map(f => at('seer-standard/_archive', f))].filter(f => /version\d+\.swf$/.test(f)).sort((a, b) => /(\d+)\.swf$/.exec(a)[1] - /(\d+)\.swf$/.exec(b)[1]);
  const shots = files.map(manifest); for (const r of all.values()) { const h = roll(r.name), d = []; shots.forEach((m, i) => { const t = m.get(h), v = t ? day(t * 1000) : ''; if (d.at(-1)?.[1] !== v) d.push([i, v]); }); if (d.length > 1) r.tags.dates = d; }
  const names = (file, re) => Object.fromEntries([...bare(fs.readFileSync(at('seer-standard/data/RobotCoreDLL', file), 'utf8')).matchAll(re)].map(m => attrs(m[1])).filter(a => a.ID || a.id).map(a => [a.ID || a.id, a.DefName || a.name || a.Name || '']));
  const order = ['classic', 'reseer', 'standard', 'overlay'], rows = [...all.values()].sort((a, b) => a.name < b.name ? -1 : 1).map(r => { const v = versions(order.filter(s => r.from[s]).map(s => ({ s, ...r.from[s] }))), known = new Map(v.filter(x => x.sha).map(x => [x.blob, x.sha]));
    if (r.tags.log) for (const c of r.tags.log) { const same = v.find(x => x.s !== 'overlay' && x.blob === c.blob); if (same) c.same = same.s; c.commit = c.commit.slice(0, 7); delete c.blob; }
    return [r.name, v.map(x => [order.indexOf(x.s), x.version, x.sha || known.get(x.blob) ? (x.sha || known.get(x.blob)).slice(0, 10) : 'git:' + x.blob.slice(0, 8), x.size, x.date || '']), Object.keys(r.tags).length ? r.tags : 0]; });
  const count = f => rows.filter(f).length, info = { made: time(Date.now()), shots: files.map(f => release(/(\d+)\.swf$/.exec(f)[1] * 1000)), total: rows.length, several: count(r => new Set(r[1].map(v => v[1])).size > 1), removed: count(r => r[2]?.removed), missing: count(r => !r[1].length) };
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'data.js'), `window.CATALOG=${JSON.stringify({ info, rows, pets: names('PetXMLInfo.xml', /<Monster\s([^>]*)>/g), maps: names('MapXMLInfo.xml', /<map\s([^>]*)>/gi) })};`); fs.copyFileSync(path.join(__dirname, 'index.html'), path.join(out, 'index.html'));
  console.log(`素材 ${info.total}，有多个版本 ${info.several}，下架名单里的面板 ${info.removed}，缺文件的面板 ${info.missing}，标准版发送时修改 ${patched}，官方清单 ${files.length} 份\n${path.join(out, 'index.html')}`);
}
