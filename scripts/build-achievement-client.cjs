'use strict';
/**
 * 补全 NieoCore 里成就面板需要、但重制客户端漏掉的部分，并从客户端成就表生成服务端配置。
 *  - AchieveInfo：分支进度包。字段顺序照官方 RobotCoreDLL；分支 0 是本项目约定的“只问总成就点”。
 *  - AchievePanelController / HonorsHallController：面板用到的静态字段。
 *  - UserInfo.totalAchieve，以及官方的两个命令号 9528（奖励组状态）和 9529（领取奖励）。
 *  - TaskMain 登录后创建“赛尔成就档案”图标（函数原本就在，只是没人调用），并请求一次总成就点。
 * 可重复运行，不需要 FFDec。用法: node scripts/build-achievement-client.cjs
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag } = require('./lib/swf-compile.cjs');
const { Abc, cat, byte } = require('./lib/abc-edit.cjs');
const DO_ABC = 82, BINARY_DATA = 87, baseline = path.join(__dirname, '../deploy/baseline');
const NEW_TAG = 'com/robot/core/info/AchieveInfo', INFO = 80006;
const OP = { getlex: 0x60, getlocal0: 0xd0, getlocal1: 0xd1, pushscope: 0x30, popscope: 0x1d, constructsuper: 0x49, initproperty: 0x68, setproperty: 0x61, getproperty: 0x66,
    callproperty: 0x46, callpropvoid: 0x4f, returnvoid: 0x47, newclass: 0x58, getscopeobject: 0x65, pushbyte: 0x24, newarray: 0x56, iffalse: 0x12, equals: 0xab };
const op = (name, ...args) => [byte(OP[name]), args];

function newClasses() {
    const abc = new Abc(), object = abc.name('', 'Object'), uint = abc.name('', 'uint'), array = abc.name('', 'Array'), input = abc.name('flash.utils', 'IDataInput');
    const methods = [], bodies = [], instances = [], statics = [], scripts = [];
    const method = (params, code, stack, locals, scope) => {
        methods.push([params.length, 0, params, 0, byte(0)]);
        bodies.push([methods.length - 1, stack, locals, 0, scope, cat(code).length, cat(code), 0, 0]);
        return methods.length - 1;
    };
    const slot = (name, type) => [abc.name('', name), byte(0), 0, type, 0];
    const enter = [op('getlocal0'), op('pushscope')], superCall = [op('getlocal0'), op('constructsuper', 0)];
    const define = (pkg, name, { fields = [], staticFields = [], params = [], ctor = [], init = [] }) => {
        const id = instances.length, cls = abc.name(pkg, name);
        const make = method(params, [enter, superCall, ctor, op('returnvoid')], 3, params.length + 1, 1);
        const setup = method([], [enter, init, op('returnvoid')], 2, 1, 1);
        instances.push([cls, object, byte(1), 0, make, fields.length, fields.map(([n, t]) => slot(n, t))]);
        statics.push([setup, staticFields.length, staticFields.map(([n, t]) => slot(n, t))]);
        const run = method([], [enter, op('getscopeobject'), byte(0), op('getlex', object), op('pushscope'), op('getlex', object), op('newclass', id), op('popscope'), op('initproperty', cls), op('returnvoid')], 2, 1, 2);
        scripts.push([run, 1, cls, byte(4), 0, id]);
    };
    const read = name => [op('getlocal0'), op('getlocal1'), op('callproperty', abc.name('', 'readUnsignedInt'), 0), op('initproperty', abc.name('', name))];
    const store = [op('getlex', abc.name('com.robot.core.manager', 'MainManager')), op('getproperty', abc.name('', 'actorInfo')), op('getlocal0'), op('getproperty', abc.name('', 'achievepoint')), op('setproperty', abc.name('', 'totalAchieve'))];
    const jump = cat(store).length;
    define('com.robot.core.info', 'AchieveInfo', {
        fields: ['id', 'achievepoint', 'value', 'completeValue', 'status'].map(n => [n, uint]).concat([['titleArr', array]]), params: [input],
        // 称号数量固定为 0：称号由 3403 单独下发
        ctor: [read('id'), read('achievepoint'), read('value'), read('completeValue'), op('getlocal0'), op('newarray', 0), op('initproperty', abc.name('', 'titleArr')), read('status'),
            op('getlocal0'), op('getproperty', abc.name('', 'id')), op('pushbyte'), byte(0), op('equals'), byte(OP.iffalse, jump & 255, jump >> 8, 0), store],
    });
    const list = name => [op('getscopeobject'), byte(0), op('newarray', 0), op('initproperty', abc.name('', name))];
    define('com.robot.app.achieve', 'AchievePanelController', { staticFields: [['infoList', array], ['openList', array]], init: [list('infoList'), list('openList')] });
    define('com.robot.app.mapProcess.control', 'HonorsHallController', { staticFields: [['rankLv', uint]] });
    abc.rest = cat(methods.length, methods, 0, instances.length, instances, statics, scripts.length, scripts, bodies.length, bodies);
    const bytes = abc.build(); new Abc(bytes); // 自检：能完整解析
    return cat(byte(1, 0, 0, 0), Buffer.from(NEW_TAG + '\0'), bytes);
}

/** 对一个 DoABC 标签做编辑；edit 返回 false 表示不需要改。 */
function patch(tag, edit) {
    const at = tag.payload.indexOf(0, 4) + 1, abc = new Abc(tag.payload.subarray(at));
    if (!edit(abc)) return tag.raw;
    const bytes = abc.build(); new Abc(bytes);
    return longTag(DO_ABC, Buffer.concat([tag.payload.subarray(0, at), bytes]));
}
const edits = {
    'com/robot/core/info/UserInfo': abc => abc.addUints(abc.find('UserInfo').instance, [['totalAchieve']]),
    'com/robot/core/CommandID': abc => abc.addUints(abc.find('CommandID').statics, [['ACHIEVE_GROUP_CHECK', 9528], ['ACHIEVE_GROUP_GET_GIFT', 9529]]),
    'com/robot/app/ClassRegister': abc => {
        const c = abc.find('ClassRegister'), all = [...c.statics.list, ...c.instance.list].filter(t => t.method !== undefined);
        const target = all.length ? all.reduce((a, b) => abc.bodies.get(a.method).length > abc.bodies.get(b.method).length ? a : b).method : c.init;
        return abc.append(target, [op('getlex', abc.name('org.taomee.tmf', 'TMF')), op('getlex', abc.name('com.robot.core', 'CommandID')), op('getproperty', abc.name('', 'ACHIEVEINFO')),
            op('getlex', abc.name('com.robot.core.info', 'AchieveInfo')), op('callpropvoid', abc.name('', 'registerClass'), 2)], 3);
    },
    'com/robot/app/task/TaskMain': abc => {
        const c = abc.find('TaskMain'), create = abc.method(c.instance, 'CreateAchievePanel');
        return abc.append(abc.method(c.instance, 'start').method, [op('getlocal0'), op('callpropvoid', create.name, 0),
            op('getlex', abc.name('com.robot.core.net', 'SocketConnection')), op('getlex', abc.name('com.robot.core', 'CommandID')), op('getproperty', abc.name('', 'ACHIEVEINFO')),
            op('pushbyte'), byte(0), op('callpropvoid', abc.name('', 'send'), 2)], 3);
    },
};

function buildCore() {
    const core = path.join(baseline, 'client/overlay/dll/NieoCore.swf'), before = fs.readFileSync(core), source = parseSwf(before);
    const done = new Set(), tables = [], tags = [];
    let inserted = false;
    for (const tag of source.tags) {
        if (tag.code === DO_ABC) {
            if (!inserted) { tags.push(longTag(DO_ABC, newClasses())); inserted = true; }
            if (tag.name === NEW_TAG) continue; // 上次生成的
            if (edits[tag.name]) { done.add(tag.name); tags.push(patch(tag, edits[tag.name])); continue; }
        }
        if (tag.code === BINARY_DATA && tag.payload.includes('SpeNameBonus=')) tables.push(tag.payload.subarray(6).toString('utf8'));
        tags.push(tag.raw);
    }
    if (done.size !== Object.keys(edits).length || tables.length !== 1) throw new Error(`核心结构不符合预期：补丁 ${[...done]}，成就表 ${tables.length} 份`);
    const after = encodeSwf(source, tags);
    if (!after.equals(before)) fs.writeFileSync(core, after);
    console.log(after.equals(before) ? 'NieoCore.swf 已是最新' : 'NieoCore.swf 已更新');
    return tables[0];
}

/** 客户端成就表 → 服务端 achievements.json；哪些分支能判定由 sources 指定，其余照实保持未完成。 */
function buildConfig(source) {
    const xml = source.replace(/<!--[\s\S]*?-->/g, '');
    const attrs = text => Object.fromEntries([...text.matchAll(/([\w]+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2]]));
    const pets = new Map(), bosses = JSON.parse(fs.readFileSync(path.join(baseline, 'app/config/data/json/boss_abilities.json'), 'utf8')).bossConfigs;
    for (const m of fs.readFileSync(path.join(baseline, 'app/config/data/xml/pets.xml'), 'utf8').matchAll(/<Monster ([^>]*)>/g)) { const a = attrs(m[1]); pets.set(Number(a.ID), a.DefName); }
    // 成就里的称呼和精灵名不同：S 级列表同一位置写的是“亚伦斯”
    const alias = { 冰之妖兽: '亚伦斯' };
    const bossKeys = name => bosses.filter(b => (pets.get(b.petId) || b.petName) === (alias[name] || name) && !(b.mapId === 102 && b.param2 > 300)).map(b => `${b.mapId}/${b.param2}`);
    const counters = { 1: 'collection', 3: 'monKingWin', 4: 'maxArenaWins', 5: 'messWin', 6: 'maxFreshStage', 7: 'maxStage', 9: 'level', 100: 'singleTypes', 101: 'dualTypes', 102: 'maxLevelPets' };
    // 训练师之门按草、火、超能……的顺序，普通和勇者模式交替；勇者模式的擂主编号加 100
    const owners = [201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 215, 213, 216, 217], branches = [];
    for (const [type, block] of [...xml.matchAll(/<type\b([^>]*)>([\s\S]*?)<\/type>/g)].map(m => [Number(attrs(m[1]).ID), m[2]])) {
        for (const m of block.matchAll(/<Branch ([^>]*?)>([\s\S]*?)<\/Branch>/g)) {
            const head = attrs(m[1]), id = Number(head.ID), body = m[2];
            const rules = [...body.matchAll(/<Rule ([^>]*?)\/?>/g)].map(r => attrs(r[1])).map(a => {
                const rule = { id: Number(a.ID), threshold: Number(a.Threshold) || 0, points: Number(a.AchievementPoint) || 0 };
                if (a.hide === '1') rule.hidden = true;
                if (Number(a.SpeNameBonus)) { rule.title = Number(a.SpeNameBonus); rule.titleName = (a.title || '').replace('|', ''); }
                const boss = a.Desc.match(/^(再次击败|击败|秒杀)([^（]+)/), keys = boss && [2, 14, 18, 21, 64, 110].includes(id) ? bossKeys(boss[2]) : [];
                if (keys.length) { rule.boss = keys; if (boss[1] === '再次击败') rule.times = 2; if (boss[1] === '秒杀') rule.oneHit = true; }
                if (id === 63) { const owner = owners[rule.id - 1 >> 1]; if (owner) rule.boss = [`102/${owner + (rule.id % 2 ? 0 : 100)}`]; }
                if (id === 10) { rule.boss = bossKeys('盖亚'); if (rule.id === 2) { delete rule.boss; rule.mask = 'gaia'; } }
                if (id === 20) rule.mask = 'elsera';
                if (id === 31) rule.puni = 8;
                if (id === 62 && rule.id === 2) rule.pets = [962, 965];
                return rule;
            });
            if (branches.some(b => b.id === id)) continue; // 编号重复时客户端只认第一个
            const branch = { id, type, name: head.Desc };
            if (counters[id]) branch.counter = counters[id];
            // 带进度条的分支：客户端按 status 逐档显示
            if (counters[id] || (head.isShowPro === '1' && id !== 10)) branch.tiered = true;
            branches.push({ ...branch, rules });
        }
    }
    const groups = [], panel = path.join(__dirname, 'lib/achievement-groups.json');
    groups.push(...JSON.parse(fs.readFileSync(panel, 'utf8')));
    const file = path.join(baseline, 'app/config/data/json/achievements.json');
    fs.writeFileSync(file, `{\n  "branches": [\n${branches.map(b => '    ' + JSON.stringify(b)).join(',\n')}\n  ],\n  "groups": [\n${groups.map(g => '    ' + JSON.stringify(g)).join(',\n')}\n  ]\n}\n`);
    return { branches, groups };
}
module.exports = { newClasses, patch, edits };
if (require.main === module) {
    const { branches, groups } = buildConfig(buildCore()), rules = branches.flatMap(b => b.rules.map(r => ({ ...r, counter: b.counter })));
    const open = rules.filter(r => r.counter || r.boss || r.mask || r.puni || r.pets);
    console.log(`achievements.json: ${branches.length} 个分支、${rules.length} 条，其中 ${open.length} 条可判定（${open.filter(r => r.title).length} 个称号）；奖励组 ${groups.length} 个`);
}
