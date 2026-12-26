'use strict';
/** 读懂官方客户端：清单、SWF、数据表、场景图标、下架名单。版本目录和更新检查共用，只解析，不联网也不写文件。 */
const zlib = require('node:zlib');
/** 北京时间，“2026-12-17 21:59”；认不出来的返回空字符串。 */
const time = s => { const d = new Date(new Date(s).getTime() + 288e5); return isNaN(d) ? '' : d.toISOString().slice(0, 16).replace('T', ' '); };
/** 官方版本名：发布的“日期_时间”，一天发布几次也不重名。 */
const release = s => time(s).replace(' ', '_').replace(':', '');
/** 官方的路径哈希，与客户端 TaomeeVersionManager.hashFileName 相同；partial 可以接着前缀往下算。 */
const partial = (s, v = 0) => { for (let i = 0; i < s.length; i++) v = Math.imul(v, 65599) + s.charCodeAt(i) | 0; return v; }, roll = s => partial(s) & 0x7fffffff;
/** 官方清单：路径哈希 → 修改时间（Unix 秒），按 Windows 目录顺序排列，没有文件名。 */
function manifest(file) { let b; try { b = zlib.inflateSync(file.subarray(8)); } catch { throw new Error('官方清单的格式变了'); } const m = new Map(); if (b.length % 8 !== 4) throw new Error('官方清单的长度不对'); for (let i = 4; i + 8 <= b.length; i += 8) m.set(b.readUInt32BE(i), b.readUInt32BE(i + 4)); return m; }
/** 解出 SWF 内容；官方主程序开头另有 7 个字节。不是 SWF 的原样返回。 */
function body(b) { for (let i = 0; i < 3; i++) { const sig = b.toString('latin1', 0, 3); if (sig === 'CWS') return zlib.inflateSync(b.subarray(8), { finishFlush: zlib.constants.Z_SYNC_FLUSH }); if (sig === 'FWS') return b.subarray(8); if (b[7] !== 0x78) return b; b = zlib.inflateSync(b.subarray(7)); } return b; }
/** ZIP 里的文件，按目录区的顺序。prexml.swf 其实是 ZIP。 */
function* entries(zip) {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06')); if (end < 0) throw new Error('不是 ZIP'); let p = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i--;) {
    const how = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20), n = zip.readUInt16LE(p + 28), at = zip.readUInt32LE(p + 42), name = zip.toString('utf8', p + 46, p + 46 + n); p += 46 + n + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
    if (name.endsWith('/')) continue; const from = at + 30 + zip.readUInt16LE(at + 26) + zip.readUInt16LE(at + 28), d = zip.subarray(from, from + size); yield [name, how ? zlib.inflateRawSync(d) : d];
  }
}
function unzip(zip, name) { for (const [n, d] of entries(zip)) if (n === name) return d.toString('utf8'); throw new Error(`压缩包里没有 ${name}`); }
/** SWF 的标签：类型和内容。 */
function* tags(d) { let p = Math.ceil((5 + 4 * (d[0] >> 3)) / 8) + 4; while (p + 2 <= d.length) { const h = d.readUInt16LE(p); p += 2; let n = h & 63; if (n === 63) { n = d.readUInt32LE(p); p += 4; } yield [h >> 6, d.subarray(p, p + n)]; if (!(h >> 6)) break; p += n; } }
/**
 * 导出服务端要用的数据表：[{ file, bytes }]。dlls 是 [文件名, 内容]，表名取自类名；prexml 里的表用原名。
 * 文件名的取法不能改，标准版按这些名字读。
 */
function tables(prexml, dlls) {
  const out = [], put = (dir, name, bytes, from) => out.push({ file: `${dir}/${name}`, bytes, from }), text = b => /^\s*(\ufeff)?\s*[<{\[]/.test(b.toString('utf8', 0, 80)), open = b => { for (const o of [0, 7]) if (b[o] === 0x78) try { return zlib.inflateSync(b.subarray(o)); } catch { /* 不是压缩的 */ } return b; };
  for (const [name, d] of entries(prexml)) put('prexml', name.split('/').pop().replace(/[^\w.-]/g, '_'), d, 'prexml: ' + name);
  for (const [file, raw] of dlls) {
    const data = new Map(), names = new Map(), used = new Set(); for (const [type, t] of tags(body(raw))) if (type === 87) data.set(t.readUInt16LE(0), t.subarray(6)); else if (type === 76) { let q = 2; for (let i = t.readUInt16LE(0); i--;) { const end = t.indexOf(0, q + 2); names.set(t.readUInt16LE(q), t.toString('utf8', q + 2, end)); q = end + 1; } }
    for (const [id, packed] of data) { const b = open(packed); if (!text(b)) continue; const full = names.get(id) || '', base = (full.split('.').pop() || 'data' + id).replace(/_(xmlClass|xmlcls|xmlCls|xml|cls|XML|Class)$/i, ''); let n = base; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base}_${k}`; used.add(n.toLowerCase()); put(file.replace('.swf', ''), n + (/^\s*(\ufeff)?\s*</.test(b.toString('utf8', 0, 80)) ? '.xml' : '.json'), b, full); }
  }
  return [...out, { file: '目录.tsv', bytes: Buffer.from('文件\t字节\t来源\n' + out.map(r => [r.file, r.bytes.length, r.from].join('\t')).join('\n')) }];
}
/** 文件里可能是文件名的字符串：SWF 取代码里的字符串和内置文本，其他取像路径的片段。 */
function strings(name, bytes) {
  const words = t => (t.match(/[\w\u4e00-\u9fff][\w\u4e00-\u9fff\/.()-]{1,90}/g) || []); if (!/\.swf$/i.test(name) || /^\s*[<{\[]/.test(bytes.toString('utf8', 0, 8).replace(/^\ufeff/, ''))) return words(bytes.toString('utf8')); if (bytes.toString('latin1', 0, 2) === 'PK') return [...entries(bytes)].flatMap(([, d]) => words(d.toString('utf8')));
  const out = []; for (const [type, t] of tags(body(bytes))) {
    if (type === 82 || type === 72) try {
      let q = 0; if (type === 82) { q = 4; while (t[q++]); } q += 4; const u = () => { let r = 0, s = 0, x; do { x = t[q++]; r |= (x & 127) << s; s += 7; } while (x & 128 && s < 35); return r >>> 0; };
      for (let k = 0; k < 2; k++) for (let i = u(); i > 1; i--) u(); const nd = u(); if (nd > 1) q += 8 * (nd - 1); for (let i = u(); i > 1; i--) { const len = u(); if (q + len > t.length) break; out.push(t.toString('utf8', q, q + len)); q += len; }
    } catch { /* 不完整的代码块 */ }
    if (type === 87) { let b = t.subarray(6); if (b[0] === 0x78) try { b = zlib.inflateSync(b); } catch { /* 不是压缩的 */ } if (/^\s*(\ufeff)?\s*[<{\[]/.test(b.toString('utf8', 0, 60))) out.push(...words(b.toString('utf8'))); }
  }
  return out;
}
const bare = s => s.replace(/<!--[\s\S]*?-->/g, ''), attrs = s => Object.fromEntries([...s.matchAll(/(\w+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2]]));
/** 场景图标点了做什么：[{ icon, tip, type, target }]。 */
const objects = xml => [...bare(xml).matchAll(/<object\s([^>]*)>([^<]+)<\/object>/g)].map(m => { const a = attrs(m[1]); return { icon: a.name, tip: a.tip || '', type: a.type || '', target: m[2].trim() }; });
/** 点了会打开面板的场景图标：[{ icon, tip, panels }]。 */
const icons = xml => objects(xml).map(o => ({ icon: o.icon, tip: o.tip, panels: /module/.test(o.type) ? o.target.split(/[;|]/).map(s => s.trim()).filter(s => /^app\//.test(s)) : [] })).filter(o => o.panels.length);
/** 官方下架名单：[{ name, panel, tip }]。注释掉的不算。 */
const removed = xml => [...bare(xml).matchAll(/<item\s([^>]*)>/g)].map(m => attrs(m[1])).filter(a => a.moduleName).map(a => ({ name: a.name || '', panel: a.moduleName.split(';').pop(), tip: a.tip || '' }));
const WORDS = ['微端', 'H5端', '互通助手', '已下架'].map(w => Buffer.from(w)), CHINESE = /(?:[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]|H5)+/g;
/** 内容里提到去微端或已下架的每一句话。先按字节找关键字，再取前后的中文，不对整个文件跑正则。 */
function hints(b) { const out = new Set(); for (const w of WORDS) for (let i = b.indexOf(w); i >= 0; i = b.indexOf(w, i + 1)) { const s = b.toString('utf8', Math.max(0, i - 90), i + 90).match(CHINESE)?.find(s => s.includes(String(w))); if (s) out.add(s); } return [...out]; }
const hint = b => hints(b)[0] || '';
module.exports = { time, release, partial, roll, manifest, body, entries, unzip, tags, tables, strings, bare, attrs, objects, icons, removed, hints, hint };
