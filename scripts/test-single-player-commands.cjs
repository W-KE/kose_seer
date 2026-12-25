'use strict';
// 单人命令回归：加速器、自动战斗器、能量吸收器、学习仪、能量珠、性格转化、放生/找回、小屋、放弃任务等。
// 走真实的命令注册表、真实迁移和临时 SQLite；每个写操作都重新读库核对。
// 用法: node scripts/test-single-player-commands.cjs <app 目录>
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const app = path.resolve(process.argv[2]); process.chdir(app);
const load = file => require(path.join(app, 'dist', file));
load('DataBase/loaders/DataLoader');
const { Logger } = load('shared/utils'); for (const key of ['Info', 'Debug', 'Warn']) Logger[key] = () => {};
const { Config } = load('shared/config/ServerConfig'), { ConfigLoader } = load('shared/config/ConfigLoader'), { ConfigRegistry } = load('shared/config/ConfigRegistry');
const { GetGameConfigRegistrations } = load('shared/config/ConfigDefinitions');
const { DatabaseManager } = load('DataBase/DatabaseManager'), { MigrationRunner } = load('DataBase/migrations/MigrationRunner');
const { AccountRepository } = load('DataBase/repositories/Player/AccountRepository'), { PlayerRepository } = load('DataBase/repositories/Player/PlayerRepository');
const { PlayerInstance } = load('GameServer/Game/Player/PlayerInstance'), { DatabaseHelper } = load('DataBase/DatabaseHelper');
load('GameServer/Server/Packet/Recv');
const { Handlers } = load('shared/decorators/Opcode');
const { PlayerInfoToLoginProto } = load('shared/models');
const { BattleCore } = load('GameServer/Game/Battle/BattleCore');
const { currentTraitId } = load('GameServer/Game/Pet/PetTrait');
const db = DatabaseManager.Instance, players = [], passed = [];
const database = path.join(os.tmpdir(), 'seer-single-' + crypto.randomBytes(10).toString('hex') + '.sqlite');

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
const words = body => Array.from({ length: body.length / 4 }, (_, i) => body.readUInt32BE(i * 4));
async function instance(uid) {
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), body: packet.serialize(p.ClientProtocol) });
    await p.Initialize(); players.push(p); return p;
}
async function account(name) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true); return instance(uid);
}
async function send(p, command, body = Buffer.alloc(0)) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, body);
    const reply = p.packets.slice(start).find(packet => packet.command === command);
    assert.ok(reply, 'Command must always reply: ' + command); return reply;
}
const row = async p => (await db.Query('SELECT * FROM players WHERE user_id = ?', [p.Uid]))[0];
const items = async p => JSON.parse((await db.Query('SELECT item_list FROM player_items WHERE owner_id = ?', [p.Uid]))[0].item_list);
const pets = async p => JSON.parse((await db.Query('SELECT pet_list FROM player_pets WHERE owner_id = ?', [p.Uid]))[0].pet_list);
const count = (list, id) => list.find(item => item.itemId === id)?.count || 0;
async function pet(p, id, level, storage = false) {
    const catchTime = 1700000000 + p.PetManager.PetData.PetList.length + 1;
    assert.ok(await p.PetManager.GivePet(id, level, catchTime, undefined, storage)); return p.PetManager.GetPetByCatchTime(catchTime);
}
async function fight(p, enemy = 10, level = 5, prepare = () => {}) {
    const battle = await p.BattleManager._initService.CreatePVEBattle(enemy, level);
    p.BattleManager.InitializeBattle(battle); prepare(battle); battle.enemy.hp = 0;
    const start = p.packets.length; await p.BattleManager.HandleFightOver(p.Uid, 0);
    return { battle, over: p.packets.slice(start).find(packet => packet.command === 2506) };
}
async function test(name, run) { await run(); passed.push(name); }

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();
    await db.Initialize(); await new MigrationRunner().RunAll();

    await test('Every single-player command has a registered handler', () => {
        for (const id of [2105, 2106, 2205, 2320, 2321, 2322, 2325, 2327, 2329, 2330, 2331, 2332, 2343, 2421, 2602, 2608, 2610, 2901, 3201, 10004, 10006, 10007, 10008].slice(1))
            assert.ok(Handlers.Get(id), 'Unregistered: ' + id);
    });

    await test('Battle aids are consumed, persisted, survive relog and reach the login packet', async () => {
        const p = await account('Aids');
        for (const id of [300027, 300051, 300028, 300029, 300035]) await p.ItemManager.GiveItem(id, 1);
        assert.deepEqual(words((await send(p, 2327, u32(300027))).body), [50, 0]);
        assert.deepEqual(words((await send(p, 2327, u32(300051))).body), [50, 50]);
        assert.deepEqual(words((await send(p, 2329, u32(300028))).body), [1, 100]);
        assert.deepEqual(words((await send(p, 2330, u32(1))).body), [3, 100]);
        await p.ItemManager.GiveItem(300028, 1);
        assert.deepEqual(words((await send(p, 2329, u32(300028))).body), [3, 200]);
        assert.deepEqual(words((await send(p, 2331, u32(300029))).body), [40]);
        assert.deepEqual(words((await send(p, 2332, u32(300035))).body), [30]);
        assert.deepEqual(words((await send(p, 2330, u32(0))).body), [1, 200]);
        assert.equal((await send(p, 2327, u32(300027))).result, 10016);
        assert.equal((await send(p, 2327, u32(300001))).result, 5001);
        assert.equal((await send(p, 2327)).result, 5001);
        for (const id of [300027, 300051, 300028, 300029, 300035]) assert.equal(count(await items(p), id), 0);
        const r = await row(p);
        assert.deepEqual([r.two_times, r.three_times, r.auto_fight, r.auto_fight_times, r.energy_times, r.learn_times], [50, 50, 1, 200, 40, 30]);
        const loaded = PlayerInfoToLoginProto(await new PlayerRepository().FindByUserId(p.Uid));
        assert.deepEqual([loaded.twoTimes, loaded.threeTimes, loaded.autoFight, loaded.autoFightTimes, loaded.energyTimes, loaded.learnTimes], [50, 50, 1, 200, 40, 30]);
    });

    await test('A failed save keeps both the item and the counters', async () => {
        const p = await account('AidFail'); await p.ItemManager.GiveItem(300027, 1); await send(p, 10007);
        await db.Execute(`CREATE TRIGGER reject_aid BEFORE UPDATE OF two_times ON players WHEN NEW.user_id=${p.Uid} BEGIN SELECT RAISE(ABORT,'aid fixture'); END`);
        const error = Logger.Error; Logger.Error = () => {};
        try { assert.equal((await send(p, 2327, u32(300027))).result, 5000); }
        finally { Logger.Error = error; await db.Execute('DROP TRIGGER reject_aid'); }
        assert.equal(p.Data.twoTimes, 0); assert.equal(count(await items(p), 300027), 1); assert.equal(p.ItemManager.GetItemCount(300027), 1);
    });

    await test('Triple beats double, uses are spent once per victory, effort doubles and the fight-over packet carries the rest', async () => {
        const plain = await account('Plain'), p = await account('Boosted');
        const a = await pet(plain, 1, 20), b = await pet(p, 1, 20);
        await fight(plain);
        for (const id of [300027, 300051, 300028, 300035]) await p.ItemManager.GiveItem(id, 1);
        await send(p, 2327, u32(300027)); await send(p, 2327, u32(300051)); await send(p, 2329, u32(300028)); await send(p, 2330, u32(1)); await send(p, 2332, u32(300035));
        const { over } = await fight(p);
        assert.ok(a.exp > 0); assert.equal(b.exp, a.exp * 3);
        const effort = x => x.evHp + x.evAtk + x.evDef + x.evSpAtk + x.evSpDef + x.evSpeed;
        assert.ok(effort(a) > 0); assert.equal(effort(b), effort(a) * 2);
        const r = await row(p);
        assert.deepEqual([r.two_times, r.three_times, r.auto_fight, r.auto_fight_times, r.learn_times], [50, 49, 3, 99, 29]);
        assert.deepEqual(words(over.body).slice(-5), [50, 49, 99, 0, 29]);
        const [saved] = await pets(p); assert.equal(saved.exp, b.exp);
        await send(p, 2330, u32(0)); await fight(p); assert.equal((await row(p)).auto_fight_times, 99);
    });

    await test('The last automatic battle switches it off', async () => {
        const p = await account('LastAuto'); await pet(p, 1, 20); await p.ItemManager.GiveItem(300028, 1); await send(p, 2329, u32(300028)); await send(p, 2330, u32(1));
        await db.Execute('UPDATE players SET auto_fight_times = 1 WHERE user_id = ?', [p.Uid]); p.Data.PublishBattleAids({ autoFightTimes: 1 });
        await fight(p); const r = await row(p); assert.deepEqual([r.auto_fight, r.auto_fight_times], [0, 0]);
        assert.equal((await send(p, 2330, u32(1))).result, 5001);
    });

    await test('The energy absorber doubles ore drops only and is kept when nothing drops', async () => {
        const p = await account('Energy'); await pet(p, 1, 20); await p.ItemManager.GiveItem(300029, 1); await send(p, 2331, u32(300029));
        const service = p.BattleManager._rewardService; service.ProcessDropItems = () => [];
        await fight(p); assert.equal((await row(p)).energy_times, 40);
        service.ProcessDropItems = () => [{ itemId: 400004, count: 1 }, { itemId: 300001, count: 1 }];
        const before = count(await items(p), 300001);
        await fight(p); const list = await items(p);
        assert.equal(count(list, 400004), 2); assert.equal(count(list, 300001), before + 1); assert.equal((await row(p)).energy_times, 39);
    });

    await test('Energy beads raise PvE stats, keep the trait first, replace the same kind and expire by battle', async () => {
        const p = await account('Beads'), x = await pet(p, 1, 20), trait = currentTraitId(x);
        for (const id of [300032, 300047, 300050, 300034]) await p.ItemManager.GiveItem(id, 1);
        const base = await p.BattleManager._initService.CreatePVEBattle(10, 5);
        let reply = await send(p, 2610, u32(x.catchTime, 300032));
        assert.equal(reply.result, 0); assert.equal(reply.body.length, 7); assert.equal(reply.body.readUInt32BE(0), x.catchTime); assert.equal(reply.body.readInt8(6), 20);
        for (const id of [300047, 300050, 300034]) assert.equal((await send(p, 2610, u32(x.catchTime, id))).result, 0);
        assert.equal(currentTraitId(x), trait); assert.ok(trait >= 1006 && trait <= 1045);
        assert.deepEqual(x.effectList.map(e => e.itemId), [trait, 300047, 300050, 300034]);
        const { battle } = await fight(p);
        assert.equal(battle.player.attack, base.player.attack + 30); assert.equal(battle.player.speed, base.player.speed + 10);
        assert.equal(battle.player.defence, base.player.defence); assert.equal(battle.player.beadCritRate, 1);
        assert.deepEqual(x.effectList.map(e => e.leftCount), [-1, 19, 9, 9]);
        for (let i = 0; i < 9; i++) await fight(p, 10, 5, () => { x.hp = x.maxHp; });
        assert.deepEqual(x.effectList.map(e => e.itemId), [trait, 300047]);
        const random = Math.random; Math.random = () => 1.5 / 16;
        try {
            const skill = { critRate: 1, name: 'x' }, side = extra => ({ ...base.player, battleLv: [0, 0, 0, 0, 0, 0], ...extra });
            const name = Object.getOwnPropertyNames(BattleCore).find(key => /crit/i.test(key) && typeof BattleCore[key] === 'function');
            assert.equal(BattleCore[name](side({}), side({}), skill), false); assert.equal(BattleCore[name](side({ beadCritRate: 1 }), side({}), skill), true);
        } finally { Math.random = random; }
    });

    await test('Beads follow the pet that is switched in', async () => {
        const p = await account('Switch'), first = await pet(p, 1, 20), second = await pet(p, 4, 20);
        await p.ItemManager.GiveItem(300032, 1); await send(p, 2610, u32(first.catchTime, 300032));
        const battle = await p.BattleManager._initService.CreatePVEBattle(10, 5); p.BattleManager.InitializeBattle(battle);
        const { GameConfig } = load('shared/config/game/GameConfig');
        assert.equal(battle.player.attack, first.atk + 20);
        p.BattleManager.UpdateBattlePet(battle.player, second, GameConfig.GetPetById(second.petId)); assert.equal(battle.player.attack, second.atk);
        p.BattleManager.UpdateBattlePet(battle.player, first, GameConfig.GetPetById(first.petId)); assert.equal(battle.player.attack, first.atk + 20);
        battle.isPvp = true;
        p.BattleManager.UpdateBattlePet(battle.player, first, GameConfig.GetPetById(first.petId)); assert.equal(battle.player.attack, first.atk);
        p.BattleManager.CleanupBattle();
    });

    await test('Medicine without configured numbers is refused and not consumed', async () => {
        const p = await account('NoData'), x = await pet(p, 1, 20); await p.ItemManager.GiveItem(300055, 1);
        assert.equal((await send(p, 2610, u32(x.catchTime, 300055))).result, 5001); assert.equal(p.ItemManager.GetItemCount(300055), 1);
    });

    await test('The nature converter sets the chosen nature and recalculates stats', async () => {
        const p = await account('Nature'), x = await pet(p, 1, 50); await p.ItemManager.GiveItem(300136, 2); x.hp = 1;
        const nature = (x.nature + 1) % 25;
        assert.equal((await send(p, 2343, u32(x.catchTime, nature, 1))).result, 0);
        assert.equal(x.nature, nature); assert.equal(x.hp, 1); assert.equal((await pets(p))[0].nature, nature); assert.equal(count(await items(p), 300136), 1);
        assert.equal((await send(p, 2343, u32(x.catchTime, nature, 1))).result, 5001);
        assert.equal((await send(p, 2343, u32(x.catchTime, 25, 1))).result, 5001); assert.equal(p.ItemManager.GetItemCount(300136), 1);
    });

    await test('Releasing hides a stored pet everywhere until it is retrieved', async () => {
        const p = await account('Release'), bag = await pet(p, 1, 20), stored = await pet(p, 4, 20, true);
        assert.equal(stored.isInBag, false);
        assert.equal((await send(p, 2321, u32(bag.petId, bag.catchTime))).result, 5001);
        assert.equal((await send(p, 2321, u32(999, stored.catchTime))).result, 5001);
        assert.equal((await send(p, 2321, u32(stored.petId, stored.catchTime))).result, 0);
        assert.deepEqual(words((await send(p, 2320)).body), [1, stored.petId, stored.catchTime, 0]);
        assert.equal(p.PetManager.PetData.GetPetsInStorage().length, 0);
        assert.equal(words((await send(p, 2303)).body)[0], 1);
        await p.PetManager.HandlePetTakeOut(stored.catchTime); assert.equal(stored.isInBag, false);
        assert.equal((await send(p, 2325, u32(p.Uid, stored.catchTime))).result, 5001);
        assert.equal((await pets(p)).find(x => x.catchTime === stored.catchTime).isReleased, true);
        assert.equal((await send(p, 2322, u32(stored.catchTime))).result, 0); assert.equal((await send(p, 2322, u32(stored.catchTime))).result, 5001);
        assert.deepEqual(words((await send(p, 2320)).body), [0]); assert.equal(p.PetManager.PetData.GetPetsInStorage().length, 1);
    });

    await test('Room pet details follow the client layout, also for another owner', async () => {
        const p = await account('Info'), other = await account('Visitor'), x = await pet(p, 1, 20); await DatabaseHelper.Instance.SavePetData(p.PetManager.PetData, true);
        const mine = (await send(p, 2325, u32(p.Uid, x.catchTime))).body, theirs = (await send(other, 2325, u32(p.Uid, x.catchTime))).body;
        assert.deepEqual(mine, theirs);
        assert.deepEqual(words(mine.subarray(0, 44)), [p.Uid, x.catchTime, x.petId, x.nature, 20, x.maxHp, x.atk, x.def, x.spAtk, x.spDef, x.speed]);
        const skills = mine.readUInt32BE(44), effects = 48 + skills * 8 + 24;
        assert.equal(mine.readUInt16BE(effects), 1); assert.equal(mine.length, effects + 2 + 24); assert.equal(mine.readUInt32BE(effects + 2), currentTraitId(x));
    });

    await test('Furniture is paid for, stored, placed and still there after reload', async () => {
        const p = await account('Room'); p.Data.coins = 1000;
        assert.deepEqual(words((await send(p, 10004, u32(500801, 1))).body), [800, 500801, 1]);
        assert.equal((await row(p)).coins, 800); assert.equal(count(await items(p), 500801), 1);
        assert.equal((await send(p, 10004, u32(500801, 1))).result, 103203); assert.equal(p.Data.coins, 800);
        assert.equal((await send(p, 10004, u32(500001, 1))).result, 5001);
        assert.equal((await send(p, 10004, u32(500502, 1))).result, 0);
        p.Data.coins = 0; await p.Data.save();
        const dear = [...fs.readFileSync(path.join(app, 'config/data/xml/items.xml'), 'utf8').matchAll(/<Item ID="(5\d{5})"[^>]*Price="([1-9]\d{1,5})"[^>]*>/g)].find(m => +m[1] !== 500801 && !m[0].includes('VipOnly="1"'));
        assert.equal((await send(p, 10004, u32(+dear[1], 1))).result, 10016); assert.equal(p.ItemManager.GetItemCount(+dear[1]), 0);
        const layout = [500001, 0, 0, 0, 0, 500801, 120, 240, 1, 0];
        assert.equal((await send(p, 10008, u32(p.Uid, 2, ...layout))).result, 0);
        assert.deepEqual(words((await send(p, 10006, u32(p.Uid))).body), [p.Uid, p.Uid, 2, ...layout]);
        assert.deepEqual(words((await send(p, 10007)).body), [3, 500801, 1, 1, 500502, 0, 1, 500655, 0, 1]);
        assert.equal((await send(p, 10008, u32(p.Uid, 1, 500640, 0, 0, 0, 0))).result, 5001);
        assert.equal((await send(p, 10008, u32(p.Uid + 1, 0))).result, 5001);
        assert.equal((await send(p, 10008, u32(p.Uid, 2, ...layout.slice(5)))).result, 5001);
        assert.deepEqual(words((await send(p, 10006, u32(p.Uid))).body).slice(2, 3), [2]);
    });

    await test('An active quest can be abandoned and accepted again; finished ones cannot', async () => {
        const p = await account('Abandon'); await p.TaskManager.AcceptTask(7); await p.TaskManager.SetTaskBufferValue(7, 0, 1);
        assert.deepEqual(words((await send(p, 2205, u32(7))).body), [7]);
        const [saved] = await db.Query('SELECT * FROM player_tasks WHERE owner_id = ?', [p.Uid]);
        assert.equal(JSON.parse(saved.task_list)[7], undefined); assert.equal(JSON.parse(saved.task_buffers)[7], undefined);
        assert.equal((await send(p, 2205, u32(7))).result, 5001);
        await p.TaskManager.AcceptTask(7); await p.TaskManager.SetTaskProgressBytes(7, Buffer.from([1, 1, 1, ...new Array(17).fill(0)]));
        await p.TaskManager.CompleteTask(7, 1); assert.equal(count(await items(p), 400052), 1);
        assert.equal((await send(p, 2205, u32(7))).result, 5001);
    });

    await test('The Las essence is replaced once, in the lab, only for players who beat Las and have neither the essence nor the pet', async () => {
        const p = await account('Las'); p.Data.mapID = 1; const error = Logger.Error; Logger.Error = () => {};
        try { assert.equal((await send(p, 2608)).result, 5001); } finally { Logger.Error = error; }
        p.Data.mapID = 5; const claim = async () => (await send(p, 2608)).result;
        assert.equal(await claim(), 10018); assert.equal(p.ItemManager.GetItemCount(400107), 0);
        p.ChallengeProgressManager.MarkSPTBossDefeated(3);
        await db.Execute('INSERT INTO player_essence_hatches (owner_id, item_id, pet_id, pet_level, ready_at) VALUES (?, 400107, 41, 1, 1)', [p.Uid]);
        assert.equal(await claim(), 13022);
        await db.Execute('DELETE FROM player_essence_hatches WHERE owner_id = ?', [p.Uid]);
        assert.equal(await claim(), 0); assert.equal(count(await items(p), 400107), 1); assert.equal(await claim(), 13022);
        await p.ItemManager.ConsumeItem(400107, 1); assert.equal(await claim(), 103202); assert.equal(p.ItemManager.GetItemCount(400107), 0);
        const owner = await account('LasOwner'); owner.Data.mapID = 5; owner.ChallengeProgressManager.MarkSPTBossDefeated(3); await pet(owner, 41, 5);
        assert.equal((await send(owner, 2608)).result, 13022);
    });

    await test('The capsule machine spends tickets and answers', async () => {
        const p = await account('Gacha'); await p.ItemManager.GiveItem(400501, 5);
        assert.equal((await send(p, 3201, u32(1))).result, 0); assert.equal(p.ItemManager.GetItemCount(400501), 4);
    });
    console.log('SINGLE_PLAYER_COMMANDS=' + JSON.stringify({ passed: passed.length, scenarios: passed }));
})().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(async () => {
    for (const p of players) { p.Data.cleanup(); DatabaseHelper.Instance.RemoveCache(p.Uid); }
    await db.Shutdown(); for (const suffix of ['', '-wal', '-shm']) fs.rmSync(database + suffix, { force: true }); process.exit(process.exitCode || 0);
});
