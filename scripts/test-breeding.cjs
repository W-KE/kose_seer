'use strict';
// 精灵繁殖回归：配对、花费、冷却、孵化、照顾、领取、孵化剂、首次送蛋、小屋培育仓。
// 走真实的命令注册表、真实迁移和临时 SQLite。用法: node scripts/test-breeding.cjs <app 目录>
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const app = path.resolve(process.argv[2]); process.chdir(app);
const load = file => require(path.join(app, 'dist', file));
load('DataBase/loaders/DataLoader');
const { Logger } = load('shared/utils'); for (const key of ['Info', 'Debug', 'Warn']) Logger[key] = () => {};
const { Config } = load('shared/config/ServerConfig'), { ConfigLoader } = load('shared/config/ConfigLoader'), { ConfigRegistry } = load('shared/config/ConfigRegistry');
const { GetGameConfigRegistrations } = load('shared/config/ConfigDefinitions'), { GameConfig } = load('shared/config/game/GameConfig');
const { DatabaseManager } = load('DataBase/DatabaseManager'), { MigrationRunner } = load('DataBase/migrations/MigrationRunner');
const { AccountRepository } = load('DataBase/repositories/Player/AccountRepository'), { PlayerRepository } = load('DataBase/repositories/Player/PlayerRepository');
const { PlayerInstance } = load('GameServer/Game/Player/PlayerInstance'), { DatabaseHelper } = load('DataBase/DatabaseHelper');
load('GameServer/Server/Packet/Recv');
const { Handlers } = load('shared/decorators/Opcode');
const db = DatabaseManager.Instance, players = [], passed = [];
const database = path.join(os.tmpdir(), 'seer-breeding-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const HOUR = 3600, MATES = 2364, INFO = 2365, EGGS = 2367, HATCH = 2368, CARE = 2369, TAKE = 2370, BREED = 2374, QUICK_EGG = 2375, QUICK_NOW = 9755;

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
const words = body => Array.from({ length: body.length / 4 }, (_, i) => body.readUInt32BE(i * 4));
async function instance(uid) {
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), body: packet.serialize(p.ClientProtocol) });
    await p.Initialize(); players.push(p); return p;
}
async function account(name, coins = 20000) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true);
    await db.Execute('UPDATE players SET coins = ? WHERE user_id = ?', [coins, uid]); return instance(uid);
}
async function send(p, command, ...values) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, u32(...values));
    const reply = p.packets.slice(start).find(packet => packet.command === command);
    assert.ok(reply, 'Command must always reply: ' + command); return { ...reply, words: reply.body.length % 4 ? [] : words(reply.body) };
}
/** 同时发两次同样的请求，返回两条回复。 */
async function twice(p, command, ...values) {
    const start = p.packets.length; await Promise.all([send(p, command, ...values), send(p, command, ...values)]);
    const replies = p.packets.slice(start).filter(packet => packet.command === command); assert.equal(replies.length, 2);
    return replies.map(reply => ({ ...reply, words: words(reply.body) }));
}
const info = async p => { const w = (await send(p, INFO)).words; assert.equal(w.length, 11); return { cooldown: w[2], state: w[7], left: w[8], egg: w[9], intimacy: w[10] }; };
const eggs = async p => { const [n, ...rest] = (await send(p, EGGS)).words; assert.equal(rest.length, n * 3); return Array.from({ length: n }, (_, i) => rest.slice(i * 3, i * 3 + 3)); };
const coins = async p => (await db.Query('SELECT coins FROM players WHERE user_id = ?', [p.Uid]))[0].coins;
const pets = async p => JSON.parse((await db.Query('SELECT pet_list FROM player_pets WHERE owner_id = ?', [p.Uid]))[0].pet_list);
const config = () => ConfigLoader.Instance.LoadJson('data/json/breeding.json');
const ready = p => db.Execute('UPDATE player_breeding SET ready_at = 1 WHERE owner_id = ?', [p.Uid]);
const rested = p => db.Execute('UPDATE player_breeding SET cooldown_until = 0 WHERE owner_id = ?', [p.Uid]);
async function pet(p, id, level = 50, storage = false) {
    const catchTime = 1700000001 + p.PetManager.PetData.PetList.length;
    assert.ok(await p.PetManager.GivePet(id, level, catchTime, undefined, storage)); return catchTime;
}
async function pair(p, egg = config().eggs[1]) { return [await pet(p, egg.male), await pet(p, egg.female)]; }
async function hatching(name) {
    const p = await account(name); assert.equal((await send(p, BREED, ...await pair(p))).result, 0);
    const [[owner, time]] = await eggs(p); assert.equal((await send(p, HATCH, owner, time)).result, 0); return p;
}
async function test(name, run) { await run(); passed.push(name); }

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();
    await db.Initialize(); await new MigrationRunner().RunAll();

    await test('Every formula has a male father, a female mother, and known offspring whose odds sum to 100', () => {
        const list = config().eggs; assert.deepEqual(list.map(egg => egg.id), [1, 2, 3, 4, 5, 6, 7, 8]);
        for (const egg of list) {
            assert.equal(Number(GameConfig.GetPetById(egg.male).Gender), 1); assert.equal(Number(GameConfig.GetPetById(egg.female).Gender), 2);
            assert.equal(egg.outputs.length, egg.weights.length); assert.equal(egg.weights.reduce((a, b) => a + b), 100);
            for (const id of egg.outputs) assert.ok(GameConfig.GetPetById(id));
        }
    });

    await test('Both parents of every egg can be caught in the wild, with a rare one at least every ten visits', async () => {
        const { maps } = ConfigLoader.Instance.LoadJson('data/json/map-ogres.json'), p = await account('Wild'), spawns = p.MapSpawnManager;
        const youngest = id => { const from = Number(GameConfig.GetPetById(id).EvolvesFrom); return from ? youngest(from) : id; };
        for (const parent of config().eggs.flatMap(egg => [egg.male, egg.female])) {
            const root = youngest(parent), home = Object.keys(maps).filter(id => maps[id].ogres.some(ogre => ogre.petId === root && ogre.catchable));
            assert.ok(home.length, `${parent} has no wild source`);
            const { ogres, spawnProbability } = maps[home[0]], lowest = Math.min(...ogres.map(ogre => ogre.weight)), rare = ogres.filter(ogre => ogre.weight === lowest).map(ogre => ogre.petId);
            let seenRare = false, seenRoot = false;
            for (let visit = 1; visit <= 2000 && !seenRoot; visit++) {
                spawns.OnEnterMap(Number(home[0])); const found = spawns.GetMapOgres(Number(home[0])).map(ogre => ogre.originalPetId ?? ogre.petId);
                seenRare ||= found.some(id => rare.includes(id)); seenRoot = found.includes(root);
                if (visit === 10 && spawnProbability === undefined) assert.ok(seenRare, `Map ${home[0]} showed nothing rare in ten visits`);
            }
            assert.ok(seenRoot, `${root} never appears on map ${home[0]}`);
        }
    });

    await test('Only matching level-50 females in the bag are offered', async () => {
        const p = await account('Mates'), egg = config().eggs[1], [male, female] = await pair(p);
        await pet(p, egg.female, 49); await pet(p, egg.female, 60, true); await pet(p, config().eggs[3].female, 60);
        assert.deepEqual((await send(p, MATES, male)).words, [1, female]);
        assert.deepEqual((await send(p, MATES, female)).words, [0]); assert.deepEqual((await send(p, MATES, 12345)).words, [0]);
    });

    await test('Breeding charges 5000, gives one egg, keeps both parents and starts a 72-hour cooldown that survives relog', async () => {
        const p = await account('Breed'), parents = await pair(p);
        assert.deepEqual(await info(p), { cooldown: 0, state: 0, left: 0, egg: 0, intimacy: 1 });
        const replies = await twice(p, BREED, ...parents);
        assert.deepEqual(replies.map(r => r.result).sort(), [0, 5001]);
        assert.equal(await coins(p), 15000); assert.equal(p.Data.coins, 15000);
        const list = await eggs(p); assert.equal(list.length, 1); assert.deepEqual([list[0][0], list[0][2]], [p.Uid, 2]);
        assert.equal((await pets(p)).length, 2);
        const again = await instance(p.Uid), state = await info(again);
        assert.ok(state.cooldown > 72 * HOUR - 10 && state.cooldown <= 72 * HOUR); assert.deepEqual(await eggs(again), list);
        await rested(again); assert.equal((await send(again, BREED, ...parents)).result, 0); assert.equal((await eggs(again)).length, 2);
    });

    await test('Refused breeding costs nothing', async () => {
        const poor = await account('Poor', 4999); assert.equal((await send(poor, BREED, ...await pair(poor))).result, 10016);
        assert.equal(await coins(poor), 4999); assert.equal((await info(poor)).cooldown, 0); assert.equal((await eggs(poor)).length, 0);
        const p = await account('Refused'), [male, female] = await pair(p), young = await pet(p, config().eggs[1].female, 49);
        for (const bad of [[female, male], [male, male], [male, young], [male, 999]]) assert.equal((await send(p, BREED, ...bad)).result, 5001);
        assert.equal((await send(p, BREED, male)).result, 5001);
        assert.equal(await coins(p), 20000); assert.equal((await eggs(p)).length, 0);
    });

    await test('An egg hatches once, one at a time, and only by its owner', async () => {
        const p = await hatching('Hatch'), state = await info(p);
        assert.equal(state.state, 1); assert.equal(state.egg, 2); assert.ok(state.left > 24 * HOUR - 10 && state.left <= 24 * HOUR);
        assert.equal((await eggs(p)).length, 0); assert.equal((await send(p, TAKE)).result, 5001);
        await rested(p); const parents = p.PetManager.PetData.PetList.map(entry => entry.catchTime);
        assert.equal((await send(p, BREED, ...parents)).result, 0); const [[owner, time]] = await eggs(p);
        assert.equal((await send(p, HATCH, owner, time)).result, 5001); assert.equal((await eggs(p)).length, 1);
        const thief = await account('Thief'); assert.equal((await send(thief, HATCH, owner, time)).result, 5001);
    });

    await test('Each kind of care counts once, in five intimacy steps, without changing the hatching time', async () => {
        const p = await hatching('Care'), before = (await info(p)).left, seen = [];
        for (const action of [1, 1, 2, 3, 4, 4]) seen.push((await send(p, CARE, action)).words[0]);
        assert.deepEqual(seen, [2, 2, 3, 4, 5, 5]);
        const state = await info(p); assert.equal(state.intimacy, 5); assert.ok(Math.abs(before - state.left) <= 5);
        for (const bad of [0, 5]) assert.equal((await send(p, CARE, bad)).result, 5001);
        const idle = await account('Idle'); assert.equal((await send(idle, CARE, 1)).result, 5001);
    });

    await test('A finished egg becomes one level-1 offspring in storage that can be moved to the bag', async () => {
        const p = await hatching('Take'); await send(p, CARE, 1); await ready(p); assert.equal((await info(p)).state, 2);
        assert.deepEqual((await send(p, CARE, 2)).words, [2]);
        const replies = await twice(p, TAKE); assert.deepEqual(replies.map(r => r.result).sort(), [0, 5001]);
        const [id, time] = replies.find(r => r.result === 0).words, baby = (await pets(p)).find(entry => entry.catchTime === time);
        assert.ok(config().eggs[1].outputs.includes(id)); assert.equal(baby.petId, id); assert.equal(baby.level, 1); assert.equal(baby.isInBag, false);
        assert.ok(baby.skillArray.length && baby.hp > 0); assert.equal((await pets(p)).length, 3); assert.equal(p.Data.petAllNum, 3);
        assert.deepEqual(await info(p), { ...(await info(p)), state: 0, left: 0, egg: 0, intimacy: 1 });
        await send(p, 2304, time, 1); assert.equal(p.PetManager.GetPetByCatchTime(time).isInBag, true);
    });

    await test('The hatching agent finishes a waiting or a running egg and is only spent on success', async () => {
        const p = await account('Quick'); assert.equal((await send(p, BREED, ...await pair(p))).result, 0); const [[owner, time]] = await eggs(p);
        assert.equal((await send(p, QUICK_EGG, owner, time)).result, 10016); assert.equal((await eggs(p)).length, 1);
        await p.ItemManager.GiveItem(400082, 1);
        assert.equal((await send(p, QUICK_NOW)).result, 5001); assert.equal((await send(p, QUICK_EGG, owner, time + 1)).result, 5001);
        assert.equal(p.ItemManager.GetItemCount(400082), 1); assert.equal((await pets(p)).length, 2);
        assert.equal((await send(p, QUICK_EGG, owner, time)).words.length, 2);
        assert.equal(p.ItemManager.GetItemCount(400082), 0); assert.equal((await eggs(p)).length, 0); assert.equal((await pets(p)).length, 3);
        const running = await hatching('QuickNow'); await running.ItemManager.GiveItem(400082, 1);
        assert.equal((await send(running, QUICK_NOW)).words.length, 2); assert.equal((await info(running)).state, 0); assert.equal((await pets(running)).length, 3);
    });

    await test('More care raises the lowest talent of the baby; the agent counts as full care', async () => {
        const lowest = async p => { const baby = (await pets(p)).at(-1); return Math.min(...['dvHp', 'dvAtk', 'dvDef', 'dvSpAtk', 'dvSpDef', 'dvSpeed'].map(key => { assert.ok(baby[key] <= 31); return baby[key]; })); };
        for (let round = 0; round < 6; round++) {
            const cared = await hatching('Talent' + round); for (const action of [1, 2, 3, 4]) await send(cared, CARE, action);
            await ready(cared); assert.equal((await send(cared, TAKE)).result, 0); assert.ok(await lowest(cared) >= 20);
            const quick = await hatching('QuickTalent' + round); await quick.ItemManager.GiveItem(400082, 1);
            assert.equal((await send(quick, QUICK_NOW)).result, 0); assert.ok(await lowest(quick) >= 20);
        }
    });

    await test('The hatching agent can be bought for coins', async () => {
        const p = await account('Shop'), body = Buffer.concat([u32(200247), Buffer.from([0, 1])]);
        await new (Handlers.Get(1102))().Handle(p.Session, { UserID: p.Uid }, body);
        assert.equal(p.ItemManager.GetItemCount(400082), 1); assert.equal(await coins(p), 18000);
    });

    await test('Opening the pod for the first time gives exactly one egg', async () => {
        const p = await account('Intro'); const first = await send(p, 2202, 123, 1); assert.equal(first.result, 0);
        const list = await eggs(p); assert.equal(list.length, 1); assert.ok(list[0][2] >= 1 && list[0][2] <= 8);
        const error = Logger.Error; Logger.Error = () => {}; try { assert.notEqual((await send(p, 2202, 123, 1)).result, 0); } finally { Logger.Error = error; }
        assert.equal((await eggs(p)).length, 1); const again = await instance(p.Uid); assert.ok(again.TaskManager.TaskData.IsTaskCompleted(123));
    });

    await test('The free pod appears once in the room storage and can be placed', async () => {
        const p = await account('Pod');
        for (let i = 0; i < 2; i++) { const { words: w } = await send(p, 10007); assert.equal(w[0], 1); assert.equal(w[1], 500655); }
        assert.equal(p.ItemManager.GetItemCount(500655), 1);
        assert.equal((await send(p, 10008, p.Uid, 1, 500655, 300, 300, 0, 0)).result, 0);
    });

    console.log('BREEDING=' + JSON.stringify({ passed: passed.length, scenarios: passed }));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
    for (const p of players) { p.Data.cleanup(); DatabaseHelper.Instance.RemoveCache(p.Uid); }
    await db.Shutdown(); for (const suffix of ['', '-wal', '-shm']) fs.rmSync(database + suffix, { force: true }); process.exit(process.exitCode || 0);
});
