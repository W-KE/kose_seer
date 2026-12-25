'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const P = require('../src/pets.cjs'), { Store } = require('../src/store.cjs'), { Session, handlers } = require('../src/game.cjs'), { Reader } = require('../src/bytes.cjs'), old = require('../data/wild-pets.json').maps;
function setup(t, map) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seer-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = new Session({ store: new Store(dir), send: () => {}, log: () => {} }); s.player.map = map; s.newWild(); return s;
}
const call = (s, cmd, ...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((n, i) => b.writeUInt32BE(n, i * 4)); return handlers[cmd](s, new Reader(b)); };
test('野生精灵表：都有刷新点、没有进化前形态的错配，等级合法；早期地图原有的一条不少', () => {
  assert.ok(Object.keys(P.wild).length > 200);
  for (const [map, list] of Object.entries(P.wild)) { assert.ok(P.maps[map].spots, map); assert.equal(new Set(list.map(e => e[0])).size, list.length, map); for (const [id, min, max, weight] of list) assert.ok(P.pets[id] && min >= 1 && min <= max && max <= 100 && weight >= 0, `${map} ${id}`); }
  for (const [map, list] of Object.entries(old)) if (P.maps[map]?.spots) for (const e of list) assert.ok(P.wild[map].some(x => x[0] === e[0]), `${map} ${e[0]}`);
});
test('新地图会刷出图鉴里的精灵，同名重画的地图沿用原来的', t => {
  assert.ok(setup(t, 1628).wild.filter(Boolean).every(w => w.id === 4538)); assert.ok(setup(t, 358).wild.some(Boolean)); assert.equal(P.wild[358][0][0], P.wild[10][0][0]);
});
test('限时精灵不随机刷，挑战编号 0 才开战，能捕捉', t => {
  const s = setup(t, 1567); for (let i = 0; i < 50; i++) { s.newWild(); assert.ok(s.wild.filter(Boolean).every(w => w.id !== 4409)); }
  assert.equal(call(s, 2411, 0, 5), null); assert.equal(s.battle.foe.pet.id, 4409); assert.equal(s.battle.boss, null); assert.ok(P.pets[4409].catchRate > 0);
  assert.equal(setup(t, 1293).wild.filter(Boolean).length, 0);
});
