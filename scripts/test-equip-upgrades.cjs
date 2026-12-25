'use strict';
// 装备强化回归：强化表与官方一致、扣材料、等级保存、穿戴外观等级、战斗加成。
// 走真实的命令注册表、真实迁移和临时 SQLite。用法: node scripts/test-equip-upgrades.cjs <app 目录>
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
const database = path.join(os.tmpdir(), 'seer-equip-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const ITEM_LIST = 2605, CHANGE_CLOTH = 2604, UPGRADE = 2609, WAIST = 100266, ARMOR = 100267, AURA = 100268, CATALYST = 400054;

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
const words = body => body.length % 4 ? [] : Array.from({ length: body.length / 4 }, (_, i) => body.readUInt32BE(i * 4));
async function account(name) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true);
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), words: words(packet.serialize(p.ClientProtocol)) });
    await p.Initialize(); players.push(p); return p;
}
async function send(p, command, ...values) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, u32(...values));
    return p.packets.slice(start);
}
const upgrade = async (p, sendId) => { const [reply, ...rest] = await send(p, UPGRADE, sendId); assert.equal(reply.command, UPGRADE); assert.equal(reply.result, 0); assert.equal(reply.words.length, 1); return { ok: reply.words[0], rest }; };
const give = (p, stock) => { p.ItemManager.ItemData.ItemList = Object.entries(stock).map(([id, count]) => ({ itemId: +id, count, expireTime: 0x057E40 })); };
const stock = p => Object.fromEntries(p.ItemManager.ItemData.ItemList.map(item => [item.itemId, item.count]));
const saved = async p => JSON.parse((await db.Query('SELECT item_list FROM player_items WHERE owner_id = ?', [p.Uid]))[0].item_list);
const listed = async (p, id) => { const [{ words: w }] = await send(p, ITEM_LIST, 100001, 200000, 0); for (let i = 1; i < w.length; i += 4) if (w[i] === id) return w[i + 3]; };
const table = () => ConfigLoader.Instance.LoadJson('data/json/equip-upgrades.json').equips;
async function test(name, run) { await run(); passed.push(name); }

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();

    await test('table is complete and every cost is a real item', async () => {
        assert.deepEqual(table().flatMap(e => e.upgrades.map(u => u.sendId)), [1, 2, 3, 4, 5, 6]);
        for (const equip of table()) {
            assert.equal(GameConfig.GetItemById(equip.itemId).Name, equip.name); assert.equal(equip.percentByLevel.length, 3);
            assert.deepEqual(equip.upgrades.map(u => u.level), [2, 3]);
            for (const [itemId, count] of equip.upgrades.flatMap(u => u.cost)) { assert.ok(GameConfig.GetItemById(itemId), String(itemId)); assert.ok(count > 0); }
        }
    });
    await test('gear without a stored level counts as level 1, ordinary items stay 0', async () => {
        const p = await account('level'); give(p, { [WAIST]: 1, 100014: 1 });
        assert.equal(await listed(p, WAIST), 1); assert.equal(await listed(p, 100014), 0);
    });
    await test('two upgrades spend the listed materials, persist, and stop at level 3', async () => {
        const p = await account('upgrade'); give(p, { [WAIST]: 1, [CATALYST]: 2, 400002: 15, 400001: 24, 400016: 9 });
        assert.equal((await upgrade(p, 1)).ok, 1); assert.deepEqual(stock(p), { [WAIST]: 1, [CATALYST]: 1, 400002: 10, 400001: 16, 400016: 6 });
        assert.equal(await listed(p, WAIST), 2); assert.equal((await saved(p)).find(i => i.itemId === WAIST).level, 2);
        assert.equal((await upgrade(p, 1)).ok, 0); // 同一级不能强化两次
        assert.equal((await upgrade(p, 2)).ok, 1); assert.deepEqual(stock(p), { [WAIST]: 1, 400001: 1, 400016: 1 });
        assert.equal(await listed(p, WAIST), 3); assert.equal((await upgrade(p, 2)).ok, 0); assert.equal(await listed(p, WAIST), 3);
        const again = JSON.parse(JSON.stringify(await saved(p))); assert.equal(again.find(i => i.itemId === WAIST).level, 3);
        p.ItemManager.ItemData.AddItem(400001, 5, 0); await DatabaseHelper.Instance.SaveItemData(p.ItemManager.ItemData);
        assert.equal((await saved(p)).find(i => i.itemId === WAIST).level, 3); // 其他物品变动不会丢等级
    });
    await test('rejected upgrades change nothing', async () => {
        const p = await account('reject'), full = { [CATALYST]: 1, 400010: 3, 400006: 2, 400007: 2 };
        for (const [bag, sendId] of [[full, 3], [{ ...full, [ARMOR]: 1, 400007: 1 }, 3], [{ [ARMOR]: 1, 400010: 9, 400006: 9, 400007: 9 }, 3],
            [{ ...full, [ARMOR]: 1, [CATALYST]: 5, 400010: 9, 400006: 9, 400007: 9 }, 4], [{ ...full, [ARMOR]: 1 }, 0], [{ ...full, [ARMOR]: 1 }, 7]]) {
            give(p, bag); const before = stock(p); assert.equal((await upgrade(p, sendId)).ok, 0); assert.deepEqual(stock(p), before);
        }
        const start = p.packets.length;
        await new (Handlers.Get(UPGRADE))().Handle(p.Session, {}, Buffer.alloc(0)); assert.deepEqual(p.packets.slice(start).map(x => x.words), [[0]]);
    });
    await test('double click only upgrades once', async () => {
        const p = await account('double'); give(p, { [AURA]: 1, [CATALYST]: 1, 400012: 1, 400004: 5, 400008: 2 });
        const start = p.packets.length;
        await Promise.all([1, 2].map(() => new (Handlers.Get(UPGRADE))().Handle(p.Session, {}, u32(5))));
        assert.deepEqual(p.packets.slice(start).map(x => x.words[0]).sort(), [0, 1]); assert.deepEqual(stock(p), { [AURA]: 1 });
    });
    await test('worn gear shows its level on the player', async () => {
        const p = await account('worn'); give(p, { [WAIST]: 1, 100014: 1, [CATALYST]: 1, 400002: 5, 400001: 8, 400016: 3 });
        const [wear] = await send(p, CHANGE_CLOTH, 2, WAIST, 100014); assert.equal(wear.command, CHANGE_CLOTH); assert.deepEqual(wear.words, [p.Uid, 2, WAIST, 1, 100014, 0]);
        const { rest } = await upgrade(p, 1); assert.deepEqual(rest.map(x => x.command), [CHANGE_CLOTH]); assert.deepEqual(rest[0].words, [p.Uid, 2, WAIST, 2, 100014, 0]);
        assert.deepEqual(p.MapManager.buildUserInfo(p.Uid, p.Data, 0, 0, p).clothes, [{ id: WAIST, level: 2 }, { id: 100014, level: 0 }]);
        p.Data.clothIds = []; give(p, { [ARMOR]: 1, [CATALYST]: 1, 400010: 3, 400006: 2, 400007: 2 }); assert.deepEqual((await upgrade(p, 3)).rest, []); // 没穿就不用刷新外观
    });
    await test('battle bonus follows gear, level and wearing', async () => {
        const p = await account('battle'); await p.PetManager.GivePet(1, 50, 1700000001); await p.PetManager.GivePet(4, 50, 1700000002);
        const [pet, second] = p.PetManager.GetPetsInBag(); for (const x of [pet, second]) x.hp = x.maxHp;
        const init = p.BattleManager._initService, build = () => init.BuildPlayerBattlePet(init.GetPlayerPet());
        give(p, {}); p.Data.clothIds = []; const plain = build(), pick = b => [b.hp, b.maxHp, b.attack, b.defence, b.spAtk, b.spDef, b.speed];
        const [hp, maxHp, atk, def, spAtk, spDef, speed] = pick(plain); assert.equal(hp, maxHp);
        const up = (value, percent) => Math.floor(value * (100 + percent) / 100);
        p.Data.clothIds = [WAIST]; assert.deepEqual(pick(build()), pick(plain)); // 背包里没有就没有加成
        give(p, { [WAIST]: 1, [ARMOR]: 1, [AURA]: 1 }); p.Data.clothIds = []; assert.deepEqual(pick(build()), pick(plain)); // 没穿也没有
        for (const [level, percent] of [[1, 3], [2, 4], [3, 5]]) {
            for (const item of p.ItemManager.ItemData.ItemList) item.level = level;
            p.Data.clothIds = [WAIST]; assert.deepEqual(pick(build()), [up(maxHp, percent), up(maxHp, percent), atk, def, spAtk, spDef, speed]);
            p.Data.clothIds = [ARMOR]; assert.deepEqual(pick(build()), [hp, maxHp, atk, up(def, percent), spAtk, spDef, speed]);
            p.Data.clothIds = [AURA]; assert.deepEqual(pick(build()), [hp, maxHp, atk, def, spAtk, up(spDef, percent), speed]);
        }
        assert.equal(pet.maxHp, maxHp); assert.equal(pet.def, def); // 不改存档里的属性
        p.Data.clothIds = [WAIST]; const current = init.GetPlayerPet().pet; current.hp = maxHp - 10; assert.equal(build().hp, maxHp - 10); assert.equal(build().maxHp, up(maxHp, 5)); current.hp = maxHp;

        // 换精灵：第一次上场满体力，换下再换回来保持剩余体力；战后不超过原来的上限
        const m = p.BattleManager, battle = await init.CreatePVEBattle(10, 5); m.InitializeBattle(battle);
        const other = [pet, second].find(x => x.catchTime !== battle.player.catchTime), first = [pet, second].find(x => x !== other), config = x => GameConfig.GetPetById(x.petId);
        const top = up(first.maxHp, 5); assert.equal(battle.player.hp, top); battle.player.hp = top - 3; m._battlePetHPMap.set(first.catchTime, top - 3);
        m.UpdateBattlePet(battle.player, other, config(other)); assert.equal(battle.player.hp, up(other.maxHp, 5)); assert.equal(battle.player.maxHp, up(other.maxHp, 5));
        m._battlePetHPMap.set(other.catchTime, 7);
        m.UpdateBattlePet(battle.player, first, config(first)); assert.equal(battle.player.hp, top - 3); assert.equal(battle.player.maxHp, top);
        const savedMax = first.maxHp; await m.SyncBattlePetHP(); assert.equal(first.hp, Math.min(savedMax, top - 3)); assert.equal(first.maxHp, savedMax); assert.equal(other.hp, 7);
    });
    console.log(`通过 ${passed.length} 项：\n- ` + passed.join('\n- '));
})().catch(error => { console.error('失败，已通过：', passed, '\n', error); process.exitCode = 1; }).finally(async () => {
    for (const p of players) { p.Data.cleanup(); DatabaseHelper.Instance.RemoveCache(p.Uid); }
    await db.Shutdown();
    for (const suffix of ['', '-wal', '-shm']) { try { fs.rmSync(database + suffix, { force: true }); } catch {} }
    process.exit(process.exitCode || 0);
});
