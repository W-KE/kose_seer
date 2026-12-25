'use strict';
// 圣诞跨年回归：活动日期、圣诞帽和圣诞伞、圣诞老人对战和套装、十二位 NPC 的金蛋、祖拉每年一只、重复领取和超时、客户端补丁。
// 走真实的命令注册表、真实迁移和临时 SQLite，时间用假时钟。用法: node scripts/test-festivals.cjs <app 目录>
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
const { Handlers } = load('shared/decorators/Opcode');
const db = DatabaseManager.Instance, passed = [];
const database = path.join(os.tmpdir(), 'seer-festival-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const NOW = () => Math.floor(Date.now() / 1000);

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
const words = packet => Array.from({ length: packet.body.length / 4 }, (_, i) => packet.body.readUInt32BE(i * 4));
let superNono = false;
async function account(name, items = {}, set = {}) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true);
    await db.Execute('UPDATE player_items SET item_list=? WHERE owner_id=?', [JSON.stringify(Object.entries(items).map(([id, count]) => ({ itemId: Number(id), count, expireTime: 0x057E40 }))), uid]);
    const columns = { has_nono: 1, nono_state: 1, nono_power: 100000, nono_birth: NOW(), coins: 5000, ...(superNono ? { super_nono: 1, nono_super_level: 1 } : {}), ...set };
    await db.Execute(`UPDATE players SET ${Object.keys(columns).map(c => c + '=?').join(',')} WHERE user_id=?`, [...Object.values(columns), uid]);
    return login(uid);
}
async function login(uid) {
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), body: packet.serialize(p.ClientProtocol) });
    await p.Initialize(); return p;
}
/** 清掉内存缓存再登录，读到的只能是数据库里的内容。 */
async function relogin(p) { await p.Data.save(); DataCache.Instance.RemoveAll(p.Uid); return login(p.Uid); }
async function send(p, command, body = Buffer.alloc(0)) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, body);
    p.last = p.packets.slice(start); return p.last.find(packet => packet.command === command);
}
const count = (p, id) => p.ItemManager.ItemData.ItemList.find(item => item.itemId === id)?.count || 0;
const Festivals = load('GameServer/Game/Festival/Festivals'), festivals = require(path.join(app, 'config/data/json/festivals.json'));
festivals.panelDelayMs = 0; // 和正式代码用的是同一个对象
const EGG = 2065, READY = 2003, MESSAGE = 8002, ALERT = 80002, FIGHT = 2411, ENTER = 2001;
const realNow = Date.now; let clock; Date.now = () => clock === undefined ? realNow() : clock;
/** 把时钟拨到北京时间。 */
const at = (month, day, hour = 12, minute = 0, second = 0, year = 2026) => { clock = Date.UTC(year, month - 1, day, hour - 8, minute, second); };
const text = packet => packet && packet.body.toString('utf8', 4);
const message = packet => ({ type: packet.body.readUInt16BE(0), npc: packet.body.readUInt16BE(2), text: packet.body.toString('utf8', 12) });
/** 客户端报告地图就绪，等活动处理完。 */
async function ready(p) { const start = p.packets.length; await send(p, READY); await new Promise(done => setTimeout(done, 30)); await Festivals.Settled(p); return p.last = p.packets.slice(start); }
async function enter(p, mapId) {
    const start = p.packets.length; await p.MapManager.HandleEnterMap({ mapId, mapType: 0, x: 500, y: 300 }); assert.equal(p.packets.slice(start).some(packet => [MESSAGE, ALERT].includes(packet.command)), false); await ready(p);
    p.last = p.packets.slice(start); return p.last.filter(packet => packet.command === MESSAGE).map(message);
}
const invited = messages => messages.filter(m => m.type === EGG).map(m => m.npc);
const egg = async (p, host) => { const reply = await send(p, EGG, u32(host)); if (reply.result) return { error: text(p.last.find(packet => packet.command === ALERT)) }; const [bonus, petId, catchTime, n, ...pairs] = words(reply); assert.equal(bonus, host); assert.equal(pairs.length, n * 2); return { petId, catchTime, n, id: pairs[0], count: pairs[1] }; };
const test = async (name, run) => { await run(); passed.push(name); clock = undefined; };
const { hosts, eggs } = festivals.newYear, { santa, gift } = festivals.christmas;

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    Config.Config.services.game.defaultSuperNono = false; if (Config.Game) Config.Game.defaultSuperNono = false;
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();

    await test('the season runs from Dec 25 to Dec 31, Beijing time', async () => {
        for (const [args, open] of [[[12, 24, 23, 59, 59], false], [[12, 25, 0], true], [[12, 31, 23, 59, 59], true], [[1, 1, 0, 0, 0, 2027], false], [[7, 1], false]]) { at(...args); assert.equal(Boolean(Festivals.ChristmasSeason()), open, args.join()); }
        for (const [args, host] of [[[12, 31, 19, 59, 59], 0], [[12, 31, 20], 1], [[12, 31, 20, 4, 59], 1], [[12, 31, 20, 5], 2], [[12, 31, 20, 59, 59], 12], [[12, 31, 21], 0], [[12, 30, 20], 0]]) { at(...args); assert.equal(Festivals.CurrentHost(), host, args.join()); }
        assert.deepEqual(hosts.map(h => h.mapId), [1, 4, 5, 9, 7, 103, 6, 103, 8, 101, 107, 102]);
    });
    await test('the hat is given once a year, the umbrella needs a following Super NoNo', async () => {
        const p = await account('hat'); at(12, 24); assert.deepEqual(await enter(p, 1), []); assert.equal(count(p, gift.hat), 0);
        at(12, 25); await enter(p, 4); assert.equal(count(p, gift.hat), 0);
        await enter(p, 1); assert.equal(count(p, gift.hat), 1); assert.match(text(p.last.find(packet => packet.command === ALERT)), /赛尔圣诞帽.*储存箱/); assert.equal(count(p, gift.superNonoUmbrella), 0);
        await enter(p, 1); assert.equal(p.last.some(packet => packet.command === ALERT), false);
        Object.assign(p.Data, { superNono: 1, hasNono: 1, nonoState: 3 }); await enter(p, 1);
        assert.deepEqual([count(p, gift.hat), count(p, gift.superNonoUmbrella)], [1, 1]);
        const again = await relogin(p); await enter(again, 1); assert.deepEqual([count(again, gift.hat), count(again, gift.superNonoUmbrella)], [1, 1]);
        at(12, 25, 12, 0, 0, 2027); await enter(again, 1); assert.equal(count(again, gift.hat), 1); // 明年还有就不重复塞
    });
    await test('logging in inside the cabin works too: the gift waits until the client has loaded the map', async () => {
        const p = await account('login'); at(12, 25); p.Data.mapID = 1; await ready(p);
        assert.equal(count(p, gift.hat), 1); assert.ok(p.last.some(packet => packet.command === ALERT)); assert.equal(p.last.filter(packet => packet.command === MESSAGE).length, 1);
        await ready(p); assert.equal(p.last.some(packet => [MESSAGE, ALERT].includes(packet.command)), false); // 对战结束后也会再请求一次
        const q = await account('login-party'); at(12, 31, 20, 2); q.Data.mapID = 1; await ready(q);
        assert.deepEqual(invited(q.last.filter(packet => packet.command === MESSAGE).map(message)), [1]);
    });
    await test('one letter per login', async () => {
        const p = await account('mail'); at(12, 26); assert.equal((await enter(p, 10)).filter(m => m.type === 0).length, 1); assert.equal((await enter(p, 11)).length, 0);
        assert.equal((await enter(await relogin(p), 10)).length, 1);
    });
    await test('Santa fights only in the season and gives one missing piece a day', async () => {
        const p = await account('santa'); clock = realNow(); assert.ok(await p.PetManager.GivePet(300, 100, NOW() - 50, 'test')); await p.Data.save();
        p.Data.mapID = santa.mapId; at(12, 24);
        assert.equal((await send(p, FIGHT, u32(0))).result, 900); assert.match(text(p.last.find(packet => packet.command === ALERT)), /12月25日到31日/);
        at(12, 25); p.Data.mapID = 1; assert.notEqual((await send(p, FIGHT, u32(0))).result, 0); p.Data.mapID = santa.mapId;
        assert.equal((await send(p, FIGHT, u32(0))).result, 0); const battle = p.BattleManager.GetCurrentBattle();
        assert.equal(battle.enemy.id, santa.petId); assert.equal(battle.enemy.level, 40);
        const win = () => Festivals.GrantSantaGift(p, battle, santa.mapId), got = [];
        for (let day = 25; day < 30; day++) { at(12, day); const [reward] = await win(); got.push(reward.itemId); assert.deepEqual(await win(), []); }
        assert.deepEqual(got.sort(), santa.cloths); at(12, 30); assert.deepEqual(await win(), [santa.afterSet]);
        assert.deepEqual(await Festivals.GrantSantaGift(p, { ...battle, enemy: { id: 7 } }, santa.mapId), []); at(1, 2); assert.deepEqual(await win(), []);
        const again = await relogin(p); for (const id of santa.cloths) assert.equal(count(again, id), 1);
    });
    await test('a real victory over Santa includes the outfit piece in the battle rewards', async () => {
        const p = await account('victory'); clock = realNow(); assert.ok(await p.PetManager.GivePet(300, 100, NOW() - 50, 'test')); at(12, 25); p.Data.mapID = santa.mapId;
        assert.equal((await send(p, FIGHT, u32(0))).result, 0); const manager = p.BattleManager, battle = manager.GetCurrentBattle();
        const result = await manager._rewardService.ProcessVictoryReward(p.Uid, battle, manager._currentBattleMapId, manager._currentBattleSlot >= 0 ? manager._currentBattleSlot : undefined, manager._currentBattleOriginalPetId >= 0 ? manager._currentBattleOriginalPetId : undefined);
        assert.equal(manager._currentBattleSlot, -1);
        assert.equal(result.failedStage, undefined); const pieces = result.rewardItems.filter(item => santa.cloths.includes(item.itemId)); assert.equal(pieces.length, 1); assert.equal(count(p, pieces[0].itemId), 1);
    });
    await test('twelve hosts, twelve eggs, one Zula a year', async () => {
        const p = await account('party'), before = p.Data.coins, exp = p.Data.allocatableExp; let coins = 0, gained = 0, pets = 0, last;
        for (let i = 0; i < 12; i++) {
            at(12, 31, 20, i * 5 + 1); assert.deepEqual(invited(await enter(p, hosts[i].mapId)), [i + 1]);
            const items = count(p, 400501), reward = await egg(p, i + 1); assert.equal(reward.n, 1);
            assert.ok(eggs.some(e => (e.coins ? 1 : e.experience ? 3 : e.itemId) === reward.id && (e.coins || e.experience || e.count) === reward.count));
            if (reward.id === 1) coins += reward.count; else if (reward.id === 3) gained += reward.count; else if (reward.id === 400501) assert.equal(count(p, 400501), items + reward.count);
            if (reward.petId) { pets++; assert.equal(reward.petId, 196); last = reward; }
            assert.deepEqual(await egg(p, i + 1), { petId: 0, catchTime: 0, n: 0, id: undefined, count: undefined }); assert.deepEqual(invited(await enter(p, hosts[i].mapId)).filter(Boolean), []);
        }
        // 先进仓库，由面板请求放进背包（重新登录时空背包会自动补一只，所以在这里检查）
        const pet = p.PetManager.PetData.PetList.find(entry => entry.catchTime === last.catchTime); assert.equal(pet.isInBag, false); assert.equal(pet.level, 1);
        assert.equal(pets, 1); assert.equal(p.Data.coins, before + coins); assert.equal(p.Data.allocatableExp, exp + gained);
        const again = await relogin(p); assert.equal(again.PetManager.PetData.PetList.filter(pet => pet.petId === 196).length, 1); assert.equal(again.Data.coins, before + coins);
        at(12, 31, 20, 1, 0, 2027); again.Data.mapID = 1; assert.equal((await egg(again, 1)).n, 1); // 明年又能领
    });
    await test('wrong time, wrong room and bad requests give nothing', async () => {
        const p = await account('refused'); p.Data.mapID = 1;
        for (const args of [[12, 31, 19, 59], [12, 31, 21], [12, 25, 20, 1]]) { at(...args); assert.match((await egg(p, 1)).error, /时间不对/); }
        at(12, 31, 20, 6); assert.match((await egg(p, 1)).error, /时间不对/); assert.match((await egg(p, 2)).error, /船长罗杰在船长室/); assert.match((await egg(p, 99)).error, /时间不对/);
        assert.equal((await send(p, EGG, Buffer.alloc(2))).result, 900); assert.equal(p.Data.coins, 5000);
    });
    await test('a full stack refuses the egg and keeps the chance; double clicks pay once', async () => {
        const p = await account('full', Object.fromEntries(eggs.filter(e => e.itemId).map(e => [e.itemId, load('GameServer/Game/Item/ItemSystem').ItemSystem.GetMaxStack(e.itemId)])));
        const random = Math.random; at(12, 31, 20, 1); p.Data.mapID = 1;
        Math.random = () => 0.5; try { assert.ok(eggs[3].itemId); assert.match((await egg(p, 1)).error, /放不下/); Math.random = () => 0.2; assert.equal((await egg(p, 1)).id, 3); } finally { Math.random = random; }
        const q = await account('double'); q.Data.mapID = 1; Math.random = () => 0.1; // 赛尔豆那一档
        try { await Promise.all([1, 2, 3].map(() => new (Handlers.Get(EGG))().Handle(q.Session, { UserID: q.Uid }, u32(1)))); } finally { Math.random = random; }
        assert.equal(q.Data.coins, 5000 + eggs[0].coins);
    });
    await test('the timetable opens once on New Year\'s Eve; waiting in the room is enough to be invited', async () => {
        const p = await account('wait'); at(12, 30, 20); assert.deepEqual(invited(await enter(p, 1)), []);
        at(12, 31, 19, 59, 59); assert.deepEqual(invited(await enter(p, 1)), [0]);
        const start = p.packets.length; at(12, 31, 20, 0, 0); await new Promise(done => setTimeout(done, 1800));
        assert.deepEqual(invited(p.packets.slice(start).filter(packet => packet.command === MESSAGE).map(message)), [1]);
        at(12, 31, 19, 30); assert.deepEqual(invited(await enter(p, 1)), []); // 时间表每次登录只弹一次
    });
    await test('the client opens the official panels for these messages', async () => {
        const { parseSwf } = require('./lib/swf-compile.cjs'), overlay = path.join(app, '../client/overlay'), fs = require('node:fs');
        const tag = parseSwf(fs.readFileSync(path.join(overlay, 'dll/NieoCore.swf'))).tags.find(t => t.name === 'com/robot/app/cmd/SysMsgCmdListener');
        for (const word of ['ZadanShow', 'LiPinListPanel', 'unshift']) assert.ok(tag.payload.includes(word), word);
        for (const file of ['ZadanPanel.swf', 'LiPinListPanel.swf']) assert.ok(parseSwf(fs.readFileSync(path.join(overlay, 'module/com/robot/module/app', file))).tags.length > 5);
    });
    print('PASS ' + passed.length + '\n' + passed.map(name => '  ok ' + name).join('\n')); process.exit(0);
})().catch(error => { print('已通过: ' + passed.join(' | ')); print(error.stack); process.exit(1); });
