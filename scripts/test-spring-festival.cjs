'use strict';
// 春节回归：官方时刻表、拜年精灵的出现和捕捉（真打真扔胶囊）、到点来到点走、邀请函、传送舱时刻表、农历红包、谜之精元、客户端补丁。
// 走真实的命令注册表、真实迁移和临时 SQLite，时间用假时钟。用法: node scripts/test-spring-festival.cjs <app 目录>
const assert = require('node:assert/strict'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const app = path.resolve(process.argv[2]); process.chdir(app);
const load = file => require(path.join(app, 'dist', file));
load('DataBase/loaders/DataLoader');
const { Logger } = load('shared/utils'); for (const key of ['Info', 'Debug', 'Warn', 'Error']) Logger[key] = () => {};
const print = console.log; console.log = () => {};
const { Config } = load('shared/config/ServerConfig'), { ConfigLoader } = load('shared/config/ConfigLoader'), { ConfigRegistry } = load('shared/config/ConfigRegistry');
const { GetGameConfigRegistrations } = load('shared/config/ConfigDefinitions');
const { DatabaseManager } = load('DataBase/DatabaseManager'), { MigrationRunner } = load('DataBase/migrations/MigrationRunner');
const { AccountRepository } = load('DataBase/repositories/Player/AccountRepository'), { PlayerRepository } = load('DataBase/repositories/Player/PlayerRepository');
const { PlayerInstance } = load('GameServer/Game/Player/PlayerInstance'), { DataCache } = load('DataBase/cache/DataCache');
load('GameServer/Server/Packet/Recv');
const { GameConfig } = load('shared/config/game/GameConfig');
const { Handlers } = load('shared/decorators/Opcode');
const db = DatabaseManager.Instance, passed = [];
const database = path.join(os.tmpdir(), 'seer-spring-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const NOW = () => Math.floor(Date.now() / 1000);

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
const words = packet => Array.from({ length: packet.body.length / 4 }, (_, i) => packet.body.readUInt32BE(i * 4));
async function account(name, items = {}, set = {}) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true);
    await db.Execute('UPDATE player_items SET item_list=? WHERE owner_id=?', [JSON.stringify(Object.entries(items).map(([id, count]) => ({ itemId: Number(id), count, expireTime: 0x057E40 }))), uid]);
    const columns = { has_nono: 1, nono_state: 1, nono_power: 100000, nono_birth: NOW(), coins: 5000, ...set };
    await db.Execute(`UPDATE players SET ${Object.keys(columns).map(c => c + '=?').join(',')} WHERE user_id=?`, [...Object.values(columns), uid]);
    return login(uid);
}
async function login(uid) {
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), body: packet.serialize(p.ClientProtocol) });
    load('GameServer/Game/Player/OnlineTracker').OnlineTracker.Instance.PlayerLogin(uid, session); // 有登记才会在 2003 之后补发野怪
    await p.Initialize(); return p;
}
/** 清掉内存缓存再登录，读到的只能是数据库里的内容。 */
async function relogin(p) { await p.Data.save(); DataCache.Instance.RemoveAll(p.Uid); return login(p.Uid); }
async function send(p, command, body = Buffer.alloc(0)) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, body);
    p.last = p.packets.slice(start); return p.last.find(packet => packet.command === command);
}
const count = (p, id) => p.ItemManager.ItemData.ItemList.find(item => item.itemId === id)?.count || 0;
const Festivals = load('GameServer/Game/Festival/Festivals'), Spring = load('GameServer/Game/Festival/SpringFestival'), festivals = require(path.join(app, 'config/data/json/festivals.json')), rules = festivals.spring;
festivals.panelDelayMs = 0; // 和正式代码用的是同一个对象
const EGG = 2065, SCHEDULE = 1109, READY = 2003, OGRES = 2004, MESSAGE = 8002, ALERT = 80002, FIGHT = 2408, CATCH = 2409, INVITATION = 400062, CAPSULE = 300003, CABIN = 1;
const realNow = Date.now; let clock; Date.now = () => clock === undefined ? realNow() : clock;
/** 把时钟拨到北京时间。 */
const at = (year, month, day, hour = 12, minute = 0, second = 0, ms = 0) => { clock = Date.UTC(year, month - 1, day, hour - 8, minute, second, ms); };
const text = packet => packet.body.toString('utf8', 4), alerts = p => p.last.filter(packet => packet.command === ALERT).map(text);
const message = packet => ({ type: packet.body.readUInt16BE(0), npc: packet.body.readUInt16BE(2), text: packet.body.toString('utf8', 12) }), messages = p => p.last.filter(packet => packet.command === MESSAGE).map(message);
/** 按真实顺序进图：2001 之后客户端载完地图再请求 2003。 */
async function enter(p, mapId) {
    const start = p.packets.length; await p.MapManager.HandleEnterMap({ mapId, mapType: 0, x: 500, y: 300 }); await send(p, READY); await new Promise(done => setTimeout(done, 30)); await Festivals.Settled(p);
    return p.last = p.packets.slice(start);
}
/** 客户端最后收到的野怪表：[[槽位, 精灵]…]。 */
const seen = p => { const list = words(p.packets.filter(packet => packet.command === OGRES).at(-1)); return list.slice(0, 9).map((id, slot) => [slot, id]).filter(([, id]) => id); };
const slotOf = (p, petId) => seen(p).find(([, id]) => id === petId)?.[0];
const owned = (p, petId) => p.PetManager.PetData.PetList.filter(pet => pet.petId === petId);
async function player(name, items = {}, set) {
    const p = await account(name, items, set); clock = realNow(); assert.ok(await p.PetManager.GivePet(300, 100, NOW() - 50, 'test')); await p.Data.save(); return p;
}
/** 点野怪开战，然后一直扔胶囊直到捉住。 */
async function capture(p, petId) {
    const slot = slotOf(p, petId); assert.notEqual(slot, undefined, '图上没有 ' + petId); assert.equal((await send(p, FIGHT, u32(slot))).result, 0);
    const battle = p.BattleManager.GetCurrentBattle(); assert.equal(battle.enemy.id, petId); await send(p, 2404);
    for (let i = 0; i < 60 && p.BattleManager.GetCurrentBattle(); i++) { battle.player.hp = battle.player.maxHp; await send(p, CATCH, u32(CAPSULE)); }
    assert.ok(!p.BattleManager.GetCurrentBattle(), '60 个胶囊还没捉住'); return battle;
}
const test = async (name, run) => { await run(); passed.push(name); clock = undefined; };

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    Config.Config.services.game.defaultSuperNono = false; if (Config.Game) Config.Game.defaultSuperNono = false;
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();

    await test('the timetable is exactly the one drawn on the official panel', async () => {
        const drawn = panelTimetable(path.join(app, '../client/overlay/module/com/robot/module/app/PetTimePanel.swf')); assert.deepEqual(drawn, rules.visits.timetable);
        assert.deepEqual([...new Set(Object.values(drawn).flatMap(Object.values))].map(String).sort(), Object.keys(rules.visits.maps).sort());
    });
    await test('dates: visits from Feb 5 to Feb 25, envelopes follow the lunar calendar', async () => {
        for (const [args, mapId] of [[[2027, 2, 4, 12], 0], [[2027, 2, 5, 11, 59, 59], 0], [[2027, 2, 5, 12], 11], [[2027, 2, 5, 13, 59, 59], 16], [[2027, 2, 5, 15], 0], [[2027, 2, 5, 20, 30], 108], [[2027, 2, 5, 21], 0], [[2027, 2, 7, 12], 16], [[2027, 2, 25, 20], 25], [[2027, 2, 26, 12], 0]]) { at(...args); assert.equal(Spring.CurrentVisit()?.mapId || 0, mapId, args.join()); }
        for (const [year, month, day] of [[2026, 2, 17], [2027, 2, 6], [2028, 1, 26], [2029, 2, 13], [2030, 2, 3], [2033, 1, 31]]) assert.equal(Spring.NewYearDay(year), Date.UTC(year, month - 1, day, -8) / 1000, String(year)); assert.equal(Spring.NewYearDay(2051), 0);
        for (const [args, open] of [[[2027, 2, 3, 23, 59, 59], false], [[2027, 2, 4, 0], true], [[2027, 2, 20, 23, 59, 59], true], [[2027, 2, 21, 0], false], [[2027, 12, 25], false]]) { at(...args); assert.equal(Boolean(Spring.EnvelopeSeason()), open, args.join()); }
    });
    await test('every visitor shows up on its map and can really be fought and caught', async () => {
        const p = await player('catcher', { [CAPSULE]: 9000 }), monday = 8; let pets = 0;
        const rounds = new Map(); for (let day = 0; day < 7; day++) for (const [hour, mapId] of Object.entries(rules.visits.timetable[(day + 1) % 7])) if (!rounds.has(mapId)) rounds.set(mapId, [monday + day, Number(hour)]);
        for (const [mapId, [day, hour]] of [...rounds].sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1])) {
            for (const [i, { petId, minLevel, maxLevel }] of rules.visits.maps[mapId].entries()) {
                at(2027, 2, day, hour, 10 + i); await enter(p, mapId); assert.ok(seen(p).length <= 4, '客户端最多画四只'); const before = owned(p, petId).length, battle = await capture(p, petId);
                assert.ok(battle.enemy.level >= minLevel && battle.enemy.level <= maxLevel); assert.equal(owned(p, petId).length, before + 1); pets++;
                await send(p, READY); if (!ordinary(mapId, petId)) assert.equal(slotOf(p, petId), undefined, '捉到后这一轮不该再出现');
            }
        }
        assert.equal(rounds.size, 12); assert.equal(pets, 13);
    });
    await test('one catch per round, even after logging in again; the next round it is back', async () => {
        const p = await player('again', { [CAPSULE]: 500 }); at(2027, 2, 8, 20, 5); await enter(p, 30); await capture(p, 59); await enter(p, 30); assert.equal(slotOf(p, 59), undefined);
        const again = await relogin(p); await enter(again, 30); assert.equal(slotOf(again, 59), undefined); at(2027, 2, 10, 16, 5); await enter(again, 30); assert.notEqual(slotOf(again, 59), undefined);
        at(2027, 2, 10, 17, 5); await enter(again, 30); assert.equal(slotOf(again, 59), undefined); at(2027, 3, 1, 20); await enter(again, 30); assert.equal(slotOf(again, 59), undefined);
    });
    await test('beating a visitor pays normally and leaves it on the map', async () => {
        const p = await player('winner'); at(2027, 2, 8, 12, 5); await enter(p, 34); const coins = p.Data.coins; assert.equal((await send(p, FIGHT, u32(slotOf(p, 74)))).result, 0); await send(p, 2404);
        const battle = p.BattleManager.GetCurrentBattle(), hit = battle.player.skills.find(id => GameConfig.GetSkillById(id)?.Power > 0);
        for (let i = 0; i < 20 && p.BattleManager.GetCurrentBattle(); i++) await send(p, 2405, u32(hit));
        assert.ok(!p.BattleManager.GetCurrentBattle()); await send(p, READY); assert.notEqual(slotOf(p, 74), undefined); assert.ok(p.Data.coins > coins);
    });
    await test('players who stay on the map see visitors come and go on the hour', async () => {
        const p = await player('waiting'); at(2027, 2, 8, 11, 59, 59, 900); await enter(p, 34); assert.equal(slotOf(p, 74), undefined);
        const wait = async (...args) => { const start = p.packets.length; at(...args); await new Promise(done => setTimeout(done, 750)); return p.packets.slice(start).filter(packet => packet.command === OGRES).length; };
        assert.equal(await wait(2027, 2, 8, 12, 0, 1), 2); assert.notEqual(slotOf(p, 74), undefined); // 先清空再重画
        at(2027, 2, 8, 12, 59, 59, 900); await enter(p, 34); assert.equal(await wait(2027, 2, 8, 13, 0, 1), 2); assert.equal(slotOf(p, 74), undefined);
        at(2027, 2, 8, 12, 59, 59, 900); await enter(p, 34); await enter(p, 1); assert.equal(await wait(2027, 2, 8, 13, 0, 1), 0); // 走了就不再发
    });
    await test('the invitation hides on first scenes until it is found, and must really be clicked there', async () => {
        const p = await player('finder'); const spots = () => messages(p).filter(m => m.type === EGG && m.npc === 13); const pick = async () => { const start = p.packets.length; await send(p, EGG, u32(13)); p.last = p.packets.slice(start); return alerts(p)[0]; };
        at(2027, 1, 21); await enter(p, 10); assert.equal(spots().length, 0); assert.match(await pick(), /没有精灵邀请函/); assert.equal(count(p, INVITATION), 0);
        at(2027, 1, 22); await enter(p, 11); assert.equal(spots().length, 0); assert.match(await pick(), /没有/);
        for (const mapId of Object.keys(rules.invitation.places).map(Number)) { await enter(p, mapId); const [spot] = spots(); assert.ok(rules.invitation.places[mapId].some(place => place.join(',') === spot.text), String(mapId)); }
        await enter(p, 10); await enter(p, 1); assert.match(await pick(), /没有/); // 看到了没点，走了就没了
        await enter(p, 10); assert.match(await pick(), /恭喜你找到/); assert.equal(count(p, INVITATION), 1); await pick(); assert.equal(count(p, INVITATION), 1); await enter(p, 25); assert.equal(spots().length, 0);
        const again = await relogin(p); assert.equal(count(again, INVITATION), 1);
        const q = await player('double'); at(2027, 2, 6); await enter(q, 10); await Promise.all([send(q, EGG, u32(13)), send(q, EGG, u32(13))]); assert.equal(count(q, INVITATION), 1);
    });
    await test('the timetable needs an invitation, and says when to come back out of season', async () => {
        const p = await player('guest', { [INVITATION]: 1 }), q = await player('uninvited'); at(2027, 2, 6);
        assert.equal((await send(p, SCHEDULE)).result, 0); assert.equal((await send(q, SCHEDULE)).result, 103202); at(2027, 1, 10); assert.equal((await send(p, SCHEDULE)).result, 900); assert.match(alerts(p)[0], /2月5日到2月25日/);
    });
    await test('twelve envelopes a year, one from each crew member', async () => {
        const { gifts } = rules.envelopes, crew = festivals.newYear.hosts; assert.equal(gifts.length, crew.length); const p = await player('envelopes'), rooms = [...new Set(crew.map(c => c.mapId))]; const coins = p.Data.coins;
        at(2027, 2, 3); for (const room of rooms) { await enter(p, room); assert.deepEqual(alerts(p), []); }
        at(2027, 2, 6); let got = 0; for (const room of rooms) { await enter(p, room); const here = crew.filter(c => c.mapId === room); assert.equal(alerts(p).length, here.length); here.forEach((c, i) => assert.ok(alerts(p)[i].startsWith(c.name + '：'))); got += here.length; }
        assert.equal(got, 12); assert.equal(p.Data.coins, coins + gifts.reduce((sum, g) => sum + g.coins, 0)); for (const { itemId, count: n } of gifts.flatMap(g => g.items || [])) assert.equal(count(p, itemId), n, String(itemId));
        const again = await relogin(p); await enter(again, 4); assert.deepEqual(alerts(again), []); at(2028, 1, 26); await enter(again, 4); assert.equal(alerts(again).length, 1);
    });
    await test('the doctor’s mystery essence hatches into 迅牙虎', async () => {
        const p = await player('essence'); at(2027, 2, 6); await enter(p, 5); assert.equal(count(p, 400119), 1); const { EssenceHatching } = load('GameServer/Game/Pet/EssenceHatching');
        await new EssenceHatching(p).Start(400119); assert.equal(count(p, 400119), 0); const [job] = await db.Query('SELECT pet_id, pet_level FROM player_essence_hatches WHERE owner_id=?', [p.Uid]); assert.deepEqual([job.pet_id, job.pet_level], [298, 1]);
    });
    await test('one letter per login, only during the season', async () => {
        const p = await player('letter'), letters = () => messages(p).filter(m => m.type === 0).map(m => m.text); at(2027, 3, 1); await enter(p, 11); assert.deepEqual(letters(), []);
        at(2027, 2, 6); await enter(p, 11); assert.equal(letters().length, 1); assert.match(letters()[0], /红包[\s\S]*谜之精元[\s\S]*大拜年[\s\S]*邀请函/); await enter(p, 16); assert.deepEqual(letters(), []);
        const q = await player('early'); at(2027, 1, 25); await enter(q, 11); const [early] = messages(q).filter(m => m.type === 0); assert.match(early.text, /2月5日到2月25日/); assert.doesNotMatch(early.text, /红包/);
    });
    await test('the client has the entrances and the wild positions', async () => {
        const { parseSwf } = require('./lib/swf-compile.cjs'), { Abc } = require('./lib/abc-edit.cjs'), fs = require('node:fs'), { tags } = parseSwf(fs.readFileSync(path.join(app, '../client/overlay/dll/NieoCore.swf')));
        for (const [name, methods] of [['com/robot/app/mapProcess/MapProcess_1', ['springTimetable', 'springHelp']], ['com/robot/app/cmd/SysMsgCmdListener', ['festivePanel', 'pickInvitation']]]) { const { payload } = tags.find(t => t.name === name), abc = new Abc(payload.subarray(payload.indexOf(0, 4) + 1)), { instance } = abc.find(name.split('/').at(-1)); for (const method of methods) assert.ok(abc.has(instance, method), method); }
        // 精灵广场收尾时曾调用不存在的方法，一开战就卡死；补丁把它换成了一串空指令
        const plaza = tags.find(t => t.name === 'com/robot/app/mapProcess/MapProcess_34').payload, abc = new Abc(plaza.subarray(plaza.indexOf(0, 4) + 1)), { instance } = abc.find('MapProcess_34'), { codeAt, length } = abc.bodies.get(abc.method(instance, 'destroy').method);
        assert.ok(abc.bytes.subarray(codeAt, codeAt + length).includes(Buffer.alloc(7, 0x02)));
        const xml = tags.filter(t => t.code === 87).map(t => t.payload.toString('utf8')).find(t => t.includes('<ogre>') && t.includes('pList')), wild = xml.slice(0, xml.indexOf('</ogre>'));
        for (const mapId of Object.keys(rules.visits.maps)) assert.equal(wild.match(new RegExp('<item id="' + mapId + '" pList="([^"]*)"'))?.[1].split('|').length, 9, mapId);
    });
    print('PASS ' + passed.length + '\n' + passed.map(name => '  ok ' + name).join('\n')); process.exit(0);
})().catch(error => { print('已通过: ' + passed.join(' | ')); print(error.stack); process.exit(1); });

/** 普通野怪池里本来就有的精灵，捉到后仍可能照常刷出来。 */
function ordinary(mapId, petId) { return GameConfig.GetMapConfigById(Number(mapId))?.ogres.some(ogre => ogre.petId === petId); }
/** 从官方面板读出时刻表：副面板每一帧是一天，按钮名是地图号，位置最近的钟面数字是钟点。 */
function panelTimetable(file) {
    const { tags } = require('./lib/swf-compile.cjs').parseSwf(require('node:fs').readFileSync(file)), place = 26, sub = tags.find(t => t.code === 39 && t.payload.includes('btn_108')).payload;
    const numerals = { 12: [202, 121], 13: [262, 142], 14: [288, 184], 15: [310, 227], 16: [288, 264], 17: [262, 306], 18: [202, 332], 19: [148, 306], 20: [112, 264], 21: [93, 227] };
    const shown = {}, result = {}; let day = 1;
    for (let p = 4; p < sub.length;) {
        const code = sub.readUInt16LE(p) >> 6; let size = sub.readUInt16LE(p) & 63; p += 2; if (size === 63) { size = sub.readUInt32LE(p); p += 4; }
        const tag = sub.subarray(p, p + size); p += size;
        if (code === place) {
            const flags = tag[0], depth = tag.readUInt16LE(1), item = shown[depth] = flags & 1 ? { ...shown[depth] } : {}; let bit = (flags & 2 ? 5 : 3) * 8;
            const read = n => { let v = 0; for (let i = 0; i < n; i++, bit++) v = v * 2 + (tag[bit >> 3] >> 7 - (bit & 7) & 1); return v; }, signed = n => { const v = read(n); return n && v >= 2 ** (n - 1) ? v - 2 ** n : v; };
            if (flags & 4) { for (let i = 0; i < 2; i++) if (read(1)) { const n = read(5); signed(n); signed(n); } const n = read(5); item.x = signed(n) / 20 + 11; item.y = signed(n) / 20 + 11; } // 脚印图案的中心
            if (flags & 32) item.map = Number(tag.toString('latin1').match(/btn_(\d+)\0/)?.[1]) || 0;
        } else if (code === 28) delete shown[tag.readUInt16LE(0)];
        else if (code === 1) {
            const hours = {}; for (const { map, x, y } of Object.values(shown)) if (map) hours[Object.entries(numerals).sort(([, a], [, b]) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0][0]] = map;
            result[day++ % 7] = hours;
        }
    }
    return result;
}
