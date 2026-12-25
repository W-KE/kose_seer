#!/usr/bin/env node
'use strict';
/** 把已注册的账号设为后台管理员：docker exec seer-standard gm-admin 邮箱；撤销：docker exec seer-standard gm-admin --remove 邮箱 */
const { Accounts } = require('../src/accounts.cjs'), args = process.argv.slice(2), remove = args[0] === '--remove', email = args[remove ? 1 : 0];
if (!email) { console.error('用法：gm-admin 邮箱 或 gm-admin --remove 邮箱'); process.exit(1); }
const all = new Accounts(), user = all.byEmail(email); if (!user) { console.error(`没有找到这个账号，请先在网页注册：${email}`); process.exit(1); }
try { all.setAdmin(user.uid, !remove); console.log((remove ? '已撤销管理员：' : '已设为管理员：') + user.email); } catch (e) { console.error(e.message); process.exit(1); }
