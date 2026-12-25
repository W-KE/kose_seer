'use strict';
/**
 * 冰系精灵争霸赛的客户端补丁（NieoCore.swf）：
 *  - MapProcess_51（斯诺星）：点场上的 NPC 可以看开幕式、挑战三族勇士、看比赛规则和斯诺冰牌。开幕式和规则用的是客户端里原有的 TaskController_62。
 *  - 同一个 NPC 头顶的话原来写死「已经闭幕」，改成每年都成立的说法。
 *  - PetListController：战绩榜和人气榜原来只在 2010 年能打开，改成 2010 年起都能打开。
 * 另外把官方怀旧版的开幕动画、规则书、冰牌面板和两张榜单原样放进 overlay（现有资源站上没有这几个文件）。
 * 可重复运行，不需要 FFDec。用法: node scripts/build-ice-king-client.cjs [怀旧版客户端目录]
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag, sha } = require('./lib/swf-compile.cjs');
const { Abc, cat, byte, patchMethod } = require('./lib/abc-edit.cjs');
const season = require('../deploy/baseline/app/config/data/json/festivals.json').iceKing;
const DO_ABC = 82, overlay = path.join(__dirname, '../deploy/baseline/client/overlay'), target = path.join(overlay, 'dll/NieoCore.swf');
const FILES = { // 怀旧版原文件的 sha256
    'resource/bounsMovie/joinin.swf': '8bd3a0ea9c054f8923992d76b82971a5ea2cd015387b29b1f55fbe77ddb7fc6d',
    'resource/book/gamerule.swf': 'e8f35a373a7e114c0545a62ab7b104f8d34508ba2ff859a86cb4e90b739b2759',
    'module/com/robot/module/task/Task62Panel.swf': '15496e2964b06942b944c74cec2e6e9de4f6297fc5cf9197d58ec6e6576bc51d',
    'module/com/robot/module/app/IcePetScroeList.swf': 'f04598d81c1ba72363fe7000ba52ab2441ece0a93dfe1804a6934b729583e73b',
    'module/com/robot/module/app/IcePetHotList.swf': '00991a72ccdf8223d2a930fc5a2332ea381efa23396cd8c88a72dbc2c4debbad',
};
for (const [file, hash] of Object.entries(FILES)) {
    const output = path.join(overlay, file), input = process.argv[2] ? path.join(process.argv[2], file) : output;
    const bytes = fs.readFileSync(input);
    if (sha(bytes) !== hash) throw new Error(file + ' 不是预期的官方文件');
    if (input !== output) { fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, bytes); console.log(file, '已放入 overlay'); }
}

const OP = { getlocal0: 0xd0, getlex: 0x60, getproperty: 0x66, findpropstrict: 0x5d, constructprop: 0x4a, callpropvoid: 0x4f, callproperty: 0x46, pushshort: 0x25, pushbyte: 0x24, pushstring: 0x2c,
    newarray: 0x56, setproperty: 0x61, pushtrue: 0x26 };
const op = (name, ...args) => cat(byte(OP[name]), args);
const IRIS = 4, MILU_CHIEF = 555;
const dates = `${season.start.month}月${season.start.day}日到${season.end.month}月${season.end.day}日`;

function patchSnowStar(abc) {
    const cls = abc.find('MapProcess_51'), { instance } = cls;
    if (abc.has(instance, 'iceKingMenu')) return false;
    const member = name => abc.name('', name), text = value => op('pushstring', abc.string(value)), self = name => cat(op('getlocal0'), op('getproperty', member(name)));
    const NpcDialog = abc.name('com.robot.core.npc', 'NpcDialog'), Task = abc.name('com.robot.app.task.control', 'TaskController_62');
    const Fight = abc.name('com.robot.app.fightNote', 'FightInviteManager'), Model = abc.name('com.robot.core.mode', 'AppModel'), Config = abc.name('com.robot.core.config', 'ClientConfig');
    /** NpcDialog.show(头像, [台词], [选项…], [处理方法…]) */
    const dialog = (npc, line, choices) => cat(op('getlex', NpcDialog), op('pushshort', npc), text(line), op('newarray', 1),
        choices.map(([label]) => text(label)), op('newarray', choices.length), choices.map(([, method]) => self(method)), op('newarray', choices.length), op('callpropvoid', member('show'), 4));
    const event = abc.name('flash.events', 'MouseEvent');
    const fighters = season.warriors.map((warrior, i) => ({ ...warrior, method: 'iceKingFight' + (i + 1) }));
    abc.addMethods(instance, [
        { name: 'iceKingMenu', params: [event], stack: 12, code: dialog(IRIS, '带上冰系精灵玩小游戏、挑战三族勇士，都能赢得斯诺冰牌！',
            [['我要报名，去看开幕式！', 'iceKingOpening'], ['我要挑战三族勇士！', 'iceKingWarriors'], ['给我讲讲比赛规则', 'iceKingRules'], ['看看我的斯诺冰牌', 'iceKingMedals']]) },
        { name: 'iceKingOpening', stack: 1, code: cat(op('getlex', Task), op('callpropvoid', member('start'), 0)) },
        { name: 'iceKingRules', stack: 1, code: cat(op('getlex', Task), op('callpropvoid', member('nextStep'), 0)) },
        { name: 'iceKingMedals', stack: 5, code: cat(op('findpropstrict', Model), op('getlex', Config), text('Task62Panel'), op('callproperty', member('getTaskModule'), 1), text('正在打开斯诺冰牌信息'),
            op('constructprop', Model, 2), byte(0x2a), op('callpropvoid', member('setup'), 0), op('callpropvoid', member('show'), 0)) },
        { name: 'iceKingWarriors', stack: 13, code: dialog(MILU_CHIEF, '派一只冰系精灵来单挑吧！每赢一场就有三枚斯诺冰牌。',
            [...fighters.map(f => [`${f.name}（${f.level}级）`, f.method]), ['我再准备一下', 'iceKingCancel']]) },
        ...fighters.map(f => ({ name: f.method, stack: 3, code: cat(op('getlex', Fight), text(f.name), op('pushshort', f.region), op('callpropvoid', member('fightWithBoss'), 2)) })),
        { name: 'iceKingCancel', stack: 1, code: byte() },
    ]);
    // 进图时把 NPC 变成可以点的
    const Tip = known(abc, 'ToolTipManager'), npc = cat(op('getlocal0'), op('getproperty', instance.list.find(t => t.kind === 0 && abc.local(t.name) === 'npc').name));
    abc.append(abc.method(instance, 'init').method, cat(npc, op('pushtrue'), op('setproperty', member('buttonMode')),
        npc, op('getlex', event), op('getproperty', member('CLICK')), self('iceKingMenu'), op('callpropvoid', member('addEventListener'), 2),
        op('getlex', Tip), npc, text('冰系精灵争霸赛'), op('callpropvoid', member('add'), 2)), 4);
    const said = op('pushstring', abc.string('嗨，大个子！冰系精灵争霸赛已经闭幕咯！我很期待我们明年的比赛哟，有空常来哦！'));
    const say = text(`嗨，大个子！冰系精灵争霸赛每年${dates}在这里举行，点我就能报名哦！`);
    if (!patchMethod(abc, cls.init, say, (code, at) => [{ from: at(said), to: at(said) + said.length, bytes: say }])) throw new Error('MapProcess_51 只打了一半补丁');
    return true;
}
function known(abc, name) { const i = abc.pools.multiname.findIndex((_, k) => abc.local(k + 1) === name); if (i < 0) throw new Error('缺少名字 ' + name); return i + 1; }

/** if (year == 2010) 改成 if (year >= 2010)：判断后跳转的 ifne 换成 iflt。 */
function patchRankings(abc) {
    const YEAR = byte(0x25, 0xda, 0x0f), IFNE = 0x14, IFLT = 0x15; let found = 0, changed = false;
    for (const [method, body] of abc.bodies) {
        const code = abc.bytes.subarray(body.codeAt, body.codeAt + body.length), at = code.indexOf(YEAR);
        if (at < 0) continue;
        const jump = code[at + YEAR.length];
        if (jump !== IFNE && jump !== IFLT) throw new Error('PetListController 结构不符合预期');
        found++;
        if (jump === IFNE) changed = patchMethod(abc, method, cat(YEAR, byte(IFLT)), () => [{ from: at + YEAR.length, to: at + YEAR.length + 1, bytes: byte(IFLT) }]);
    }
    if (found !== 1) throw new Error('PetListController 结构不符合预期');
    return changed;
}

const PATCHES = { 'com/robot/app/mapProcess/MapProcess_51': patchSnowStar, 'com/robot/app/mapProcess/active/PetListController': patchRankings };
const source = parseSwf(fs.readFileSync(target)), names = [];
const tags = source.tags.map(tag => {
    const patch = tag.code === DO_ABC && PATCHES[tag.name];
    if (!patch) return tag.raw;
    names.push(tag.name);
    const at = tag.payload.indexOf(0, 4) + 1, abc = new Abc(tag.payload.subarray(at));
    if (!patch(abc)) return tag.raw;
    const bytes = abc.build(); new Abc(bytes); // 自检：能完整解析
    return longTag(DO_ABC, Buffer.concat([tag.payload.subarray(0, at), bytes]));
});
if (names.length !== 2) throw new Error('NieoCore.swf 结构不符合预期');
const changed = tags.some((raw, i) => raw !== source.tags[i].raw);
if (changed) fs.writeFileSync(target, encodeSwf(source, tags));
console.log('NieoCore.swf', changed ? '已更新' : '已是最新');
