'use strict';
// NoNo 芯片回归：合成、领取、装入、AI、变色、玩具、充电、模拟训练、超能成长、经验加成、老账号迁移、客户端手册里的配方都能合成。
// 走真实的命令注册表、真实迁移和临时 SQLite。用法: node scripts/test-nono-chips.cjs <app 目录>
const assert = require('node:assert/strict'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const app = path.resolve(process.argv[2]); process.chdir(app);
const load = file => require(path.join(app, 'dist', file));
load('DataBase/loaders/DataLoader');
const { Logger } = load('shared/utils'); for (const key of ['Info', 'Debug', 'Warn', 'Error']) Logger[key] = () => {};
const print = console.log; console.log = () => {};
const { Config } = load('shared/config/ServerConfig'), { ConfigLoader } = load('shared/config/ConfigLoader'), { ConfigRegistry } = load('shared/config/ConfigRegistry');
const { GetGameConfigRegistrations } = load('shared/config/ConfigDefinitions');
const { DatabaseManager } = load('DataBase/DatabaseManager'), { MigrationRunner } = load('DataBase/migrations/MigrationRunner');
const { Migration038AddNonoChips } = load('DataBase/migrations/scripts/038_add_nono_chips');
const { AccountRepository } = load('DataBase/repositories/Player/AccountRepository'), { PlayerRepository } = load('DataBase/repositories/Player/PlayerRepository');
const { PlayerInstance } = load('GameServer/Game/Player/PlayerInstance'), { DataCache } = load('DataBase/cache/DataCache');
const PlayerConverter = load('shared/models/PlayerConverter');
const { PetCalculator } = load('GameServer/Game/Pet/PetCalculator');
const Chips = load('GameServer/Game/NoNo/NoNoChips');
load('GameServer/Server/Packet/Recv');
const { Handlers } = load('shared/decorators/Opcode');
const db = DatabaseManager.Instance, passed = [];
const database = path.join(os.tmpdir(), 'seer-nono-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const INFO = 9003, MIX = 9004, USE = 9010, COLOR = 9012, PLAY = 9013, OPEN = 9014, LIST = 9015, CHARGE = 9016, START = 9017, END = 9018, MATE = 9022, CLAIM = 9023;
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
const mix = (p, template, ...ids) => send(p, MIX, u32(template, ids.length, ...ids.flatMap(id => [id, 1])));
const count = (p, id) => p.ItemManager.ItemData.ItemList.find(item => item.itemId === id)?.count || 0;
const stored = async (p, column) => (await db.Query(`SELECT ${column} AS v FROM players WHERE user_id=?`, [p.Uid]))[0].v;
const funcBits = packet => id => (packet.body[58 + ((id - 700001) >> 3)] >> ((id - 700001) & 7)) & 1; // func 从第 58 字节开始
const givePet = async (p, level, n) => { const t = NOW() - 1000 + n; assert.ok(await p.PetManager.GivePet(7, level, t, 'test')); return p.PetManager.PetData.PetList.find(pet => pet.catchTime === t) || p.PetManager.PetData.PetList.at(-1); };
async function test(name, run) { await run(); passed.push(name); }

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    Config.Config.services.game.defaultSuperNono = false; if (Config.Game) Config.Game.defaultSuperNono = false;
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();
    const { recipes, templateCoins } = ConfigLoader.Instance.LoadJson('data/json/nono-chips.json');

    await test('every recipe makes its chip and takes one of each material', async () => {
        for (const { chip, template, materials } of recipes) {
            const p = await account('mix', Object.fromEntries(materials.map(id => [id, 2])));
            assert.deepEqual(words(await mix(p, template, ...materials.slice().reverse())), [1, chip, 1]);
            assert.equal(count(p, chip), 1); for (const id of materials) assert.equal(count(p, id), 1);
            assert.equal(p.Data.coins, 5000 - templateCoins[template]); assert.equal(await stored(p, 'coins'), p.Data.coins);
        }
    });
    await test('a wrong mixture costs only the template', async () => {
        const p = await account('wrong', { 400001: 1, 400006: 1 });
        assert.deepEqual(words(await mix(p, 1, 400001, 400006)), [0]); assert.equal(count(p, 400001), 1); assert.equal(count(p, 400006), 1); assert.equal(p.Data.coins, 4900);
        assert.deepEqual(words(await mix(p, 2, 400001)), [0]); // 材料对、模板不对
    });
    await test('missing material, missing coins, a full stack and bad packets change nothing', async () => {
        const p = await account('limits', { 400001: 3 }, { coins: 150 });
        assert.equal((await mix(p, 1, 400002)).result, 103208); assert.equal((await mix(p, 2, 400001)).result, 10016);
        for (const body of [u32(), u32(1, 0), u32(1, 1, 400001), u32(1, 1, 400001, 5), u32(9, 1, 400001, 1), u32(1, 2, 400001, 1, 400001, 1), u32(1, 4, 1, 1, 2, 1, 3, 1, 4, 1)]) assert.notEqual((await send(p, MIX, body)).result, 0);
        assert.equal(p.Data.coins, 150); assert.equal(count(p, 400001), 3);
        const q = await account('full', { 400001: 1, 700401: 99 }); assert.equal((await mix(q, 1, 400001)).result, 103203); assert.equal(q.Data.coins, 5000); assert.equal(count(q, 400001), 1);
    });
    await test('new accounts own only the three starter functions; loading a chip opens one more', async () => {
        const p = await account('load', { 700008: 2, 700006: 1 });
        let bit = funcBits(await send(p, INFO)); assert.deepEqual([700001, 700002, 700003, 700004, 700008, 700061].map(bit), [1, 1, 1, 0, 0, 0]);
        const reply = await send(p, USE, u32(700008)); assert.equal(reply.result, 0); assert.equal(reply.body.length, 22);
        assert.deepEqual([reply.body.readUInt32BE(0), reply.body.readUInt32BE(4), reply.body.readUInt32BE(8)], [p.Uid, 700008, 95000]);
        assert.equal(count(p, 700008), 1); assert.equal((await send(p, USE, u32(700008))).result, 17006); assert.equal(count(p, 700008), 1);
        assert.equal((await send(p, USE, u32(700006))).result, 17007); assert.equal(count(p, 700006), 1); // 机械臂要 AI 2
        bit = funcBits(await send(await relogin(p), INFO)); assert.deepEqual([700007, 700008, 700009].map(bit), [0, 1, 0]);
    });
    await test('IQ raises the AI by the official curve; energy chips stop at the limit', async () => {
        assert.deepEqual([0, 99, 100, 213, 214, 79299, 79300, 1e6].map(Chips.AiLevel), [0, 0, 1, 1, 2, 99, 100, 100]);
        const p = await account('iq', { 700452: 1, 700451: 1, 700401: 1 }, { nono_power: 95000, nono_mate: 1000 });
        const reply = await send(p, USE, u32(700452)); assert.equal(reply.body.readUInt16BE(12), 4); assert.equal(reply.body.readUInt32BE(18), 500);
        await send(p, USE, u32(700451)); assert.equal(await stored(p, 'nono_iq'), 600); assert.equal(await stored(p, 'nono_ai'), 4);
        await send(p, USE, u32(700401)); assert.equal(p.Data.nonoPower, 100000); assert.equal(p.Data.nonoMate, 6000);
    });
    await test('colour chips recolour the NoNo, pure black included', async () => {
        const p = await account('colour', { 700305: 1, 700306: 1 });
        await send(p, USE, u32(700305)); assert.deepEqual(words(p.last.find(packet => packet.command === COLOR)), [p.Uid, 16512225]); assert.equal(await stored(p, 'nono_color'), 16512225);
        assert.equal((await send(p, USE, u32(700306))).result, 17012); // 超能专用
        superNono = true; const q = await account('black', { 700308: 1 }); superNono = false;
        assert.equal((await send(q, USE, u32(700308))).result, 0); assert.equal((await send(q, INFO)).body.readUInt32BE(32), 1);
    });
    await test('only owned chips can be used, and only while switched on', async () => {
        const p = await account('own', { 700401: 1 });
        assert.notEqual((await send(p, USE, u32(700402))).result, 0); for (const id of [100001, 700501, 700801, 0]) assert.equal((await send(p, USE, u32(id))).result, 17006);
        assert.deepEqual(words(await send(p, OPEN, u32(0))), [p.Uid, 0]); assert.equal((await send(p, USE, u32(700401))).result, 17003); assert.equal(count(p, 700401), 1);
        assert.deepEqual(words(await send(p, OPEN, u32(1))), [p.Uid, 1]); assert.equal((await send(p, USE, u32(700401))).result, 0);
        const none = await account('none', { 700401: 1 }, { has_nono: 0 }); assert.equal((await send(none, USE, u32(700401))).result, 17002);
    });
    await test('super chips are claimed once each and need a super NoNo', async () => {
        const p = await account('plain'); assert.equal((await send(p, CLAIM, u32(5))).result, 17015);
        for (let i = 0; i < 2; i++) assert.deepEqual(words(await send(p, CLAIM, u32(13))), [0, 0, 0, 1, 700005, 1]); assert.equal(count(p, 700005), 1); // 任务 96 不会卡住
        superNono = true; const q = await account('super'); superNono = false;
        for (const [index, chip] of [[1, 700004], [2, 700007], [3, 700009], [4, 700010], [5, 700011], [6, 700012], [7, 700014], [8, 700015], [9, 700016], [11, 700018], [12, 700019]]) {
            assert.deepEqual(words(await send(q, CLAIM, u32(index))), [0, 0, 0, 1, chip, 1]); assert.equal((await send(q, CLAIM, u32(index))).result, 17017);
            assert.equal((await send(q, USE, u32(chip))).result, 0, '装不上 ' + chip); assert.equal(count(q, chip), 0);
        }
        for (const index of [0, 14, 33]) assert.equal((await send(q, CLAIM, u32(index))).result, 5001);
        assert.equal((await send(await relogin(q), CLAIM, u32(12))).result, 17017); assert.equal(q.Data.nonoPower, 100000); // 超能不耗能量
    });
    await test('toys are kept and raise the mood', async () => {
        const p = await account('toy', { 700501: 1, 700502: 1 }, { nono_mate: 85000 });
        assert.equal((await send(p, PLAY, u32(700501))).body.readUInt32BE(14), 95000); await send(p, PLAY, u32(700501)); assert.equal(p.Data.nonoMate, 100000); assert.equal(count(p, 700501), 1); assert.equal(p.Data.nonoPower, 98000);
        assert.equal((await send(p, PLAY, u32(700502))).result, 17012); assert.equal((await send(p, PLAY, u32(700401))).result, 17006);
        const q = await account('mood', {}, { nono_mate: 0 }); assert.equal((await send(q, PLAY, u32(700501))).result, 103208); await send(q, MATE, u32(1)); assert.equal(q.Data.nonoMate, 100000);
    });
    await test('charging is settled by the clock, also across a logout', async () => {
        const p = await account('charge', {}, { nono_power: 10000 });
        assert.deepEqual(words(await send(p, CHARGE, u32(1))), [p.Uid, 1]); assert.equal(p.Data.nonoState & 1, 0);
        p.Data.nonoChargeTime -= 30 * 60; assert.equal((await send(p, INFO)).body.readUInt32BE(36), 40000);
        const q = await relogin(p); await send(q, CHARGE, u32(1)); await send(q, CHARGE, u32(0)); assert.equal(await stored(q, 'nono_power'), 40000); assert.equal(q.Data.nonoChargeTime, 0);
        const old = await account('old', {}, { nono_power: 10000, nono_charge_time: 500 }); await send(old, OPEN, u32(1)); assert.equal(old.Data.nonoPower, 10000); // 旧占位值不算充电
    });
    await test('training takes the pet away and pays only after the full course', async () => {
        const p = await account('train', { 700004: 1 }), pet = await givePet(p, 10, 1), other = await givePet(p, 10, 2);
        assert.equal((await send(p, START, u32(pet.catchTime, 1))).result, 17005); await send(p, USE, u32(700004));
        assert.equal((await send(p, START, u32(pet.catchTime, 2))).result, 5001); assert.equal((await send(p, START, u32(12345, 1))).result, 5001);
        const lead = p.PetManager.GetPetsInBag()[0], heir = lead === pet ? other : pet;
        assert.deepEqual(words(await send(p, START, u32(lead.catchTime, 3))), [lead.catchTime, 7, 0, 3]);
        assert.equal(p.Data.nonoPower, 65000); assert.equal(lead.isInBag, false); assert.equal(heir.isDefault, true);
        assert.equal((await send(p, START, u32(heir.catchTime, 1))).result, 5001); // 普通 NoNo 只有一个位置
        await p.PetManager.HandlePetTakeOut(lead.catchTime); assert.equal(lead.isInBag, false); // 训练中取不回背包
        let [n, done, time, id, left, course] = words(await send(p, LIST)); assert.deepEqual([n, done, time, id, course], [1, 0, lead.catchTime, 7, 3]); assert.ok(left > 259100 && left <= 259200);
        const q = await relogin(p), again = q.PetManager.GetPetByCatchTime(lead.catchTime), before = PetCalculator.ExpForNextLevel(10, 7);
        assert.equal(again.course, 3); again.courseEndTime = NOW() - 1; assert.deepEqual(words(await send(q, LIST)).slice(1, 2), [1]);
        assert.deepEqual(words(await send(q, END, u32(again.catchTime))), [Math.floor(before * 3 * 1.15)]);
        assert.ok(q.last.findIndex(x => x.command === 2508) < q.last.findIndex(x => x.command === END)); // 先推属性，再回结果
        assert.ok(again.level > 10); assert.equal(again.course, 0); assert.equal(again.isInBag, false); assert.equal((await send(q, END, u32(again.catchTime))).result, 5001);
        await q.PetManager.HandlePetTakeOut(again.catchTime); assert.equal(again.isInBag, true);
    });
    await test('stopping early gives nothing, top level pets are refused, super NoNo has more places', async () => {
        superNono = true; const p = await account('early', { 700004: 1 }); superNono = false; await send(p, USE, u32(700004));
        const pets = []; for (let i = 0; i < 4; i++) pets.push(await givePet(p, i === 3 ? 100 : 20, i));
        assert.equal((await send(p, START, u32(pets[3].catchTime, 1))).result, 13021);
        assert.equal((await send(p, START, u32(pets[0].catchTime, 7))).result, 0); assert.equal((await send(p, START, u32(pets[1].catchTime, 1))).result, 0); assert.equal((await send(p, START, u32(pets[2].catchTime, 1))).result, 5001);
        assert.equal(p.Data.nonoPower, 100000); p.Data.nonoSuperLevel = 5; assert.equal((await send(p, START, u32(pets[2].catchTime, 1))).result, 0);
        const { exp, level } = pets[0]; assert.deepEqual(words(await send(p, END, u32(pets[0].catchTime))), [0]); assert.deepEqual([pets[0].exp, pets[0].level, pets[0].course], [exp, level, 0]);
    });
    await test('two requests at once spend one chip and one place', async () => {
        const p = await account('race', { 700008: 2, 700004: 1 }); await Promise.all([send(p, USE, u32(700008)), send(p, USE, u32(700008))]); assert.equal(count(p, 700008), 1);
        await send(p, USE, u32(700004)); const a = await givePet(p, 10, 1), b = await givePet(p, 10, 2);
        await Promise.all([send(p, START, u32(a.catchTime, 1)), send(p, START, u32(b.catchTime, 1))]); assert.equal(words(await send(p, LIST))[0], 1);
    });
    await test('super energy grows five a day and raises the level', async () => {
        superNono = true; const p = await account('grow', {}, { nono_birth: NOW() - 20 * 86400 }); const plain = (superNono = false, await account('nogrow', {}, { nono_birth: NOW() - 20 * 86400 }));
        assert.equal(p.Data.nonoSuperEnergy, 100); assert.equal(p.Data.nonoSuperLevel, 2); assert.equal(p.Data.vipLevel, 2); assert.equal(plain.Data.nonoSuperEnergy, 0);
        await send(p, INFO); const q = await relogin(p); assert.equal(q.Data.nonoSuperEnergy, 100); // 同一天不重复涨
        await db.Execute('UPDATE players SET nono_growth_day = nono_growth_day - 70 WHERE user_id=?', [p.Uid]); const r = (DataCache.Instance.RemoveAll(q.Uid), await login(q.Uid));
        assert.equal(r.Data.nonoSuperEnergy, 450); assert.equal(r.Data.nonoSuperLevel, 4);
    });
    await test('the experience chip works only while the NoNo is on and following', async () => {
        const scale = (state, functions) => Chips.BattleExperienceScale({ nonoState: state, nonoFunctions: functions });
        assert.deepEqual([scale(3, '700007'), scale(1, '700007'), scale(2, '700007'), scale(3, '700008'), Chips.BattleExperienceScale({})], [1.1, 1, 1, 1, 1]);
    });
    await test('accounts that already had a NoNo keep every function', async () => {
        const p = await account('legacy'); const update = new Migration038AddNonoChips().upSQLite().at(-1); assert.match(update, /^UPDATE players/);
        await db.Execute(update); const kept = (await stored(p, 'nono_functions')).split(',').map(Number);
        assert.equal(kept.length, 21); for (const { chip } of recipes) if (chip < 700100) assert.ok(kept.includes(chip));
    });
    await test('the chosen flying vehicle is kept, also in the universe maps', async () => {
        const p = await account('fly'), movement = load('GameServer/Game/Universe/movement');
        for (const style of [1, 2, 3, 4]) { assert.deepEqual(words(await send(p, 2112, u32(style))), [p.Uid, style]); assert.equal(p.Data.actionType, style); }
        // 仓库里的 universe.json 没有场景，用一张全空的临时地图
        const scene = { mapId: 9700, gridSize: 10, walkMask: Array(56).fill('1'.repeat(96)) }, x = 105, y = 105;
        const loadJson = ConfigLoader.Instance.LoadJson; ConfigLoader.Instance.LoadJson = function (file) { return file.endsWith('universe.json') ? { version: 1, scenes: [scene], bossEncounters: [] } : loadJson.apply(this, arguments); };
        p.Data.mapID = scene.mapId; movement.reset(p, scene, x, y);
        assert.equal(movement.accept(p, { walkType: 1, x: x + 10, y }), false); assert.equal(movement.accept(p, { walkType: 4, x: x + 10, y }), true);
        await send(p, 2112, u32(0)); assert.equal(p.Data.actionType, 0);
    });
    await test('claimed chips are marked in the login packet', async () => {
        const p = await account('flags'); await send(p, CLAIM, u32(13)); assert.equal(p.Data.nonoChipClaims, 1 << 12);
        const flags = PlayerConverter.PlayerInfoToLoginProto(p.Data, Buffer.alloc(16)).nonoChipList; assert.equal(flags.length, 80); assert.deepEqual(flags.flatMap((on, i) => on ? [i] : []), [12]);
    });
    print('PASS ' + passed.length + '\n' + passed.map(name => '  ok ' + name).join('\n')); process.exit(0);
})().catch(error => { print('已通过: ' + passed.join(' | ')); print(error.stack); process.exit(1); });
