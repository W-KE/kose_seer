'use strict';
/**
 * 留存官方标准版的每次更新。官方版本号变了，就下载新清单和变化的文件入池，写一份新的版本列表，再和上一版对比出报告；没变就什么都不做。
 * 旧版本的列表和文件都不动。有文件没下载成功就不写列表，下次重来，不会留下不完整的版本。
 *   lists/standard/版本.tsv      新版本的列表，含重新导出的数据表（data/）
 *   reports/standard/版本.md     给人看的对比，同名 .json 是完整名单
 * 用法：node scripts/asset-pool/watch.cjs [--pool 目录] [--every 小时]，不写 --every 就只查一次。
 * 官方清单没有文件名：改过的文件用原来的名字；新增的靠程序里的字符串、编号和清单里的前后位置去猜，猜不到的记在 _archive/unnamed.json。
 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), O = require('./official.cjs'), Pool = require('./pool.cjs');
const SITE = 'https://seer.61.com/', EXT = ['', '.swf', '.json', '.xml', '.png', '.jpg', '.mp3', '.mp4'], PREXML = 'resource/xml/prexml.swf', REMOVED = 'data/RobotCoreDLL/ModulesToRemoveXMLInfo.xml';
const BASES = ['', 'resource/', 'resource/appRes/', 'resource/appRes/update/', 'module/com/robot/module/', 'module/com/robot/module/app/', 'resource/item/', 'resource/forApp/', 'resource/xml/', 'resource/module/', 'resource/map/', 'resource/newNpc/'];
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), pause = ms => new Promise(ok => setTimeout(ok, ms));
/** 官方文件名里有手误，所以只挡 Windows 不允许的字符和会逃出目录的写法。 */
const safe = n => !/[\x00-\x1f\x7f\\:*?"<>|\ufffd]/.test(n) && !/^[\s/]|\/\/|[. ](\/|$)|\/$/.test(n);
/** 清单的排列顺序：不分大小写，逐级比较目录名。 */
const cmp = (a, b) => { const x = a.toUpperCase().split('/'), y = b.toUpperCase().split('/'); for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return x.length - y.length; };
async function each(items, n, job) { const q = [...items]; let failed; await Promise.all(Array.from({ length: n }, async () => { while (q.length && !failed) try { await job(q.shift()); } catch (e) { failed = e; } })); if (failed) throw failed; }
/** 从官方网站取一个文件；404 返回 null。版本号跟在地址后面，免得拿到 CDN 上的旧缓存。 */
async function online(name, version) {
  for (let a = 1; ; a++) try {
    const r = await fetch(SITE + name.split('/').map(encodeURIComponent).join('/') + `?${version}`, { signal: AbortSignal.timeout(/\.mp4$/.test(name) ? 600000 : 90000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const bytes = Buffer.from(await r.arrayBuffer()), length = r.headers.get('content-length'); if (length && !r.headers.get('content-encoding') && +length !== bytes.length) throw new Error('长度不符'); return { bytes, modified: r.headers.get('last-modified') };
  } catch (e) { if (a >= 4) throw new Error(`下载失败 ${name}：${e.message}`); await pause(1500 * a * a); }
}
/** 清单里每个没有名字的文件，前后最近的有名字的文件是谁。 */
function around(manifest, name) { const keys = [...manifest.keys()], out = new Map(); let last = ''; for (const h of keys) name.has(h) ? last = name.get(h) : out.set(h, [last, '']); last = ''; for (const h of keys.reverse()) name.has(h) ? last = name.get(h) : out.get(h)[1] = last; return out; }
/** 给没有名字的哈希找名字：前后文件所在的目录 × 词库，已有编号的延续，和程序里写着的路径。位置对不上的不要。 */
function guess(wanted, near, names, words, times = new Map()) {
  const found = new Map(), dirs = new Set(), hit = (h, n) => { h &= 0x7fffffff; if (!wanted.has(h) || found.has(h) || !safe(n)) return; const [p, q] = near.get(h); if ((!p || cmp(p, n) < 0) && (!q || cmp(n, q) < 0)) found.set(h, n); };
  for (const h of wanted) for (const n of near.get(h)) for (let i = n.lastIndexOf('/'); ; i = n.lastIndexOf('/', i - 1)) { dirs.add(i < 0 ? '' : n.slice(0, i + 1)); if (i <= 0) break; }
  // 目录要能排在某个待认文件的前后邻居之间
  const fits = d => [...wanted].some(h => { const [p, q] = near.get(h); return (!p || cmp(p, d + '\uffff') < 0) && (!q || cmp(d + ' ', q) < 0); });
  const plain = [], paths = []; for (const w of words) (w.includes('/') ? paths : plain).push(w);
  // 程序里写着的日期目录，例如 2026/1225/，只会在 resource/appRes 下面
  for (const s of paths) { const d = /^(?:resource\/appRes\/)?(\d{4}\/\d{3,4}\/)/.exec(s)?.[1]; if (d && !dirs.has('resource/appRes/' + d) && fits('resource/appRes/' + d)) dirs.add('resource/appRes/' + d); }
  const roots = [...new Set([...BASES, ...dirs])]; for (const s of paths) for (const b of roots) { const v = O.partial(b + s); for (const x of EXT) hit(O.partial(x, v), b + s + x); }
  // 官方每次构建的清单也列在里面，编号是它自己的修改时间，差一两秒
  for (const h of wanted) for (let i = 0; i < 5; i++) { const n = `version/version${times.get(h) - i}.swf`; hit(O.roll(n), n); }
  // 邻居的编号最准：同一串编号往前往后各试一段
  for (const h of wanted) for (const n of near.get(h)) for (const m of n.matchAll(/\d+/g)) if (m[0].length < 9) { const a = n.slice(0, m.index), z = n.slice(m.index + m[0].length), v = O.partial(a); for (let i = Math.max(0, +m[0] - 3000); i <= +m[0] + 3000; i++) hit(O.partial(z, O.partial(String(i), v)), a + i + z); }
  for (const d of dirs) if (fits(d)) { const v = O.partial(d); for (const w of plain) { const u = O.partial(w, v); for (const x of EXT) hit(O.partial(x, u), d + w + x); } }
  const series = new Map(); for (const n of names) if (dirs.has(n.slice(0, n.lastIndexOf('/') + 1))) for (const m of n.matchAll(/\d+/g)) if (m[0].length < 9) { const k = n.slice(0, m.index) + '\0' + n.slice(m.index + m[0].length), s = series.get(k) || series.set(k, [Infinity, 0]).get(k); s[0] = Math.min(s[0], +m[0]); s[1] = Math.max(s[1], +m[0]); }
  for (const [k, [lo, hi]] of series) { const [a, z] = k.split('\0'), v = O.partial(a); for (let i = Math.max(0, lo - 50, hi - 6000); i <= hi + 1500; i++) hit(O.partial(z, O.partial(String(i), v)), a + i + z); } return found;
}
/** 一个文件里可能是名字的词。 */
function learn(name, bytes, words) { if (!/\.(swf|xml|json|txt|js|html)$/i.test(name)) return; let list = []; try { list = O.strings(name, bytes); } catch { return; } for (const s of list) { const t = s.replace(/^https?:\/\/seer\.61\.com\//, '').replace(/^\/+/, '').split('?')[0].trim(); if (t.length > 1 && t.length < 120 && !/\s{2}|[\x00-\x1f]/.test(t)) { words.add(t); for (const p of t.split(/[\/:,;|=]+/)) if (p.length > 1 && p.length <= 70) words.add(p.trim()); } } }
/** 能读到文字的内容：ZIP 拆开，SWF 解压。 */
const content = b => { try { return b.toString('latin1', 0, 4) === 'PK\x03\x04' ? Buffer.concat([...O.entries(b)].map(e => e[1])) : O.body(b); } catch { return b; } };

async function check({ pool, get = online, log = console.log }) {
  const version = String((await get('version/zzz_config.txt', Date.now()))?.bytes || '').trim(); if (!/^\d{10}$/.test(version)) throw new Error(`官方版本号认不出来：${version.slice(0, 60)}`);
  const name = `standard/${O.release(version * 1000)}`, before = Pool.lists(pool).filter(n => n.startsWith('standard/') && n < name).at(-1); if (Pool.lists(pool).some(n => n === name || n.startsWith(name + '_'))) { log(`没有更新，官方版本还是 ${name}`); return null; } if (!before) throw new Error('池子里没有更早的标准版，没法对比');
  const old = new Map(Pool.read(pool, before).map(r => [r.file, r])), load = (rows, f) => { const r = rows.get(f); if (!r) throw new Error(`${before} 里没有 ${f}`); return fs.readFileSync(Pool.object(pool, r.hash)); };
  const swf = [...old.keys()].find(f => /^_archive\/version\d+\.swf$/.test(f)), past = O.manifest(load(old, swf || '_archive/version*.swf')), file = await get(`version/version${version}.swf`, version); if (!file) throw new Error(`官方还没有放出清单 version${version}.swf`); const now = O.manifest(file.bytes);
  if (now.size < past.size * .9) throw new Error(`新清单只有 ${now.size} 个文件，上一版有 ${past.size} 个，不像正常更新，先不动`);
  const free = fs.statfsSync(pool); if (free.bavail * free.bsize < 5e9) throw new Error('硬盘剩余不到 5 GB，先不下载'); log(`发现新版本 ${name}，上一版 ${before}`);
  const rows = new Map(), client = [...old.keys()].filter(f => f.startsWith('client/')).map(f => f.slice(7)), named = new Map(client.map(n => [O.roll(n), n])), records = new Map(load(old, '_archive/files.jsonl').toString().split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => [r.name, r]));
  const save = bytes => { const hash = sha(bytes), to = Pool.object(pool, hash); if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); const temp = `${to}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`; fs.writeFileSync(temp, bytes); fs.renameSync(temp, to); } return hash; }, put = (f, bytes) => rows.set(f, { file: f, size: bytes.length, hash: save(bytes) });
  const added = [], changed = [], same = [], gone = [], late = [], lost = [], words = new Set((old.has('_archive/words.txt') ? load(old, '_archive/words.txt').toString() : '').split('\n').filter(Boolean));
  const fetchOne = async n => {
    const r = await get(n, version); if (!r) return false; const { bytes, modified } = r, at = now.get(O.roll(n)); if (/^\s*<(!doctype )?html/i.test(bytes.toString('latin1', 0, 60)) && !/html?$/.test(n)) throw new Error(`下载失败 ${n}：得到的是网页`);
    if (modified && at && Date.parse(modified) / 1000 < at - 60) late.push(n); put('client/' + n, bytes); records.set(n, { name: n, size: bytes.length, sha256: rows.get('client/' + n).hash, modified }); learn(n, bytes, words); return true;
  };
  const redo = []; for (const n of client) { const h = O.roll(n), r = old.get('client/' + n); if (!now.has(h)) { gone.push(n); records.delete(n); } else if (past.get(h) !== now.get(h)) redo.push(n); else rows.set(r.file, r); }
  log(`改动过的 ${redo.length} 个，删掉的 ${gone.length} 个，新增的 ${[...now.keys()].filter(h => !past.has(h)).length} 个，开始下载`);
  await each(redo, 8, async n => { if (!await fetchOne(n)) { lost.push(n); records.delete(n); return; } (rows.get('client/' + n).hash === old.get('client/' + n).hash ? same : changed).push(n); });
  // 新增的文件没有名字：找到一批就下载，里面可能又写着别的名字
  const wanted = new Set([...now.keys()].filter(h => !past.has(h) && !named.has(h))), fake = new Set();
  for (let round = 1; wanted.size && round <= 6; round++) {
    const found = [...guess(wanted, around(now, named), named.values(), words, now)].filter(([, n]) => !fake.has(n)); let ok = 0; await each(found, 8, async ([h, n]) => { if (!await fetchOne(n)) { fake.add(n); return; } wanted.delete(h); named.set(h, n); added.push(n); ok++; });
    log(`第 ${round} 轮认出 ${ok} 个新文件，还有 ${wanted.size} 个没有名字`); if (!ok) break;
  }
  const dlls = [...rows.values()].filter(r => /^client\/dll\/[^/]+\.swf$/.test(r.file)).sort((a, b) => a.file < b.file ? -1 : 1).map(r => [path.basename(r.file), load(rows, r.file)]); for (const t of O.tables(load(rows, 'client/' + PREXML), dlls)) put('data/' + t.file, t.bytes);
  // 顺序固定下来，不管文件哪个先下完，不同机器留存同一版得到的列表都一样
  const near = around(now, named), sorted = list => [...list].sort((a, b) => a < b ? -1 : a > b ? 1 : 0); put(`_archive/version${version}.swf`, file.bytes); put('_archive/files.jsonl', Buffer.from(sorted(records.keys()).map(n => JSON.stringify(records.get(n))).join('\n') + '\n')); put('_archive/words.txt', Buffer.from(sorted(words).filter(w => !w.includes('/') && !/^\d+$/.test(w)).join('\n')));
  put('_archive/unnamed.json', Buffer.from(JSON.stringify([...near].map(([h, [前一个, 后一个]]) => ({ 哈希: h, 修改时间: O.time(now.get(h) * 1000), 前一个, 后一个, ...(wanted.has(h) && { 新增: true }) })), null, 1)));
  const report = compare({ name, before, old, rows, load, added, changed, same, gone, late, lost, unknown: wanted.size, unknownGone: [...past.keys()].filter(h => !now.has(h) && !gone.some(n => O.roll(n) === h)).length, unknownChanged: [...past].filter(([h, t]) => now.has(h) && now.get(h) !== t && !named.has(h)).length });
  const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', text); fs.renameSync(f + '.tmp', f); }; write(path.join(pool, 'reports', name + '.json'), JSON.stringify(report, null, 1)); write(path.join(pool, 'reports', name + '.md'), markdown(report));
  write(path.join(pool, 'lists', name + '.tsv'), [...rows.values()].sort((a, b) => a.file < b.file ? -1 : 1).map(r => `${r.file}\t${r.size}\t${r.hash}\n`).join('')); log(`已留存 ${name}：新增 ${report.added.length}，修改 ${report.changed.length}，删除 ${report.deleted.length}，报告在 reports/${name}.md`); return report;
}
/** 两版之间改了什么。 */
function compare({ name, before, old, rows, load, added, changed, same, gone, late, lost, unknown, unknownGone, unknownChanged }) {
  const size = (m, n) => m.get('client/' + n)?.size, list = a => a.filter(n => !n.startsWith('version/')).sort(), xml = m => { try { return O.objects(O.unzip(load(m, 'client/' + PREXML), 'mapobject_config.xml')); } catch { return []; } }, off = m => m.has(REMOVED) ? O.removed(load(m, REMOVED).toString()) : [];
  const key = o => JSON.stringify([o.icon, o.tip, o.type, o.target]), a = xml(old), b = xml(rows), was = new Set(a.map(key)), is = new Set(b.map(key)), offBefore = new Set(off(old).map(x => x.panel)), offNow = new Set(off(rows).map(x => x.panel));
  const hints = []; for (const n of [...changed, ...added]) if (/\.(swf|xml|json)$/i.test(n)) { const seen = new Set(old.has('client/' + n) ? O.hints(content(load(old, 'client/' + n))) : []), fresh = O.hints(content(load(rows, 'client/' + n))).filter(s => !seen.has(s)); if (fresh.length) hints.push({ file: n, texts: fresh }); }
  return { version: name, before, added: list(added).map(n => ({ file: n, size: size(rows, n) })), changed: list(changed).map(n => ({ file: n, from: size(old, n), to: size(rows, n) })), deleted: list(gone).map(n => ({ file: n, size: size(old, n) })), touched: list(same), missing: list(lost), stale: list(late),
    unnamed: { added: unknown, changed: unknownChanged, deleted: unknownGone }, removedPanels: off(rows).filter(x => !offBefore.has(x.panel)), returnedPanels: off(old).filter(x => !offNow.has(x.panel)), icons: { before: a.filter(o => !is.has(key(o))), after: b.filter(o => !was.has(key(o))) }, hints: hints.sort((x, y) => x.file < y.file ? -1 : 1), shrunk: list(changed).filter(n => size(rows, n) < size(old, n) / 2 && size(old, n) - size(rows, n) > 5000) };
}
function markdown(r) {
  const kb = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`, short = f => f.replace('module/com/robot/module/', ''), out = [`# ${r.version}`, '', `和 ${r.before} 对比。完整名单在同名的 .json 里。`, '', `| 新增 | 修改 | 删除 | 只改了日期 | 没有名字的新文件 |`, '|---:|---:|---:|---:|---:|', `| ${r.added.length} | ${r.changed.length} | ${r.deleted.length} | ${r.touched.length} | ${r.unnamed.added} |`];
  const part = (title, lines, note = '') => { if (!lines.length) return; out.push('', `## ${title}（${lines.length}）`, ...(note ? ['', note] : []), '', ...lines.slice(0, 200).map(l => '- ' + l)); if (lines.length > 200) out.push(`- 另有 ${lines.length - 200} 个，见 .json`); }, act = o => `${o.icon}“${o.tip}”：${o.type || '无'} → ${o.target}`;
  part('新出现的微端、下架提示', r.hints.flatMap(h => h.texts.map(t => `${short(h.file)}：“${t}”`)), '入口可能被换成了弹窗，原来的面板和素材多半还在上一版里。'); part('新下架的面板', r.removedPanels.map(x => `${x.panel}“${x.name}”：${x.tip}`), '在官方下架名单里新出现，文件不一定删。'); part('重新开放的面板', r.returnedPanels.map(x => `${x.panel}“${x.name}”`));
  part('场景图标：原来的', r.icons.before.map(act)); part('场景图标：现在的', r.icons.after.map(act)); part('缩小了一半以上', r.shrunk.map(short), '内容可能被清空或换成了占位。'); part('删除', r.deleted.map(f => `${short(f.file)}（${kb(f.size)}）`)); part('修改', r.changed.map(f => `${short(f.file)}（${kb(f.from)} → ${kb(f.to)}）`)); part('新增', r.added.map(f => `${short(f.file)}（${kb(f.size)}）`));
  part('清单里有、官方却下载不到', r.missing); part('下载到的可能是旧缓存', r.stale, '文件的修改时间比清单里的早。'); if (r.unnamed.added + r.unnamed.changed + r.unnamed.deleted) out.push('', `没有名字、所以没法下载的：新增 ${r.unnamed.added} 个，修改 ${r.unnamed.changed} 个，删除 ${r.unnamed.deleted} 个。`); return out.join('\n') + '\n';
}
module.exports = { check, learn, guess, around, cmp, compare, markdown };
if (require.main === module) (async () => {
  const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; }, pool = path.resolve(arg('--pool') || process.env.SEER_POOL || Pool.home()), every = Number(arg('--every') || 0), log = s => console.log(`${O.time(Date.now())} ${s}`); for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
  do { try { await check({ pool, log }); } catch (e) { log(`这次没有完成：${e.message}`); if (!every) process.exitCode = 1; } if (every) await pause(every * 3600e3); } while (every);
})();
