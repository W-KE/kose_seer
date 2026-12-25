'use strict';
/**
 * 装备强化的客户端补丁。官方的旧版商店早就不卖灵能束腰、金布甲、无敌之气了，这里让强化装置同时负责出售：
 *  - NieoCore 的 EquipStrengthenController：没有的装备也列出来（等级 0），选中后走官方的金豆购买确认框，价格取商品表 240005～240007。
 *  - EquipStrengthenChoicePanel：等级 0 的那一行不显示等级箭头，名字前面加“购买”（名字栏只放得下六个字）。
 *  - NieoCore 的 ItemTipXMLInfo：三件装备各等级的“精灵属性”在本客户端里是空的，补回官方原文（和 equip-upgrades.json 的加成一致）。
 * 面板和 overlay/resource/item/cloth/swf/10026?_[23].swf 是官方原文件（https://seer.61.com/），本脚本只改选择面板。
 * 可重复运行，不需要 FFDec。用法: node scripts/build-equip-upgrade-client.cjs
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag } = require('./lib/swf-compile.cjs');
const { Abc, cat, byte, patchMethod } = require('./lib/abc-edit.cjs');
const DO_ABC = 82, BINARY_DATA = 87, overlay = path.join(__dirname, '../deploy/baseline/client/overlay');
const OP = { getlex: 0x60, getproperty: 0x66, setproperty: 0x61, callproperty: 0x46, callpropvoid: 0x4f, findpropstrict: 0x5d, constructprop: 0x4a, coerce: 0x80, coerce_s: 0x85,
    convert_b: 0x76, pushstring: 0x2c, pushtrue: 0x26, pushbyte: 0x24, swap: 0x2b, add: 0xa0, greaterthan: 0xaf, greaterequals: 0xb0, iftrue: 0x11, jump: 0x10, iflt: 0x15,
    getlocal1: 0xd1, getlocal2: 0xd2, getlocal3: 0xd3, setlocal2: 0xd6, returnvoid: 0x47 };
const op = (name, ...args) => cat(byte(OP[name]), args);
/** 条件跳转，跳过 code。 */
const skip = (name, code) => [byte(OP[name], code.length & 255, code.length >> 8, 0), code];

const s24 = n => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b.subarray(0, 3); };

function patchController(abc) {
    const c = abc.find('EquipStrengthenController'), own = name => abc.name('', name), known = name => {
        const i = abc.pools.multiname.findIndex((_, k) => abc.local(k + 1) === name); if (i < 0) throw new Error('缺少名字 ' + name); return i + 1;
    };
    const info = known('SingleItemInfo'), itemID = known('itemID'), itemLevel = known('itemLevel'), ids = known('_allIdA');
    const list = patchMethod(abc, abc.method(c.statics, 'onList').method, op('constructprop', info, 0), (code, at) => {
        // if (!v2) { v2 = new SingleItemInfo(); v2.itemID = _allIdA[v3]; }
        const lookup = cat(byte(OP.findpropstrict), ids, op('getproperty', ids), op('getlocal3')), index = code.subarray(at(lookup) + lookup.length, at(lookup) + lookup.length + 2); // getproperty [v3]
        const stored = cat(op('coerce', info), op('setlocal2')), found = code.indexOf(stored, at(lookup)) + stored.length;
        const added = cat(op('getlocal2'), skip('iftrue', cat(op('findpropstrict', info), op('constructprop', info, 0), stored,
            op('getlocal2'), lookup, index, op('setproperty', itemID))));
        const enter = code.indexOf(OP.jump), back = code.lastIndexOf(OP.iflt), forward = code.readIntLE(enter + 1, 3), backward = code.readIntLE(back + 1, 3);
        if (code[enter + 4 + forward] !== OP.getlocal3 || code[back + 4 + backward] !== 9) throw new Error('循环结构不符合预期');
        const owned = at(cat(op('getlocal2'), op('getproperty', itemLevel), op('pushbyte'), 0, op('greaterthan'))) + cat(op('getlocal2'), op('getproperty', itemLevel), op('pushbyte'), 0).length;
        return [{ from: enter + 1, to: enter + 4, bytes: s24(forward + added.length) }, { from: found, to: found, bytes: added },
            { from: owned, to: owned + 1, bytes: op('greaterequals') }, { from: back + 1, to: back + 4, bytes: s24(backward - added.length) }];
    });
    const buy = own('buyGoldProduct');
    const make = patchMethod(abc, abc.method(c.statics, 'makeInfo').method, op('callpropvoid', buy, 1), (code, at) => {
        // _choicePanel.hide() 之后：没有等级就是还没有这件装备，改为购买
        const after = at(cat(op('getproperty', known('_choicePanel')), op('callproperty', known('hide'), 0))) + cat(op('getproperty', known('_choicePanel')), op('callproperty', known('hide'), 0), byte(0x29)).length;
        const products = abc.name('com.robot.core.config.xml', 'GoldProductXMLInfo'), action = abc.name('com.robot.app.buyItem', 'ProductAction');
        return [{ from: after, to: after, bytes: cat(op('getlocal1'), op('getproperty', itemLevel), skip('iftrue', cat(op('getlex', action), op('getlex', products),
            op('getlocal1'), op('getproperty', itemID), op('callproperty', own('getProductByItemId'), 1), op('callpropvoid', buy, 1), op('returnvoid')))) }];
    });
    return list || make;
}

function patchPanel(abc) {
    const setInfo = abc.method(abc.find('EquipItem').instance, 'setInfo').method, known = name => {
        const i = abc.pools.multiname.findIndex((_, k) => abc.local(k + 1) === name); if (i < 0) throw new Error('缺少名字 ' + name); return i + 1;
    };
    const level = cat(op('getlex', known('_info')), op('getproperty', known('itemLevel'))), prefix = op('pushstring', abc.string('购买'));
    return patchMethod(abc, setInfo, prefix, (code, at) => {
        const named = at(op('callproperty', known('getName'), 1)) + op('callproperty', known('getName'), 1).length;
        const shown = at(byte(OP.pushtrue, OP.setproperty)); // 唯一一处 visible = true
        return [{ from: named, to: named, bytes: cat(op('coerce_s'), level, skip('iftrue', cat(prefix, op('swap'), op('add'), op('coerce_s')))) },
            { from: shown, to: shown + 1, bytes: cat(level, op('convert_b')) }];
    });
}

const STAT_NAMES = { maxHp: '体力', def: '防御', spDef: '特防' };
const equips = require('../deploy/baseline/app/config/data/json/equip-upgrades.json').equips;

/** 物品说明表：填上三件装备每个等级的加成说明。 */
function patchTips(xml) {
    for (const { itemId, stat, percentByLevel } of equips) {
        const start = xml.indexOf(`<item id="${itemId}"`), end = xml.indexOf('</item>', start);
        if (start < 0 || end < 0) throw new Error('说明表缺少 ' + itemId);
        let level = 0;
        const item = xml.slice(start, end).replace(/(<level value="(\d)">\s*<list des=")[^"]*"/g, (_, head, value) => {
            if (Number(value) !== ++level) throw new Error('说明表等级顺序不符合预期');
            return `${head}装备后：携带精灵 提升 ${percentByLevel[level - 1]}% ${STAT_NAMES[stat]}"`;
        });
        if (level !== percentByLevel.length) throw new Error('说明表等级数量不符合预期');
        xml = xml.slice(0, start) + item + xml.slice(end);
    }
    return xml;
}

function patchFile(file, match, edit, editTips) {
    const target = path.join(overlay, file), before = fs.readFileSync(target), source = parseSwf(before);
    let found = 0, tips = editTips ? 0 : 1;
    const tags = source.tags.map(tag => {
        if (editTips && tag.code === BINARY_DATA && tag.payload.includes('<item id="100266"') && tag.payload.includes('<pet>')) {
            tips++;
            const text = tag.payload.toString('utf8', 6), next = editTips(text); // 前 6 字节是标签编号和保留位
            if (!Buffer.from(text).equals(tag.payload.subarray(6))) throw new Error('说明表不是 UTF-8');
            return next === text ? tag.raw : longTag(BINARY_DATA, Buffer.concat([tag.payload.subarray(0, 6), Buffer.from(next)]));
        }
        if (tag.code !== DO_ABC || tag.name !== match) return tag.raw;
        found++;
        const at = tag.payload.indexOf(0, 4) + 1, abc = new Abc(tag.payload.subarray(at));
        if (!edit(abc)) return tag.raw;
        const bytes = abc.build(); new Abc(bytes); // 自检：能完整解析
        return longTag(DO_ABC, Buffer.concat([tag.payload.subarray(0, at), bytes]));
    });
    if (found !== 1 || tips !== 1) throw new Error(`${file} 结构不符合预期`);
    const changed = tags.some((raw, i) => raw !== source.tags[i].raw);
    if (changed) fs.writeFileSync(target, encodeSwf(source, tags));
    console.log(path.basename(file), changed ? '已更新' : '已是最新');
}
patchFile('dll/NieoCore.swf', 'com/robot/app/equipStrengthen/EquipStrengthenController', patchController, patchTips);
patchFile('module/com/robot/module/app/EquipStrengthenChoicePanel.swf', 'frame1', patchPanel);
