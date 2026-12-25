'use strict';
/**
 * 按代码块合并两份客户端 SWF：别人改过、我们没改的 DoABC 直接取别人的，两边都改过的报错停下。不需要 FFDec。
 * 用法: node scripts/merge-client-tags.cjs <共同底版.swf> <别人的.swf> <我们的.swf，原地更新>
 */
const fs = require('node:fs');
const { parseSwf, encodeSwf } = require('./lib/swf-compile.cjs');
const [baseFile, theirsFile, oursFile] = process.argv.slice(2);
if (!oursFile) { console.error('用法: node scripts/merge-client-tags.cjs <共同底版.swf> <别人的.swf> <我们的.swf>'); process.exit(1); }
const [base, theirs, ours] = [baseFile, theirsFile, oursFile].map(file => parseSwf(fs.readFileSync(file)));
const key = tag => `${tag.code}:${tag.name}`;
if (base.tags.length !== theirs.tags.length) throw new Error('别人的文件增删过标签，不能按块合并');
const changes = [];
base.tags.forEach((tag, i) => {
  const next = theirs.tags[i];
  if (key(tag) !== key(next)) throw new Error('标签顺序不一致：' + key(tag));
  if (tag.payload.equals(next.payload)) return;
  if (tag.code !== 82 || !tag.name) throw new Error('只能合并有名字的代码块：' + key(tag));
  const at = ours.tags.findIndex(own => key(own) === key(tag));
  if (at < 0) throw new Error('我们的文件里没有 ' + tag.name);
  if (ours.tags[at].payload.equals(next.payload)) return;
  if (!ours.tags[at].payload.equals(tag.payload)) throw new Error('两边都改过，要手工合并：' + tag.name);
  changes.push({ at, next });
});
if (!changes.length) console.log('已是最新');
else {
  const raws = ours.tags.map(tag => tag.raw);
  for (const { at, next } of changes) { raws[at] = next.raw; console.log('合并', next.name); }
  fs.writeFileSync(oursFile, encodeSwf(ours, raws));
}
