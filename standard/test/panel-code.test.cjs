'use strict';
/** 清点活动用的字节码读取：拿几个已知面板核对。 */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { client } = require('../src/config.cjs'), { swfBody, programs, events, parse } = require('../tools/panel-code.cjs');
function read(name) {
  const out = []; for (const data of programs(swfBody(fs.readFileSync(path.join(client, 'module/com/robot/module/app', `${name}.swf`))))) { const abc = parse(data); for (const c of abc.classes) if (c.space === 'com.robot.module.app') for (const m of [c.staticInit, c.init, ...Object.values(c.statics), ...Object.values(c.methods)]) out.push(...events(abc, data, m)); }
  return out;
}
const calls = (list, name) => list.filter(e => e.kind === 'call' && e.name === name).map(e => e.args), sets = (list, name) => list.filter(e => e.kind === 'set' && e.name === name).map(e => e.value);
test('读出命令、子面板和素材地址', () => {
  const e = read('ShengtingleiyiMainPanel');
  assert.deepEqual(sets(e, 'resUrl'), ['2017/0616/ShengtingleiyiMainPanel']);
  assert.deepEqual(calls(e, 'sendByQueue').map(a => a.slice(0, 2)), [[42343, [8, 2]], [42343, [8, 1]]]);
  assert.ok(calls(e, 'showAppModule').some(([a]) => a === 'ShengtingleiyiUpPanel')); assert.ok(calls(e, 'getFullMovie').some(([a]) => a === 'shengtingleiyfull'));
});
test('运行时拼出来的面板名保留固定部分', () => assert.ok(calls(read('ShengtingleiyiMainPanel'), 'showAppModule').some(([a]) => a?.text === 'ShengtingleiyiS*Panel')));
test('编号写在面板常量里的也读得到', () => assert.deepEqual(sets(read('PonyForeverSanctuaryFightPanel'), 'BOSS_IDS'), [[5045, 5046, 5047, 5048]]));
test('S 级精灵面板传给模板的编号', () => assert.equal(calls(read('SpetWuXinChanImproveMainPanel'), 'super').find(a => a.length)[0], 105));
test('核心库里的命令名和编号', () => { const all = {}; for (const data of programs(swfBody(fs.readFileSync(path.join(client, 'dll/RobotCoreDLL.swf'))))) for (const c of parse(data).classes) if (c.name === 'CommandID') Object.assign(all, c.consts); assert.ok(Object.keys(all).length > 3000); assert.equal(all.TOPFIGHT_RANKING_LIST, 2459); });
