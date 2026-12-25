'use strict';
/**
 * 圣诞跨年活动的客户端补丁：
 *  - NieoCore 的 SysMsgCmdListener：类型 2065 的系统消息不进星际邮件，而是打开官方面板。npc 为 1～12 时是那位 NPC 的金蛋（ZadanShow），为 0 时是送礼时间表。
 *  - NpcConfig 里的圣诞老人（90002，赫鲁卡城）官方已经放好，不用改。
 *  - ZadanPanel.swf（金蛋）和 LiPinListPanel.swf（送礼时间表）是官方怀旧版的面板，只去掉写死的赛尔历年份。
 * 可重复运行，不需要 FFDec。用法: node scripts/build-festival-client.cjs [怀旧版 ZadanPanel.swf] [怀旧版 LiPinListPanel.swf]
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag, sha } = require('./lib/swf-compile.cjs');
const { Abc, cat, byte, u30, patchMethod } = require('./lib/abc-edit.cjs');
const DO_ABC = 82, EDIT_TEXT = 37, FESTIVE_MESSAGE = 2065;
const overlay = path.join(__dirname, '../deploy/baseline/client/overlay'), target = path.join(overlay, 'dll/NieoCore.swf'), panels = path.join(overlay, 'module/com/robot/module/app');
const PANELS = { // 怀旧版原文件的 sha256
    'ZadanPanel.swf': 'c0f2368c77c9356bae35575f386e68e46aa1ab7ec3688e4d00c66f02dc649f3e',
    'LiPinListPanel.swf': '4d8cdbe37d525b1686543c28fe58502a400e8553fabdeae59c2a86396af03943',
};

/** 去掉写死的年份，每年都能用。只删字，不会缺字形。 */
const ERAS = { 'ZadanPanel.swf': '为迎接赛尔历40年，', 'LiPinListPanel.swf': '赛尔历39年' };
function timeless(bytes, name) {
    const ERA = Buffer.from(ERAS[name]);
    const swf = parseSwf(bytes);
    let edited = 0;
    const tags = swf.tags.map(tag => {
        const at = tag.code === EDIT_TEXT ? tag.payload.indexOf(ERA) : -1;
        if (at < 0) return tag.raw;
        edited++;
        return longTag(EDIT_TEXT, Buffer.concat([tag.payload.subarray(0, at), tag.payload.subarray(at + ERA.length)]));
    });
    if (edited !== 1) throw new Error(name + ' 里写死年份的地方有 ' + edited + ' 处，不符合预期');
    return encodeSwf(swf, tags);
}
Object.entries(PANELS).forEach(([name, hash], i) => {
    const output = path.join(panels, name), input = process.argv[2 + i];
    if (!input) { if (!fs.existsSync(output)) throw new Error('overlay 里没有 ' + name + '，请给出怀旧版原文件'); return; }
    const bytes = fs.readFileSync(input);
    if (sha(bytes) !== hash) throw new Error(name + ' 不是预期的官方文件');
    fs.writeFileSync(output, timeless(bytes, name));
    console.log(name, '已生成');
});

const OP = { getlocal0: 0xd0, getlocal2: 0xd2, setlocal2: 0xd6, getlex: 0x60, getproperty: 0x66, findpropstrict: 0x5d, constructprop: 0x4a, callproperty: 0x46, callpropvoid: 0x4f,
    pushshort: 0x25, pushstring: 0x2c, pop: 0x29, returnvoid: 0x47, coerce: 0x80 };
const op = (name, ...args) => cat(byte(OP[name]), args);
const s24 = n => byte(n & 255, n >> 8 & 255, n >> 16 & 255);
/** if (左 == 右) { yes } else { no } */
const ifEqual = (yes, no) => { const other = no ? cat(yes, byte(0x10), s24(no.length)) : yes; return cat(byte(0x14), s24(other.length), other, no || []); };
/** if (值) { yes } else { no } */
const ifTrue = (yes, no) => { const first = cat(yes, byte(0x10), s24(no.length)); return cat(byte(0x12), s24(first.length), first, no); };

function patchListener(abc) {
    const { instance } = abc.find('SysMsgCmdListener'), known = name => {
        const i = abc.pools.multiname.findIndex((_, k) => abc.local(k + 1) === name); if (i < 0) throw new Error('缺少名字 ' + name); return i + 1;
    };
    const queue = known('msgArray'), type = known('type'), npc = known('npc'), show = known('show'), info = known('SystemMsgInfo');
    const push = abc.pools.multiname[known('push') - 1], unshift = abc.entry('multiname', cat(byte(push[0]), u30(push[1]), abc.string('unshift'))); // 和 push 同一个命名空间
    if (push[1] > 127) throw new Error('命名空间编号超出预期');
    const festive = cat(op('getlocal2'), op('getproperty', type), op('pushshort', FESTIVE_MESSAGE));
    // 活动消息排到最前面，不等玩家先读完邮件
    const received = patchMethod(abc, abc.method(instance, 'onSystemMsg').method, op('pushshort', FESTIVE_MESSAGE), (code, at) => {
        const normal = cat(op('getlocal0'), op('getproperty', queue), op('getlocal2'), op('callproperty', known('push'), 1), op('pop')), from = at(normal);
        const first = cat(op('getlocal0'), op('getproperty', queue), op('getlocal2'), op('callproperty', unshift, 1), op('pop'));
        return [{ from, to: from + normal.length, bytes: cat(festive, ifEqual(first, normal)) }];
    });
    const check = abc.method(instance, 'checkLength').method;
    const shown = patchMethod(abc, check, op('pushshort', FESTIVE_MESSAGE), code => {
        // 第一处存入 v2 的地方就是 v2 = msgArray[0]；后面那处是 shift() as SystemMsgInfo
        const stored = cat(op('coerce', info), op('setlocal2')), from = code.indexOf(stored), after = from + stored.length;
        if (from < 0 || code[from - 1] === 0x87) throw new Error('checkLength 结构不符合预期');
        const egg = cat(op('getlex', abc.name('com.robot.app.mapProcess.active', 'ZadanShow')), op('getlocal2'), op('getproperty', npc), op('callpropvoid', show, 1));
        const model = abc.name('com.robot.core.mode', 'AppModel');
        const timetable = cat(op('findpropstrict', model), op('getlex', known('ClientConfig')), op('pushstring', abc.string('LiPinListPanel')), op('callproperty', abc.name('', 'getAppModule'), 1),
            op('pushstring', abc.string('正在打开送礼时间表')), op('constructprop', model, 2), op('callpropvoid', show, 0));
        const open = cat(op('getlocal0'), op('getproperty', queue), op('callproperty', known('shift'), 0), op('pop'), op('getlocal2'), op('getproperty', npc), ifTrue(egg, timetable),
            op('getlocal0'), op('callpropvoid', known('checkLength'), 0), op('returnvoid'));
        return [{ from: after, to: after, bytes: cat(festive, ifEqual(open)) }];
    });
    const body = abc.bodies.get(check);
    if (shown && body.stack < 3) abc.splice(body.stackAt, body.stackEnd, u30(3));
    if (received !== shown) throw new Error('SysMsgCmdListener 只打了一半补丁');
    return received;
}

const source = parseSwf(fs.readFileSync(target));
let found = 0;
const tags = source.tags.map(tag => {
    if (tag.code !== DO_ABC || tag.name !== 'com/robot/app/cmd/SysMsgCmdListener') return tag.raw;
    found++;
    const at = tag.payload.indexOf(0, 4) + 1, abc = new Abc(tag.payload.subarray(at));
    if (!patchListener(abc)) return tag.raw;
    const bytes = abc.build(); new Abc(bytes); // 自检：能完整解析
    return longTag(DO_ABC, Buffer.concat([tag.payload.subarray(0, at), bytes]));
});
if (found !== 1) throw new Error('NieoCore.swf 结构不符合预期');
const changed = tags.some((raw, i) => raw !== source.tags[i].raw);
if (changed) fs.writeFileSync(target, encodeSwf(source, tags));
console.log('NieoCore.swf', changed ? '已更新' : '已是最新');
