'use strict';
const path = require('node:path');
const root = path.join(__dirname, '..');
/** 官方客户端归档（只读）。不进仓库，换位置时用环境变量指定。 */
const archive = process.env.SEER_STANDARD_DIR || path.resolve(root, '../../seer-standard');
module.exports = {
  root, archive,
  client: path.join(archive, 'client'),
  generated: path.join(root, 'generated'),
  save: process.env.SEER_STANDARD_SAVE || path.join(root, 'save'),
  /** 界面里的通用字体（_sans）用的中文字体，直接读系统自带的，不进仓库。 */
  font: process.env.SEER_STANDARD_FONT || path.join(process.env.WINDIR || 'C:/Windows', 'Fonts/simhei.ttf'),
  /** 上面那个字体文件的英文名，页面按名字使用它。换字体时要一起改。 */
  fontName: process.env.SEER_STANDARD_FONT_NAME || 'SimHei',
  /** 默认只允许本机访问；容器里设为 0.0.0.0。 */
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 18770),
  /** 客户端看到“10.1.”开头的地址会直接显示服务器列表，不再二次拉取；网页端把它转到本机。 */
  gameHost: '10.1.0.1', gamePort: 1863,
  userId: 100001,
};
