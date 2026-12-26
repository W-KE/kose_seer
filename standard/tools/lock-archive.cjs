'use strict';
/**
 * 归档换了版本、并确认补丁和数据都没问题以后，更新 data/archive.json：node tools/lock-archive.cjs 版本号 [要加的文件...]
 * 已在表里的文件重新计算哈希；新用到的文件写在后面，路径从归档根目录算起，例如 data/RobotCoreDLL/PetXMLInfo.xml。
 */
const fs = require('node:fs'), path = require('node:path'), { archive } = require('../src/config.cjs'), Check = require('../src/archive-check.cjs');
const [version, ...more] = process.argv.slice(2); if (!version) { console.error('用法：node tools/lock-archive.cjs 版本号 [要加的文件...]'); process.exit(1); }
const old = fs.existsSync(Check.LOCK) ? Check.load().key : {}, files = [...new Set([...Object.keys(old), ...more])].sort();
fs.writeFileSync(Check.LOCK, JSON.stringify({ version, key: Object.fromEntries(files.map(f => [f, Check.sha(fs.readFileSync(path.join(archive, f)))])) }, null, 2) + '\n'); console.log(`${version}：${files.length} 个文件`);
