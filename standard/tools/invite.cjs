#!/usr/bin/env node
'use strict';
/** 生成一个 7 天内有效、只能用一次的注册邀请码：docker exec seer-standard invite */
const { Accounts } = require('../src/accounts.cjs');
const code = new Accounts().invite({ note: '命令行' });
console.log(`注册邀请码：${code}\n打开 http://服务器地址:${process.env.PORT || 18770}/register#invite=${code} 注册`);
