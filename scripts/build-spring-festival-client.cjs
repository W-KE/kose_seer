'use strict';
/**
 * 春节的客户端补丁（NieoCore.swf），在 build-festival-client.cjs 之后运行：
 *  - MapProcess_1（传送舱）：1、2 月点卫兵（对话框里是 HELP 机器人）会先问要不要看稀有精灵大拜年时刻表，再发 1109。收到回应后走客户端里原有、但已经没有入口的 onUseInviter。
 *  - SysMsgCmdListener：2065 类型、编号 13 的系统消息在当前地图上画一封精灵邀请函（消息内容是「x,y」），点到后发 2065（13）。
 *  - OgreXMLInfo：精灵广场（34）和精灵太空站左翼（108）原来没有野怪站位，补上，来拜年的果冻鸭和依卢才画得出来。
 *  - MapProcess_34（精灵广场）：去掉两处对 TaskController_28 里不存在的方法的调用。原来离开这张图就会报错，一开战画面就卡住。
 * 另外把官方怀旧版的时刻表面板 PetTimePanel.swf 原样放进 overlay（现有资源站上没有）。
 * 可重复运行，不需要 FFDec。用法: node scripts/build-spring-festival-client.cjs [怀旧版客户端目录]
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag, sha } = require('./lib/swf-compile.cjs');
const { Abc, cat, byte, patchMethod } = require('./lib/abc-edit.cjs');
const { invitation } = require('../deploy/baseline/app/config/data/json/festivals.json').spring;
const DO_ABC = 82, BINARY = 87, SYMBOLS = 76, FESTIVE_MESSAGE = 2065, INVITATION = 13, SCHEDULE = 1109;
const overlay = path.join(__dirname, '../deploy/baseline/client/overlay'), target = path.join(overlay, 'dll/NieoCore.swf');
const PANEL = 'module/com/robot/module/app/PetTimePanel.swf', PANEL_HASH = '55b9d48af143e97afc31ffd0326ba0cbe95ec8f2b72055ef5d5c8fd3ca0d73ae';
const POSITIONS = { // 九个站位，都在能走到的地面上
    34: '300,460|420,470|560,460|640,440|250,430|330,400|660,390|240,390|700,460',
    108: '300,420|400,440|500,450|600,440|350,470|400,340|560,320|650,470|480,400',
};

const panel = path.join(overlay, PANEL), bytes = fs.readFileSync(process.argv[2] ? path.join(process.argv[2], PANEL) : panel);
if (sha(bytes) !== PANEL_HASH) throw new Error(PANEL + ' 不是预期的官方文件');
if (process.argv[2]) { fs.writeFileSync(panel, bytes); console.log(PANEL, '已放入 overlay'); }

const OP = { getlocal0: 0xd0, getlocal1: 0xd1, getlocal2: 0xd2, getlocal3: 0xd3, setlocal2: 0xd6, getlex: 0x60, getproperty: 0x66, setproperty: 0x61, findpropstrict: 0x5d, constructprop: 0x4a, callproperty: 0x46,
    callpropvoid: 0x4f, pushshort: 0x25, pushbyte: 0x24, pushint: 0x2d, pushstring: 0x2c, pushtrue: 0x26, lessthan: 0xad, nop: 0x02, returnvoid: 0x47 };
const op = (name, ...args) => cat(byte(OP[name]), args);
const s24 = n => byte(n & 255, n >> 8 & 255, n >> 16 & 255);
/** if (值) { yes } ，yes 自己负责返回 */
const ifTrue = yes => cat(byte(0x12), s24(yes.length), yes);
function known(abc, name) { const i = abc.pools.multiname.findIndex((_, k) => abc.local(k + 1) === name); if (i < 0) throw new Error('缺少名字 ' + name); return i + 1; }

function patchCabin(abc) {
    const { instance } = abc.find('MapProcess_1');
    if (abc.has(instance, 'springTimetable')) return false;
    const member = name => abc.name('', name), text = value => op('pushstring', abc.string(value)), self = name => cat(op('getlocal0'), op('getproperty', member(name)));
    const Tip = known(abc, 'NpcTipDialog'), Socket = known(abc, 'SocketConnection');
    const robot = cat(op('getlocal0'), op('getproperty', known(abc, 'conLevel')), text('wbNpc'), op('callproperty', member('getChildByName'), 1));
    const listen = name => cat(op('getlex', Socket), op('pushshort', SCHEDULE), op('getlocal0'), op('getproperty', known(abc, 'onUseInviter')), op('callpropvoid', member(name), 2));
    abc.addMethods(instance, [
        { name: 'springTimetable', stack: 3, code: cat(listen('addCmdListener'), op('getlex', Socket), op('pushshort', SCHEDULE), op('callpropvoid', member('send'), 1)) },
        { name: 'springHelp', stack: 2, code: cat(op('getlex', known(abc, 'HelpManager')), op('pushbyte', 0), op('callpropvoid', member('show'), 1)) },
    ]);
    // 进传送舱时客户端本来就会问服务器时间（v3 是日期），顺便记下是不是 1、2 月
    abc.append(abc.method(instance, 'onTimeHandler').method, cat(robot, op('getlocal3'), op('callproperty', member('getMonth'), 0), op('pushbyte', 2), op('lessthan'), op('setproperty', member('spring'))), 4);
    abc.append(abc.method(instance, 'destroy').method, listen('removeCmdListener'), 3);
    const help = abc.method(instance, 'showWBTask').method, body = abc.bodies.get(help);
    const ask = cat(op('getlex', Tip), text('稀有精灵大拜年开始准备啦！要查看大拜年时刻表吗？'), self('springTimetable'), self('springHelp'), op('getlex', Tip), op('getproperty', member('HELPMACH')),
        op('callpropvoid', member('showAnswer'), 4), op('returnvoid'));
    patchMethod(abc, help, text('wbNpc'), () => [{ from: 2, to: 2, bytes: cat(robot, op('getproperty', member('spring')), ifTrue(ask)) }]); // 2 是跳过 getlocal0 pushscope
    abc.splice(body.stackAt, body.stackEnd, byte(6));
    return true;
}

function patchListener(abc) {
    const { instance } = abc.find('SysMsgCmdListener');
    if (abc.has(instance, 'festivePanel')) return false;
    const member = name => abc.name('', name), info = known(abc, 'SystemMsgInfo'), show = known(abc, 'show');
    const ZadanShow = abc.name('com.robot.app.mapProcess.active', 'ZadanShow'), Sprite = abc.name('flash.display', 'Sprite'), Mouse = abc.name('flash.events', 'MouseEvent');
    const npc = cat(op('getlocal1'), op('getproperty', known(abc, 'npc')));
    const egg = cat(op('getlex', ZadanShow), op('getlocal2'), op('getproperty', known(abc, 'npc')), op('callpropvoid', show, 1));
    const place = axis => cat(op('getlocal2'), op('getlocal1'), op('getproperty', known(abc, 'msg')), op('pushstring', abc.string(',')), op('callproperty', member('split'), 1),
        op('callproperty', member(axis ? 'pop' : 'shift'), 0), op('setproperty', member(axis ? 'y' : 'x')));
    const hide = cat(op('findpropstrict', Sprite), op('constructprop', Sprite, 0), op('setlocal2'), place(0), place(1),
        op('getlocal2'), op('pushtrue'), op('setproperty', member('buttonMode')),
        op('getlocal2'), op('getlex', Mouse), op('getproperty', member('CLICK')), op('getlocal0'), op('getproperty', member('pickInvitation')), op('callpropvoid', member('addEventListener'), 2),
        op('getlex', abc.name('com.robot.core.manager', 'MapManager')), op('getproperty', member('currentMap')), op('getproperty', member('depthLevel')), op('getlocal2'), op('callpropvoid', member('addChild'), 1),
        op('getlex', abc.name('org.taomee.manager', 'ResourceManager')), op('getlex', abc.name('com.robot.core.config.xml', 'ItemXMLInfo')), op('pushint', abc.int(invitation.itemId)), op('callproperty', member('getIconURL'), 1),
        op('getlocal2'), op('getproperty', member('addChild')), op('callpropvoid', member('getResource'), 2), op('returnvoid'));
    abc.addMethods(instance, [
        { name: 'festivePanel', params: [info], locals: 1, stack: 4, code: cat(npc, op('pushbyte', INVITATION), byte(0xab), ifTrue(hide),
            op('getlex', ZadanShow), npc, op('callpropvoid', show, 1)) },
        { name: 'pickInvitation', params: [Mouse], stack: 3, code: cat(op('getlex', abc.name('org.taomee.utils', 'DisplayUtil')), op('getlocal1'), op('getproperty', member('currentTarget')), op('callpropvoid', member('removeForParent'), 1),
            op('getlex', known(abc, 'SocketConnection')), op('pushshort', FESTIVE_MESSAGE), op('pushbyte', INVITATION), op('callpropvoid', member('send'), 2)) },
    ]);
    // 原来直接开金蛋的地方改成调用 festivePanel；用空指令补齐长度，跳转距离不变
    const call = cat(op('getlocal0'), op('getlocal2'), op('callpropvoid', member('festivePanel'), 1));
    if (!patchMethod(abc, abc.method(instance, 'checkLength').method, call, (code, at) => [{ from: at(egg), to: at(egg) + egg.length, bytes: cat(call, Buffer.alloc(egg.length - call.length, OP.nop)) }])) throw new Error('SysMsgCmdListener 只打了一半补丁');
    return true;
}

/** 离开精灵广场时调用的 TaskController_28.destroy(this)、点石头时的 onStone(this) 在这个客户端里都不存在，换成等长的空指令。 */
function patchPlaza(abc) {
    const { instance } = abc.find('MapProcess_34'), prefix = cat(op('getlex', known(abc, 'TaskController_28')), op('getlocal0'), byte(OP.callpropvoid)), mark = Buffer.alloc(prefix.length + 3, OP.nop);
    return ['destroy', 'onClickShitou'].map(name => patchMethod(abc, abc.method(instance, name).method, mark, (code, at) => {
        const from = at(prefix), to = from + mark.length; // 后面是两字节的方法名编号和一个参数
        if (code[to - 1] !== 1) throw new Error('MapProcess_34.' + name + ' 的调用形状不符合预期');
        return [{ from, to, bytes: mark }];
    })).some(Boolean);
}

const source = parseSwf(fs.readFileSync(target)), PATCHES = { 'com/robot/app/mapProcess/MapProcess_1': patchCabin, 'com/robot/app/cmd/SysMsgCmdListener': patchListener, 'com/robot/app/mapProcess/MapProcess_34': patchPlaza };
const symbol = (() => {
    for (const { code, payload } of source.tags) if (code === SYMBOLS) for (let n = payload.readUInt16LE(0), p = 2; n--;) {
        const end = payload.indexOf(0, p + 2); if (payload.toString('utf8', p + 2, end) === 'com.robot.core.config.xml.OgreXMLInfo_xmlClass') return payload.readUInt16LE(p); p = end + 1;
    }
})();
let seen = 0;
const tags = source.tags.map(tag => {
    if (tag.code === BINARY && tag.payload.readUInt16LE(0) === symbol) {
        seen++;
        const xml = tag.payload.toString('utf8', 6), end = xml.indexOf('</ogre>'), section = xml.slice(0, end), items = Object.entries(POSITIONS).map(([id, list]) => `<item id="${id}" pList="${list}"></item>`);
        const missing = items.filter(item => !section.includes(item)); if (!missing.length) return tag.raw;
        // 重跑时换掉旧的站位
        const kept = Object.keys(POSITIONS).reduce((text, id) => text.replace(new RegExp(`\\s*<item id="${id}" pList="[^"]*"></item>`), ''), section).trimEnd();
        return longTag(BINARY, Buffer.concat([tag.payload.subarray(0, 6), Buffer.from(kept + items.map(item => '\r\n    ' + item).join('') + '\r\n  ' + xml.slice(end))]));
    }
    const patch = tag.code === DO_ABC && PATCHES[tag.name];
    if (!patch) return tag.raw;
    seen++;
    const at = tag.payload.indexOf(0, 4) + 1, abc = new Abc(tag.payload.subarray(at));
    if (!patch(abc)) return tag.raw;
    const built = abc.build(); new Abc(built); // 自检：能完整解析
    return longTag(DO_ABC, Buffer.concat([tag.payload.subarray(0, at), built]));
});
if (seen !== 4) throw new Error('NieoCore.swf 结构不符合预期');
const changed = tags.some((raw, i) => raw !== source.tags[i].raw);
if (changed) fs.writeFileSync(target, encodeSwf(source, tags));
console.log('NieoCore.swf', changed ? '已更新' : '已是最新');
