'use strict';
/**
 * 赛尔任务档案的“最新活动”页图。官方归档里没有这个文件，而客户端关闭面板时一定要用到它，缺了就报错，
 * 任务列表里的“现在就去”全都点不动。这里生成一个空的顶上：item 类，里面有 party（内含 content）和 tab 两个空影片。
 */
const FILE = '/resource/forApp/dynamicClip/lastestActs.swf';
const u16 = n => [n & 255, n >> 8], u32 = n => [...u16(n & 65535), ...u16(n >>> 16)], text = s => [...Buffer.from(s), 0], str = s => [s.length, ...Buffer.from(s)];
const tag = (code, body) => [...u16(code << 6 | 63), ...u32(body.length), ...body], END = [0, 0], SHOW = [...u16(1 << 6)];
/** 空影片，或放了几个有名字的子影片：children 是 [[编号, 名字]]。 */
const sprite = (id, children = []) => tag(39, [...u16(id), ...u16(1), ...children.flatMap(([child, name], i) => tag(26, [0x22, ...u16(i + 1), ...u16(child), ...text(name)])), ...SHOW, ...END]);
/** 只有一个动态类 item，继承 MovieClip。 */
const abc = [
  ...u16(16), ...u16(46), 0, 0, 0, 4, ...str('flash.display'), ...str('MovieClip'), ...str('item'),
  3, 0x16, 1, 0x16, 0, 0, 3, 7, 1, 2, 7, 2, 3, // 命名空间 flash.display、公共；名字 MovieClip、item
  3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // 三个方法：构造、类初始化、脚本初始化
  1, 2, 1, 0, 0, 0, 0, 1, 0, 1, 2, 1, 2, 4, 1, 0, // 实例、类、脚本（特征：类 item）
  3, 0, 1, 1, 9, 10, 6, 0xd0, 0x30, 0xd0, 0x49, 0, 0x47, 0, 0, // getlocal0 pushscope getlocal0 constructsuper returnvoid
  1, 1, 1, 9, 10, 3, 0xd0, 0x30, 0x47, 0, 0,
  2, 2, 1, 1, 9, 15, 0xd0, 0x30, 0x65, 0, 0x60, 1, 0x30, 0x60, 1, 0x58, 0, 0x1d, 0x68, 2, 0x47, 0, 0,
];
function build() {
  const body = [0, ...u16(24 << 8), ...u16(1), ...tag(69, u32(8)), ...sprite(1), ...sprite(2, [[1, 'content']]), ...sprite(3, [[2, 'party'], [1, 'tab']]), ...tag(82, [...u32(1), 0, ...abc]), ...tag(76, [...u16(1), ...u16(3), ...text('item')]), ...SHOW, ...END];
  return Buffer.from([...Buffer.from('FWS'), 10, ...u32(body.length + 8), ...body]);
}
module.exports = { FILE, build };
