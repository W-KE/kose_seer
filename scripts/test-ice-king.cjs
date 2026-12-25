'use strict';
// 冰系精灵争霸赛回归：赛期、小游戏和勇士的斯诺冰牌、每天上限、奖杯、冰系精灵限制、米鲁套装兑换、登录包、客户端补丁。
// 走真实的命令注册表、真实迁移和临时 SQLite，时间用假时钟。用法: node scripts/test-ice-king.cjs <app 目录>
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
const database = path.join(os.tmpdir(), 'seer-iceking-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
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
const { GameConfig } = load('shared/config/game/GameConfig');
const IceKing = load('GameServer/Game/Festival/IceKing'), Festivals = load('GameServer/Game/Festival/Festivals'), festivals = require(path.join(app, 'config/data/json/festivals.json')), rules = festivals.iceKing;
const { PlayerInfoToLoginProto } = load('shared/models/PlayerConverter');
festivals.panelDelayMs = 0;
const JOIN = 5001, OVER = 5002, FIGHT = 2411, SWITCH = 2407, MEDAL = 8009, ALERT = 80002, MESSAGE = 8002, READY = 2003, EXCHANGE = 2901, ENERGY = 400021, SNOW = rules.mapId;
const realNow = Date.now; let clock; Date.now = () => clock === undefined ? realNow() : clock;
const at = (year, month, day, hour = 12, minute = 0, second = 0) => { clock = Date.UTC(year, month - 1, day, hour - 8, minute, second); };
const text = packet => packet && packet.body.toString('utf8', 4), alerts = p => p.last.filter(packet => packet.command === ALERT).map(text);
const medals = p => p.last.filter(packet => packet.command === MEDAL).map(packet => words(packet)[0]);
const test = async (name, run) => { await run(); passed.push(name); clock = undefined; };
/** petIds 依次进背包，第一只是首发。 */
async function player(name, petIds = [], items = {}) {
    const p = await account(name, items); clock = realNow();
    for (const [i, petId] of petIds.entries()) assert.ok(await p.PetManager.GivePet(petId, 100, NOW() - 50 + i, 'test'));
    await p.Data.save(); p.Data.mapID = SNOW; return p;
}
async function play(p, gameId, score) { const joined = await send(p, JOIN, u32(gameId)); assert.equal(joined.result, 0); const over = await send(p, OVER, u32(score, score)); assert.equal(over.result, 0); return medals(p); }
/** 真打：一回合一回合出招直到分出胜负（我方每回合补满体力，只验证流程）。 */
async function win(p, region) {
    const reply = await send(p, FIGHT, u32(region)); assert.equal(reply.result, 0); const manager = p.BattleManager, battle = manager.GetCurrentBattle(), start = p.packets.length;
    await send(p, 2404); let turns = 0;
    for (; manager.GetCurrentBattle() && turns < 60; turns++) {
        battle.player.hp = battle.player.maxHp; const hit = battle.player.skills.find(id => GameConfig.GetSkillById(id)?.Power > 0); assert.ok(hit, '首发没有攻击技能');
        const before = p.packets.length; await send(p, 2405, u32(hit)); assert.ok(p.packets.slice(before).some(packet => packet.command === 2505 || packet.command === 2506), '出招后没有回合结果');
    }
    assert.ok(!manager.GetCurrentBattle(), '60 回合还没分出胜负'); await new Promise(done => setTimeout(done, 20)); p.last = p.packets.slice(start); return { battle, medals: medals(p) };
}

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    Config.Config.services.game.defaultSuperNono = false; if (Config.Game) Config.Game.defaultSuperNono = false;
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();

    await test('the season runs from Dec 31 to Jan 14, Beijing time, across the year boundary', async () => {
        for (const [args, open] of [[[2026, 12, 30, 23, 59, 59], false], [[2026, 12, 31, 0], true], [[2027, 1, 1], true], [[2027, 1, 14, 23, 59, 59], true], [[2027, 1, 15, 0], false], [[2027, 7, 1], false], [[2027, 12, 31], true]]) { at(...args); assert.equal(Boolean(IceKing.Season()), open, args.join()); }
    });
    await test('the minigames pay medals to players with an ice pet, only in the season', async () => {
        const p = await player('games', [162]); at(2026, 12, 30); assert.deepEqual(await play(p, 1, 100), []); assert.equal(count(p, ENERGY), 3);
        at(2027, 1, 5); for (const [game, score, expected] of [[1, 100, 10], [2, 41, 5], [3, 10, 1], [4, 95, 10]]) assert.deepEqual(await play(p, game, score), [expected]);
        assert.deepEqual(await play(p, 2, 0), []); assert.equal(p.Data.monBtlMedal, 26); assert.ok(count(p, ENERGY) > 3);
        await send(p, OVER, u32(100, 100)); assert.deepEqual(medals(p), []); // 没有开局就结算
        const q = await player('no-ice', [300]); at(2027, 1, 5); assert.deepEqual(await play(q, 1, 100), []); assert.match(alerts(q)[0], /带上冰系精灵/); assert.equal(count(q, ENERGY), 3);
        const again = await relogin(p); assert.equal(again.Data.monBtlMedal, 26); assert.equal(PlayerInfoToLoginProto(again.Data).monBtlMedal, 26);
    });
    await test('the three warriors fight one on one and pay three medals', async () => {
        const p = await player('warriors', [162, 300]); at(2027, 1, 5);
        for (const [i, warrior] of rules.warriors.entries()) {
            const { battle, medals: got } = await win(p, warrior.region); assert.deepEqual([battle.enemy.id, battle.enemy.level], [warrior.petId, warrior.level]); assert.deepEqual(got, [3]); assert.equal(p.Data.monBtlMedal, 3 * (i + 1));
        }
        assert.equal((await send(p, FIGHT, u32(1))).result, 0); const spare = p.PetManager.GetPetsInBag().find(pet => pet.petId === 300);
        assert.equal((await send(p, SWITCH, u32(spare.catchTime))).result, 900); assert.match(alerts(p)[0], /一对一/); p.BattleManager.CleanupBattle();
    });
    await test('warriors refuse other elements, other maps and other dates', async () => {
        const p = await player('refused', [300, 162]); at(2027, 1, 5); assert.equal((await send(p, FIGHT, u32(1))).result, 900); assert.match(alerts(p)[0], /冰系精灵设为首发/); assert.ok(!p.BattleManager.GetCurrentBattle());
        const q = await player('late', [162]); at(2027, 1, 15); assert.equal((await send(q, FIGHT, u32(2))).result, 900); assert.match(alerts(q)[0], /12月31日到1月14日/);
        at(2027, 1, 5); q.Data.mapID = 1; assert.notEqual((await send(q, FIGHT, u32(2))).result, 0); assert.ok(!q.BattleManager.GetCurrentBattle());
    });
    await test('200 medals a day at most; trophies arrive at the promised totals, once', async () => {
        const p = await player('trophies', [162]), [bronze, silver, gold] = rules.trophies; const have = () => rules.trophies.map(t => count(p, t.itemId));
        at(2027, 1, 5); for (let i = 0; i < 5; i++) await play(p, 1, 100); assert.deepEqual(have(), [0, 0, 0]);
        await play(p, 1, 100); assert.equal(p.Data.monBtlMedal, bronze.medals); assert.deepEqual(have(), [1, 0, 0]); assert.match(alerts(p)[0], /斯诺冰季.*基地/);
        await win(p, 1); for (let i = 0; i < 13; i++) await play(p, 1, 100); assert.equal(p.Data.monBtlMedal, 193); assert.deepEqual(have(), [1, 1, 0]);
        assert.deepEqual(await play(p, 1, 100), [7]); assert.equal(p.Data.monBtlMedal, 200); assert.deepEqual(await play(p, 1, 100), []); assert.match(alerts(p)[0], /明天再来/);
        at(2027, 1, 6); for (let i = 0; i < 20; i++) await play(p, 1, 100); assert.equal(p.Data.monBtlMedal, gold.medals); assert.deepEqual(have(), [1, 1, 1]);
        const again = await relogin(p); at(2027, 12, 31); again.Data.mapID = SNOW; await play(again, 1, 100); assert.deepEqual(rules.trophies.map(t => count(again, t.itemId)), [1, 1, 1]); assert.equal(again.Data.monBtlMedal, 410);
    });
    await test('simultaneous awards never exceed the daily limit', async () => {
        const p = await player('race', [162]); at(2027, 1, 5); for (let i = 0; i < 19; i++) await play(p, 1, 100); assert.equal(p.Data.monBtlMedal, 190);
        await Promise.all([1, 2, 3].map(() => IceKing.FinishGame(p, 80))); assert.equal(p.Data.monBtlMedal, 200); assert.equal((await relogin(p)).Data.monBtlMedal, 200);
    });
    await test('the Milu suit costs snowball energy at the prices on the official panel, all year round', async () => {
        const p = await player('suit', [], { [ENERGY]: 79 }); at(2027, 7, 1);
        for (const [id, item, left] of [[165, 100270, 64], [164, 100269, 34], [166, 100271, 14]]) { const reply = await send(p, EXCHANGE, u32(id)); assert.equal(reply.result, 0); assert.deepEqual(words(reply), [0, 0, p.Data.fightBadge || 0, 1, item, 1]); assert.equal(count(p, item), 1); assert.equal(count(p, ENERGY), left); }
        assert.equal((await send(p, EXCHANGE, u32(167))).result, 900); assert.match(alerts(p)[0], /雪球能源不够，要15个/); assert.equal(count(p, 100272), 0); assert.equal(count(p, ENERGY), 14);
        assert.equal((await send(p, EXCHANGE, u32(165))).result, 900); assert.equal(count(p, ENERGY), 14);
        const q = await player('elsewhere', [], { [ENERGY]: 80 }); q.Data.mapID = 6; assert.equal((await send(q, EXCHANGE, u32(164))).result, 5001); assert.equal(count(q, ENERGY), 80);
        const r = await player('owned', [], { [ENERGY]: 80 }); await send(r, EXCHANGE, u32(164)); assert.equal((await send(r, EXCHANGE, u32(164))).result, 900); assert.match(alerts(r)[0], /已经有米鲁头冠/); assert.equal(count(r, ENERGY), 50);
    });
    await test('one invitation letter per login, and the opening ceremony can be completed', async () => {
        const p = await player('letter', [162]); at(2027, 1, 5); const letters = async () => { const start = p.packets.length; p.MapManager && Festivals.OnEnterMap(p); await send(p, READY); await new Promise(done => setTimeout(done, 30)); await Festivals.Settled(p); return p.packets.slice(start).filter(packet => packet.command === MESSAGE).map(packet => packet.body.toString('utf8', 12)); };
        const [letter, ...rest] = await letters(); assert.match(letter, /冰系精灵争霸赛/); assert.equal(rest.length, 0); assert.equal((await letters()).length, 0);
        await p.TaskManager.AcceptTask(62); await p.TaskManager.CompleteTask(62, 0); assert.ok(p.TaskManager.TaskData.IsTaskCompleted(62));
    });
    await test('the Milu in the snow house joins once, as the official one-time task', async () => {
        const p = await player('milu', [162]); await p.TaskManager.AcceptTask(463); await p.TaskManager.CompleteTask(463, 0); assert.ok(p.TaskManager.TaskData.IsTaskCompleted(463));
        assert.equal(p.PetManager.PetData.PetList.filter(pet => pet.petId === 161).length, 1); await assert.rejects(async () => { await p.TaskManager.AcceptTask(463); });
    });
    await test('the client offers the tournament and ships the official panels', async () => {
        const { parseSwf } = require('./lib/swf-compile.cjs'), overlay = path.join(app, '../client/overlay'), fs = require('node:fs');
        const map = parseSwf(fs.readFileSync(path.join(overlay, 'dll/NieoCore.swf'))).tags.find(t => t.name === 'com/robot/app/mapProcess/MapProcess_51').payload.toString('utf8');
        for (const warrior of rules.warriors) assert.ok(map.includes(`${warrior.name}（${warrior.level}级）`)); assert.ok(map.includes(`${rules.start.month}月${rules.start.day}日到${rules.end.month}月${rules.end.day}日`));
        for (const file of ['resource/bounsMovie/joinin.swf', 'resource/book/gamerule.swf', 'module/com/robot/module/task/Task62Panel.swf', 'module/com/robot/module/app/IcePetScroeList.swf', 'module/com/robot/module/app/IcePetHotList.swf']) assert.ok(parseSwf(fs.readFileSync(path.join(overlay, file))).tags.length > 5, file);
    });
    print('PASS ' + passed.length + '\n' + passed.map(name => '  ok ' + name).join('\n')); process.exit(0);
})().catch(error => { print('已通过: ' + passed.join(' | ')); print(error.stack); process.exit(1); });
