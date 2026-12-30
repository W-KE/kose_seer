'use strict';
/**
 * 改客户端的场景图标配置。resource/xml/prexml.swf 其实是 ZIP，里面的 mapobject_config.xml 写着每个场景图标点了做什么。
 * 精灵中心的“三主宠进阶”和另外两张地图的“三主宠超进化”只剩一句“请前往微端”并跳到官网，但官方原来的面板还在归档里，这里重新接上。
 * 同一个 ZIP 里的 icon_config.xml 是常驻 HUD 图标：在“钻石任务”右边加一个“绝版地图与任务”图标，打开自己编译的 LegacyMapsTaskMainPanel。
 * 三主宠的三关考验（元素神殿）面板都在，入口被官方拆了，补场景图标。精灵收集计划不补图标：从船长室的卫兵进得去。归档里的原文件不动。
 */
const zlib = require('node:zlib');
const FILE = '/resource/xml/prexml.swf', ENTRY = 'mapobject_config.xml', ICON_ENTRY = 'icon_config.xml';
/** 官方拆掉的入口，用现成的图补成场景图标：名字，提示，点了做什么，用哪张图，排在哪个图标前面，坐标，大小。登录时图标加载拥挤，排在前面的偶尔会挤掉后面的，所以都排在官方的三主宠图标之后。 */
const APP = 'type="module">app/', TIP = '进阶：等级、学习力、天赋考验';
const ADDED = [
  ['grassMainPet', '蒙娜丽莎' + TIP, APP + 'GrassMainPetUpgradePanel', 'pet/head/2189', 'KingKongIcon" x="647"', 360, 425, .6],
  ['riverMainPet', '利爪鲁斯王' + TIP, APP + 'RiverMainPetUpgradePanel', 'pet/head/2220', 'KingKongIcon" x="647"', 450, 425, .6],
  ['fireMainPet', '炽焰金刚' + TIP, APP + 'FireMainPetUpgradePanel', 'pet/head/2221', 'KingKongIcon" x="647"', 540, 425, .6],
];
const OBJECT = '<object name="', DEFINED = OBJECT + 'threePetUpgrade" tip=';
/** 重建太空站（职业任务）和它的注入能量面板：按钮图 careerTaskBtn.swf 还在归档里，摆它的地图配置已经删掉，两个入口都补在传送舱。职业任务点了走官方控制器，没看过前置剧情的先看剧情。
 * 注入能量面板官方只从第 338 期周报进得去，用闪光聚能量的道具图放一个。 */
const CAREER = [
  ['careerTaskBtn', '重建太空站', 'type="funcWithController">com.robot.app2.mapProcess.control.CareerTaskController:open', 360, 100, 1],
  ['spaceStationEnergy', '注入能量', 'type="module">app/ElfStoryNationalReconstructionSpaceStationPanel', 290, 190, 1.5],
], CABIN = '<map id="1">';
/** [原文, 出现几次, 改成什么]。新图标写两处：点了做什么、摆在哪张地图的哪里。 */
const EDITS = [
  ['type="func">threePetRedoBtn<', 2, APP + 'ThreePetRedoPanel<'],
  [DEFINED, 1, ADDED.map(([name, tip, act]) => `${OBJECT}${name}" tip="${tip}" ${act}</object>\r\n    `).join('') + CAREER.map(([name, tip, act]) => `${OBJECT}${name}" tip="${tip}" ${act}</object>\r\n    `).join('') + DEFINED],
  [CABIN, 1, CABIN + CAREER.map(([name, , , x, y, scale]) => `\r\n      ${OBJECT}${name}" x="${x}" y="${y}" isFlipHorizontally="0" scale="${scale}" time="" countID=""/>`).join('')],
  ...[...new Set(ADDED.map(v => v[4]))].map(near => [OBJECT + near, 1, ADDED.filter(v => v[4] === near).map(([name, , , , , x, y, scale]) => `${OBJECT}${name}" x="${x}" y="${y}" isFlipHorizontally="0" scale="${scale}" time="" countID=""/>\r\n      `).join('') + OBJECT + near]),
];
/** 新图标的图：地址 → 归档里顶替的文件。 */
const ALIASES = Object.fromEntries([...ADDED.map(([name, , , image]) => [name, image]), ['spaceStationEnergy', 'item/doodle/icon/1700857']].map(([name, image]) => [`/resource/forApp/mapobj/${name}.swf`, `/resource/${image}.swf`]));
const crc32 = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 8; k--;) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
/** 换掉 ZIP 里一个文件的内容，其余文件的压缩数据原样搬过来。 */
function replaceEntry(zip, name, change) {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06')); if (end < 0) throw new Error('不是 ZIP'); const count = zip.readUInt16LE(end + 10), files = [], heads = []; let p = zip.readUInt32LE(end + 16), at = 0, found = false;
  for (let i = 0; i < count; i++) {
    const n = zip.readUInt16LE(p + 28), size = 46 + n + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32), head = Buffer.from(zip.subarray(p, p + size)), local = zip.readUInt32LE(p + 42), title = head.subarray(46, 46 + n); p += size;
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28); let data = zip.subarray(from, from + head.readUInt32LE(20));
    if (title.toString() === name) { const old = head.readUInt16LE(10) ? zlib.inflateRawSync(data) : data, text = change(old); data = zlib.deflateRawSync(text); found = true; head.writeUInt16LE(8, 10); head.writeUInt32LE(crc32(text), 16); head.writeUInt32LE(data.length, 20); head.writeUInt32LE(text.length, 24); }
    head.writeUInt16LE(head.readUInt16LE(8) & ~8, 8); head.writeUInt32LE(at, 42); // 长度直接写在文件头里，不用尾随的数据描述
    const start = Buffer.alloc(30); start.write('PK\x03\x04', 'latin1'); head.copy(start, 4, 6, 30); files.push(start, title, data); heads.push(head); at += 30 + n + data.length;
  }
  if (!found) throw new Error(`没有 ${name}`); const dir = Buffer.concat(heads), tail = Buffer.from(zip.subarray(end)); tail.writeUInt32LE(dir.length, 12); tail.writeUInt32LE(at, 16); return Buffer.concat([...files, dir, tail]);
}
/** HUD 图标：在“钻石任务”后面插一项，点开绝版地图与任务面板。 */
const HUD_LINE = '<icon direction="right_bar" shownewseer="0" priority="2" exMapList="50000" ui="SeerTrainLog_icon" tips="钻石任务" initfunc="" mouseClickFunc="app:DiamondTask2022MainPanel"/>';
const HUD_ADDED = '<icon direction="right_bar" shownewseer="0" priority="3" exMapList="50000" ui="TanSuoZhiNan_icon" tips="绝版地图与任务" initfunc="" mouseClickFunc="app:LegacyMapsTaskMainPanel"/>';
function hud(b) { const s = b.toString('utf8'); if (s.split(HUD_LINE).length !== 2) throw new Error('图标配置与预期不同'); return Buffer.from(s.replace(HUD_LINE, HUD_LINE + '\r\n\t' + HUD_ADDED)); }
/** raw 为官方文件原文，返回改好的 ZIP。 */
const fix = raw => replaceEntry(replaceEntry(raw, ENTRY, b => { let s = b.toString('utf8'); for (const [from, n, to] of EDITS) { if (s.split(from).length !== n + 1) throw new Error('场景配置与预期不同'); s = s.replaceAll(from, () => to); } return Buffer.from(s); }), ICON_ENTRY, hud);
module.exports = { FILE, ENTRY, ICON_ENTRY, ALIASES, fix, replaceEntry };
