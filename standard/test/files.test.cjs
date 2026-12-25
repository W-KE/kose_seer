'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { find } = require('../src/files.cjs');
test('大小写不一致也能找到，目录、缺的文件和目录外的路径都不给', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-files-')); t.after(() => fs.rmSync(root, { recursive: true })); fs.mkdirSync(path.join(root, 'Res/Pet'), { recursive: true }); fs.writeFileSync(path.join(root, 'Res/Pet/A1.swf'), 'abc');
  for (const p of ['Res/Pet/A1.swf', 'res/pet/a1.SWF']) assert.equal((await find(root, p)).size, 3);
  for (const p of ['res/pet', 'res/pet/a2.swf', 'no/a1.swf', '../' + path.basename(root) + '/Res/none', '../../etc/passwd']) assert.equal(await find(root, p), null);
});
