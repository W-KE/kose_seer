'use strict';
/**
 * 归档换了版本、并确认补丁和数据都没问题以后，更新 data/archive.json：node tools/lock-archive.cjs 官方版本日期 [要加的文件...]
 * 日期是官方清单的发布日期（北京时间），例如 2026-12-17；同一天有两版就加上时间，例如 2025-03-07_1428。归档只是补了文件的，日期不变。
 * 已在表里的文件重新计算哈希；新用到的文件写在后面，路径从归档根目录算起，例如 data/RobotCoreDLL/PetXMLInfo.xml。
 */
const fs = require('node:fs'), path = require('node:path'), { archive } = require('../src/config.cjs'), Check = require('../src/archive-check.cjs');
const [version, ...more] = process.argv.slice(2); if (!/^\d{4}-\d\d-\d\d(_\d{4})?$/.test(version)) { console.error('用法：node tools/lock-archive.cjs 官方版本日期 [要加的文件...]，日期写成 2026-12-17'); process.exit(1); }
const old = fs.existsSync(Check.LOCK) ? Check.load().key : {}, files = [...new Set([...Object.keys(old), ...more])].sort();
fs.writeFileSync(Check.LOCK, JSON.stringify({ version, key: Object.fromEntries(files.map(f => [f, Check.sha(fs.readFileSync(path.join(archive, f)))])) }, null, 2) + '\n'); console.log(`${version}：${files.length} 个文件`);
