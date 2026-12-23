/**
 * 把 src/ 编译成 dist/。src/ 是源码，dist/ 只由本脚本生成，不要手改。
 *
 * 用法:
 *   node scripts/build-dist.js           编译并更新 dist/
 *   node scripts/build-dist.js --check   只核对：编译结果的运行文件必须与 dist/ 一致，不写 dist/
 *   node scripts/build-dist.js --accept-type-errors   把当前类型错误记为已知
 *
 * src/ 是 TS 与 JS 混合：.ts 由 tsc 编译；尚未转成 TS 的 .js 以及 .json/.cjs 原样复制。
 * 已知类型错误记在 scripts/known-type-errors.json，出现新的错误时构建失败；修掉后重跑 --accept-type-errors。
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const KNOWN = path.join(__dirname, 'known-type-errors.json');
const check = process.argv.includes('--check');
const accept = process.argv.includes('--accept-type-errors');

const walk = dir => fs.existsSync(dir)
  ? fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter(e => e.isFile())
    .map(e => path.relative(dir, path.join(e.parentPath, e.name)).replace(/\\/g, '/'))
  : [];
// Windows 检出是 CRLF，比较时统一成 LF
const lf = text => text.replace(/\r\n/g, '\n');
const isRuntime = file => /\.(js|cjs|json)$/.test(file);

// 1. tsc，输出收在内存里
const configPath = path.join(ROOT, 'tsconfig.json');
const config = ts.getParsedCommandLineOfConfigFile(configPath, { outDir: DIST }, {
  ...ts.sys, onUnRecoverableConfigFileDiagnostic: d => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); },
});
const program = ts.createProgram(config.fileNames, config.options);
const output = new Map();
const verbatim = walk(SRC).filter(isRuntime);
const verbatimJs = new Set(verbatim.filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)));
const emitted = program.emit(undefined, (file, text) => {
  const rel = path.relative(DIST, file).replace(/\\/g, '/');
  if (!verbatimJs.has(rel.replace(/(\.d\.ts|\.js)(\.map)?$/, ''))) output.set(rel, text);
});

// 2. 类型错误只许减少。不记行号，改动别处不会误报。
const errors = {};
const details = new Map();
for (const d of [...config.errors, ...ts.getPreEmitDiagnostics(program), ...emitted.diagnostics]) {
  if (d.category !== ts.DiagnosticCategory.Error) continue;
  const message = ts.flattenDiagnosticMessageText(d.messageText, ' ')
    .split(ROOT.replace(/\\/g, '/') + '/').join(''); // 去掉本机绝对路径，换目录也能对上
  const file = d.file ? path.relative(ROOT, d.file.fileName).replace(/\\/g, '/') : '(config)';
  const key = `${file} TS${d.code} ${message}`;
  errors[key] = (errors[key] || 0) + 1;
  const line = d.file ? `:${d.file.getLineAndCharacterOfPosition(d.start).line + 1}` : '';
  details.set(key, [...(details.get(key) || []), `${file}${line} TS${d.code} ${message}`]);
}
const total = Object.values(errors).reduce((a, b) => a + b, 0);
if (accept) {
  const sorted = Object.fromEntries(Object.entries(errors).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(KNOWN, JSON.stringify(sorted, null, 2) + '\n');
}
const known = fs.existsSync(KNOWN) ? JSON.parse(fs.readFileSync(KNOWN, 'utf8')) : {};
const fresh = Object.keys(errors).filter(k => errors[k] > (known[k] || 0));
if (fresh.length) {
  console.error('新的类型错误（dist 未改动）：');
  for (const k of fresh) for (const line of details.get(k)) console.error('  ' + line);
  process.exit(1);
}
console.log(`类型检查：无新增错误，已知 ${total} 个`);

// 3. 未转换的文件原样带上
for (const file of verbatim) output.set(file, fs.readFileSync(path.join(SRC, file), 'utf8'));

// 4. 与 dist 比较。--check 只看运行文件；.d.ts 和 .map 不影响运行。
const existing = walk(DIST);
const changed = [...output].filter(([file, text]) => {
  const target = path.join(DIST, file);
  return !fs.existsSync(target) || lf(fs.readFileSync(target, 'utf8')) !== lf(text);
}).map(([file]) => file);
// 未转换的 .js 旁边可能还留着旧的 .d.ts/.map，不动它们
const stale = existing.filter(file => !output.has(file)
  && !(!isRuntime(file) && verbatimJs.has(file.replace(/(\.d\.ts|\.js)(\.map)?$/, ''))));

if (check) {
  const bad = [...changed.filter(isRuntime).map(f => `不同或缺少  ${f}`), ...stale.filter(isRuntime).map(f => `src 中没有  ${f}`)];
  if (bad.length) {
    console.error(`dist 与 src 不一致，共 ${bad.length} 个：\n  ${bad.join('\n  ')}\n请改 src 后运行 npm run build。`);
    process.exit(1);
  }
  console.log(`dist 与 src 一致：${[...output.keys()].filter(isRuntime).length} 个运行文件`);
} else {
  for (const file of changed) {
    const target = path.join(DIST, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, lf(output.get(file)));
  }
  for (const file of stale) fs.unlinkSync(path.join(DIST, file));
  console.log(`dist 已更新：写入 ${changed.length} 个，删除 ${stale.length} 个`);
}
