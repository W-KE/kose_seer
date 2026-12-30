'use strict';
/** 绝版地图与任务面板：HUD 上的“探索指南”图标打开这个自己编译的小模块，列表从 /legacy.json 读。 */
const fs = require('node:fs'), path = require('node:path');
const FILE = '/module/com/robot/module/app/LegacyMapsTaskMainPanel.swf', DATA = '/legacy.json';
const SWF = path.join(__dirname, 'LegacyMapsTaskMainPanel.swf'), JSON_FILE = path.join(__dirname, '../data/legacy.json');
module.exports = { FILE, DATA, SWF, JSON_FILE, swf: () => fs.readFileSync(SWF), json: () => fs.readFileSync(JSON_FILE, 'utf8') };
