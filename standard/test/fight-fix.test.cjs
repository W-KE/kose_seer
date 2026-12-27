'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const Fix = require('../src/fight-fix.cjs'), { PATCHES } = require('../src/patches.cjs'), { open, tags, parse } = require('../src/abc.cjs'), { client } = require('../src/config.cjs'), dll = path.join(client, Fix.FILE);
test('撤退时不再因为“玩家对战”被拦下，伏魔空间的判断保留', { skip: !fs.existsSync(dll) }, () => {
  assert.equal(PATCHES[Fix.FILE], Fix.fix);
  const raw = fs.readFileSync(dll), programs = b => [...tags(open(b).body)].filter(t => t.code === 82).map(t => { let q = 4; while (t.data[q++]); return t.data.subarray(q); });
  const before = programs(raw), after = programs(Fix.fix(raw)); assert.equal(after.length, before.length);
  const changed = before.map((b, i) => [b, after[i]]).filter(([a, b]) => !a.equals(b)); assert.equal(changed.length, 1); const [a, b] = changed[0]; parse(b); assert.equal(b.length, a.length);
  const diff = [...a.keys()].filter(i => a[i] !== b[i]); assert.ok(diff.length && diff.at(-1) - diff[0] < 16, `${diff}`); assert.equal(b[diff[0]], 0x10); assert.equal(b.readIntLE(diff[0] + 1, 3), 37);
  const want = parse(b).strings.indexOf('伏魔空间中对战不能随便撤退哦！'); assert.ok(want > 0);
});
