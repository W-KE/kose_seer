'use strict';
/**
 * 教官考核的客户端补丁：较新的官方客户端把赫尔卡星荒地（地图 32）的废弃电脑关掉了，五件废物永远凑不齐。
 * 按官方怀旧版（2021）恢复：进图时检查是否该显示，点击后走过去捡起。其余四张地图原本就是好的。
 * 新版地图文件 32.swf 里连这件东西的图形也删了，只剩站立点；缺了它客户端会报「32号地图配置有误」，整张图都进不去。
 * 所以还要把图形从怀旧版 32.swf 搬回来。两份输入都是官方原文件，不在仓库里，生成 overlay 里的地图时才需要。
 * 考题、任务面板和教官手册（Questions.swf、Instructor.swf、seerInstructor.swf、instructorBook.swf）是官方原文件，本脚本不改。
 * 可重复运行，不需要 FFDec。用法: node scripts/build-instructor-exam-client.cjs [新版 32.swf] [怀旧版 32.swf]
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag, sha } = require('./lib/swf-compile.cjs');
const { Abc, cat, byte, patchMethod } = require('./lib/abc-edit.cjs');
const DO_ABC = 82, BINARY_DATA = 87, GETLEX = 0x60, CALLPROPVOID = 0x4f, ENTER = byte(0xd0, 0x30); // getlocal0 pushscope
const overlay = path.join(__dirname, '../deploy/baseline/client/overlay');
const target = path.join(overlay, 'dll/NieoCore.swf'), mapTarget = path.join(overlay, 'resource/map/32.swf');
const WASTE = '<component name="wasteMC" hit="standWasteMC" fun="clearWaste"/>', DISABLED = `<!-- ${WASTE} -->`;

const SHAPE = 2, SHAPE4 = 83, SPRITE = 39, PLACE = 26, HAS_ID = 2, HAS_NAME = 32;
const MAP_INPUTS = { // sha256
    '新版 32.swf': '77097867699f6c7203b33423ff871b7763552796f60df709e561fb6944003a5c',
    '怀旧版 32.swf': '789479e01015ecb47ccf2d630d955b8363fefe1c2913222a38f46bcfa3110a79',
};
/** 列出影片剪辑内部的标签；at/end 是标签在 payload 里的起止位置，body 是标签内容的起点。 */
function innerTags(payload) {
    const tags = [];
    for (let at = 4; at < payload.length;) {
        const head = payload.readUInt16LE(at), code = head >> 6, long = (head & 63) === 63;
        const body = at + (long ? 6 : 2), end = body + (long ? payload.readUInt32LE(at + 2) : head & 63);
        tags.push({ code, at, body, end });
        at = end;
    }
    return tags;
}
const depthOf = (payload, tag) => payload.readUInt16LE(tag.body + 1);
/** 找到直接放着某个命名元件的影片剪辑。名字是摆放标签的最后一段，以 0 结尾。 */
function holder(swf, name) {
    for (const tag of swf.tags) if (tag.code === SPRITE) {
        const place = innerTags(tag.payload).find(inner => inner.code === PLACE && tag.payload[inner.body] & HAS_NAME && tag.payload.subarray(inner.body, inner.end).toString('latin1').endsWith(name + '\0'));
        if (place) return { tag, place };
    }
    return null;
}

/** 把怀旧版地图里的废弃电脑连同用到的图形搬进新版地图，坐标不变，层级同样紧跟在站立点之后。 */
function restoreWaste(freshBytes, classicBytes) {
    const fresh = parseSwf(freshBytes), classic = parseSwf(classicBytes);
    if (classic.tags.some(tag => [6, 20, 21, 35, 36, 90].includes(tag.code))) throw new Error('怀旧版地图含位图，图形不能直接搬');
    const defined = [SHAPE, SHAPE4, SPRITE], idOf = tag => tag.payload.readUInt16LE(0);
    const wanted = new Map(classic.tags.filter(tag => defined.includes(tag.code)).map(tag => [idOf(tag), tag]));
    let next = 1 + Math.max(...fresh.tags.filter(tag => [2, 7, 10, 14, 22, 32, 34, 39, 46, 83, 84, 87].includes(tag.code)).map(idOf));
    const imported = [], renamed = new Map();
    const bring = id => {
        if (renamed.has(id)) return renamed.get(id);
        const tag = wanted.get(id);
        if (!tag) throw new Error('废弃电脑用到了不认识的元件 ' + id);
        const payload = Buffer.from(tag.payload);
        if (tag.code === SPRITE) for (const inner of innerTags(payload)) {
            if (inner.code !== PLACE) { if (inner.code > 1) throw new Error('废弃电脑含不认识的标签 ' + inner.code); continue; }
            if (payload[inner.body] & HAS_ID) payload.writeUInt16LE(bring(payload.readUInt16LE(inner.body + 3)), inner.body + 3);
        }
        payload.writeUInt16LE(next, 0);
        renamed.set(id, next);
        imported.push(longTag(tag.code, payload)); // 先放依赖，再放自己
        return next++;
    };
    const from = holder(classic, 'wasteMC'), stand = holder(fresh, 'standWasteMC');
    const place = Buffer.from(from.tag.payload.subarray(from.place.at, from.place.end)), shift = from.place.body - from.place.at;
    const inners = innerTags(stand.tag.payload), depth = depthOf(stand.tag.payload, stand.place) + 1;
    if (inners.some(inner => inner.code === PLACE && depthOf(stand.tag.payload, inner) === depth)) throw new Error('层级 ' + depth + ' 已被占用');
    place.writeUInt16LE(depth, shift + 1);
    place.writeUInt16LE(bring(place.readUInt16LE(shift + 3)), shift + 3);
    const control = Buffer.concat([stand.tag.payload.subarray(0, stand.place.end), place, stand.tag.payload.subarray(stand.place.end)]);
    return encodeSwf(fresh, fresh.tags.flatMap(tag => tag === stand.tag ? [...imported, longTag(SPRITE, control)] : [tag.raw]));
}

if (fs.existsSync(mapTarget) && holder(parseSwf(fs.readFileSync(mapTarget)), 'wasteMC')) console.log('map/32.swf 已是最新');
else {
    const inputs = process.argv.slice(2, 4), names = Object.keys(MAP_INPUTS);
    if (inputs.length !== 2) throw new Error('overlay 里没有修好的 map/32.swf，请给出：' + names.join('、'));
    const bytes = inputs.map((file, i) => {
        const data = fs.readFileSync(file);
        if (sha(data) !== MAP_INPUTS[names[i]]) throw new Error(names[i] + ' 不是预期的官方文件');
        return data;
    });
    fs.writeFileSync(mapTarget, restoreWaste(...bytes));
    console.log('map/32.swf 已生成');
}

function patchMap(abc) {
    const { instance } = abc.find('MapProcess_32'), controller = abc.name('com.robot.app.task.SeerInstructor', 'NewInstructorContoller');
    const call = (method, name) => {
        const added = cat(byte(GETLEX), controller, byte(CALLPROPVOID), abc.name('', name), 0);
        return patchMethod(abc, abc.method(instance, method).method, added, code => {
            if (!code.subarray(0, 2).equals(ENTER)) throw new Error(method + ' 开头不符合预期');
            return [{ from: 2, to: 2, bytes: added }];
        });
    };
    const shown = call('check', 'chekWaste'), picked = call('clearWaste', 'setWaste'); // check 只在 init 里调用一次
    return shown || picked;
}

const source = parseSwf(fs.readFileSync(target));
let classes = 0, maps = 0;
const tags = source.tags.map(tag => {
    if (tag.code === BINARY_DATA && tag.payload.includes('name="赫尔卡星荒地"') && tag.payload.includes('standWasteMC')) {
        maps++;
        const text = tag.payload.toString('utf8', 6), start = text.indexOf('<map id="32"'), end = text.indexOf('</map>', start); // 前 6 字节是标签编号和保留位
        if (!Buffer.from(text).equals(tag.payload.subarray(6))) throw new Error('地图表不是 UTF-8');
        const map = text.slice(start, end);
        if (!map.includes(DISABLED)) { if (map.includes(WASTE)) return tag.raw; throw new Error('地图表里没有废弃电脑'); }
        return longTag(BINARY_DATA, Buffer.concat([tag.payload.subarray(0, 6), Buffer.from(text.slice(0, start) + map.replace(DISABLED, WASTE) + text.slice(end))]));
    }
    if (tag.code !== DO_ABC || tag.name !== 'com/robot/app/mapProcess/MapProcess_32') return tag.raw;
    classes++;
    const at = tag.payload.indexOf(0, 4) + 1, abc = new Abc(tag.payload.subarray(at));
    if (!patchMap(abc)) return tag.raw;
    const bytes = abc.build(); new Abc(bytes); // 自检：能完整解析
    return longTag(DO_ABC, Buffer.concat([tag.payload.subarray(0, at), bytes]));
});
if (classes !== 1 || maps !== 1) throw new Error(`NieoCore.swf 结构不符合预期：${classes}/${maps}`);
const changed = tags.some((raw, i) => raw !== source.tags[i].raw);
if (changed) fs.writeFileSync(target, encodeSwf(source, tags));
console.log('NieoCore.swf', changed ? '已更新' : '已是最新');
