'use strict';
const test = require('node:test'), assert = require('node:assert'), { cancelRepeats } = require('../src/loader-fix.cjs');
const setup = () => { const sent = [], win = { setTimeout, fetch: async u => { sent.push(u.url || u); return 'ok'; } }; cancelRepeats(win, 10); return { win, sent }; };
const settled = (p, ms = 60) => Promise.race([p, new Promise(r => setTimeout(r, ms, 'pending'))]);
const PET = 'http://x/resource/fightResource/pet/swf/';

test('同一对战动画重复加载时只有后一次返回', async () => {
  const { win, sent } = setup(), a = win.fetch({ url: PET + '1.swf' }), b = win.fetch({ url: PET + '1.swf' });
  assert.equal(await settled(b), 'ok'); assert.equal(await settled(a), 'pending'); assert.equal(sent.length, 1);
});
test('不同精灵、先后两次加载、其他文件都不受影响', async () => {
  const { win, sent } = setup();
  assert.deepEqual(await Promise.all([win.fetch(PET + '1.swf'), win.fetch(PET + '2.swf')]), ['ok', 'ok']);
  assert.equal(await win.fetch(PET + '1.swf'), 'ok');
  assert.deepEqual(await Promise.all([win.fetch('http://x/a.swf'), win.fetch('http://x/a.swf')]), ['ok', 'ok']); assert.equal(sent.length, 5);
});
