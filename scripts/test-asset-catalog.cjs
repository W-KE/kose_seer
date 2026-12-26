'use strict';
// 素材版本目录的解析函数，不需要归档。用法: node --test scripts/test-asset-catalog.cjs
const test = require('node:test'), assert = require('node:assert'), zlib = require('node:zlib'), C = { ...require('./asset-pool/official.cjs'), ...require('./asset-catalog/build.cjs') };
test('内容相同算同一个版本，按来源顺序编号', () => {
  assert.deepEqual(C.versions([{ s: 'classic', blob: 'a' }, { s: 'reseer', blob: 'a' }, { s: 'standard', blob: 'b' }]).map(v => v.version), [0, 0, 1]);
  assert.deepEqual(C.versions([{ s: 'standard', sha: 'x' }]).map(v => v.version), [0]);
});
test('下架名单不算注释掉的', () => {
  assert.equal(C.removed('<item name="丙" moduleName="1702;app/C" tip=""/>')[0].panel, 'app/C');
  assert.deepEqual(C.removed('<root><item name="甲" moduleName="app/A" tip="活动已结束"/><!--<item name="乙" moduleName="app/B" tip="活动已结束"/>--></root>'), [{ name: '甲', panel: 'app/A', tip: '活动已结束' }]);
});
test('场景图标只取会打开面板的', () => {
  const list = C.icons('<object name="a" tip="甲" type="module">app/A</object><object name="b" tip="乙" type="map|module">973;app/B</object><object name="c" tip="丙" type="func">threePetRedoBtn</object>');
  assert.deepEqual(list.map(o => [o.icon, o.panels]), [['a', ['app/A']], ['b', ['app/B']]]);
});
test('提示文字：压缩的 SWF 里也找得到，没有就是空', () => {
  const swf = s => Buffer.concat([Buffer.from('CWS\x0a\0\0\0\0', 'latin1'), zlib.deflateSync(Buffer.from(s))]);
  assert.equal(C.hint(C.body(swf('alert\x01请前往《赛尔号》（微端）使用！\x02next'))), '请前往《赛尔号》（微端）使用！'); assert.equal(C.hint(C.body(swf('普通面板'))), ''); assert.equal(C.hint(Buffer.from('x\x01H5端已开放\x02')), 'H5端已开放');
});
test('提交记录按文件归类，新的在前', () => {
  const log = C.parseLog('@aaa\t2026-12-26\tfix: two\n\n:100644 100644 111 222 M\to/x.swf\n@bbb\t2026-11-20\tfeat: one\n\n:000000 100644 000 111 A\to/x.swf\n', 'o/');
  assert.deepEqual(log.get('x.swf').map(c => [c.commit, c.blob]), [['aaa', '222'], ['bbb', '111']]);
});
test('官方版本名是北京时间的“日期_时间”，同一天几版不重名', () => {
  assert.deepEqual(['2026-12-17T13:59:48Z', '2025-03-07T06:28:00Z', '2025-03-07T09:37:00Z', '2025-01-01T17:00:00Z'].map(C.release), ['2026-12-17_2159', '2025-03-07_1428', '2025-03-07_1737', '2025-01-02_0100']); assert.equal(C.time('不是日期'), '');
});
test('路径哈希与官方客户端一致', () => { assert.equal(C.roll('a'), 97); assert.equal(C.roll('ab'), 97 * 65599 + 98); assert.ok(C.roll('resource/map/32.swf') >= 0); });
