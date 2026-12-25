'use strict';
// 教官考核回归：报名条件、五件废物和卫兵一件不能少、卫兵战斗、只发一次教官指挥棒、勋章、打完蘑菇怪能直接报名、客户端补丁。
// 走真实的命令注册表、真实迁移和临时 SQLite。用法: node scripts/test-instructor-exam.cjs <app 目录>
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { parseSwf } = require('./lib/swf-compile.cjs'), overlay = path.join(__dirname, '../deploy/baseline/client/overlay');
const app = path.resolve(process.argv[2]); process.chdir(app);
const load = file => require(path.join(app, 'dist', file));
load('DataBase/loaders/DataLoader');
const { Logger } = load('shared/utils'); for (const key of ['Info', 'Debug', 'Warn', 'Error']) Logger[key] = () => {};
const { Config } = load('shared/config/ServerConfig'), { ConfigLoader } = load('shared/config/ConfigLoader'), { ConfigRegistry } = load('shared/config/ConfigRegistry');
const { GetGameConfigRegistrations } = load('shared/config/ConfigDefinitions');
const { DatabaseManager } = load('DataBase/DatabaseManager'), { MigrationRunner } = load('DataBase/migrations/MigrationRunner');
const { AccountRepository } = load('DataBase/repositories/Player/AccountRepository'), { PlayerRepository } = load('DataBase/repositories/Player/PlayerRepository');
const { PlayerInstance } = load('GameServer/Game/Player/PlayerInstance'), { BattleInitService } = load('GameServer/Game/Battle/services/BattleInitService');
const { DatabaseHelper } = load('DataBase/DatabaseHelper');
const { BattleRewardService } = load('GameServer/Game/Battle/services/BattleRewardService');
load('GameServer/Server/Packet/Recv');
const { Handlers } = load('shared/decorators/Opcode');
const db = DatabaseManager.Instance, players = [], passed = [];
const database = path.join(os.tmpdir(), 'seer-exam-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const ACCEPT_TASK = 2201, COMPLETE_TASK = 2202, GET_TASK_BUF = 2203, ADD_TASK_BUF = 2204, GET_SIM_USERINFO = 2051, TEACHER_REWARD = 3008;
const EXAM = 201, MUSHROOM = 301, BATON = 100062, ABU = 31, MUSHROOM_MAP = 12, GUARD_MAP = 3;

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
async function account(name, { mushroom = true } = {}) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true);
    const p = await login(uid);
    if (mushroom) await load('GameServer/Game/Task/SaveTaskState').SaveFinishedTask(p.TaskManager.TaskData, MUSHROOM);
    return p;
}
async function login(uid) {
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), body: packet.serialize(p.ClientProtocol) });
    await p.Initialize(); players.push(p); return p;
}
async function send(p, command, body) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, body);
    return p.packets.slice(start).find(packet => packet.command === command);
}
const accept = p => send(p, ACCEPT_TASK, u32(EXAM)), handIn = p => send(p, COMPLETE_TASK, u32(EXAM, 1)), status = p => p.TaskManager.GetTaskStatusArray()[EXAM - 1];
/** 客户端每完成一步，都把 20 个字节的进度整份写回。 */
const progress = (p, ...steps) => { const bytes = Buffer.alloc(20); for (const step of steps) bytes[step] = 1; return send(p, ADD_TASK_BUF, Buffer.concat([u32(EXAM), bytes])); };
const batons = p => p.ItemManager.ItemData.ItemList.filter(item => item.itemId === BATON).reduce((sum, item) => sum + item.count, 0);
const badge = async (p, uid) => (await send(p, GET_SIM_USERINFO, u32(uid))).body.readUInt32BE(44); // 编号4 昵称16，再跳过颜色、涂鸦、超能、状态、地图类型、地图各4
async function test(name, run) { await run(); passed.push(name); }

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();

    await test('sign-up needs the mushroom quest', async () => {
        const p = await account('noshroom', { mushroom: false });
        assert.notEqual((await accept(p)).result, 0); assert.equal(status(p), 0);
        const q = await account('shroom'); assert.equal((await accept(q)).result, 0); assert.equal(status(q), 1);
    });
    await test('every one of the six steps is required', async () => {
        const p = await account('steps'); await accept(p);
        assert.notEqual((await handIn(p)).result, 0);
        for (let missing = 0; missing < 6; missing++) {
            await progress(p, ...[0, 1, 2, 3, 4, 5].filter(step => step !== missing));
            assert.notEqual((await handIn(p)).result, 0, '少了第 ' + missing + ' 步也能交'); assert.equal(status(p), 1); assert.equal(batons(p), 0);
        }
    });
    await test('progress is read back exactly as the client wrote it', async () => {
        const p = await account('buffer'); await accept(p); await progress(p, 0, 1, 2, 3, 4, 5);
        const { body } = await send(p, GET_TASK_BUF, u32(EXAM));
        assert.deepEqual([...body.subarray(-20)], [1, 1, 1, 1, 1, 1, ...Array(14).fill(0)]);
    });
    await test('handing in pays one baton, once, and survives a new login', async () => {
        const p = await account('reward'); await accept(p); await progress(p, 0, 1, 2, 3, 4, 5);
        const { result, body } = await handIn(p); assert.equal(result, 0);
        assert.deepEqual([0, 12, 16, 20].map(at => body.readUInt32BE(at)), [EXAM, 1, BATON, 1]); // 任务、奖励件数、物品、数量
        assert.equal(status(p), 3); assert.equal(batons(p), 1);
        assert.notEqual((await handIn(p)).result, 0); await accept(p); assert.equal(status(p), 3); assert.equal(batons(p), 1);
        const again = await login(p.Uid); assert.equal(status(again), 3); assert.equal(batons(again), 1);
    });
    await test('the medal shows only for those who passed', async () => {
        const p = await account('medal'), q = await account('viewer');
        assert.equal(await badge(p, p.Uid), 0); await accept(p); assert.equal(await badge(p, p.Uid), 0);
        await progress(p, 0, 1, 2, 3, 4, 5); await handIn(p);
        assert.equal(await badge(p, p.Uid), 1); assert.equal(await badge(q, p.Uid), 1); assert.equal(await badge(p, q.Uid), 0);
    });
    await test('asking for a reward without students answers instead of staying silent', async () => {
        const p = await account('award'); assert.deepEqual((await send(p, TEACHER_REWARD, Buffer.alloc(0))).body, u32(0, 0));
    });
    await test('the guard fights with a level 15 阿布 that cannot be caught and is no SPT boss', async () => {
        const p = await account('guard'); assert.ok(await p.PetManager.GivePet(7, 20, Math.floor(Date.now() / 1000) - 100, 'test'));
        const battle = await new BattleInitService(p).CreateBossBattle(GUARD_MAP, 0), { enemy } = battle;
        assert.equal(enemy.petId, ABU); assert.equal(enemy.level, 15); assert.equal(enemy.maxHp, 120); assert.deepEqual(enemy.skills, [10005, 20001, 10013, 10068]); // 泡沫 缩头 水枪 突破
        const boss = ConfigLoader.Instance.LoadJson('data/json/boss_abilities.json').bossConfigs.filter(b => b.mapId === GUARD_MAP);
        assert.equal(boss.length, 1); assert.equal(boss[0].catchable, false); assert.equal(boss[0].spt, undefined);
        assert.equal(new BattleRewardService(p).CalculateExpReward(15, ABU, GUARD_MAP, 0), 411); // 怀旧服录像为 410
        // 蘑菇怪第一次被打败：告诉战斗结算要补发任务 301 的完成包
        const shroom = await new BattleInitService(p).CreateBossBattle(MUSHROOM_MAP, 0), fresh = await account('first', { mushroom: false });
        assert.ok(await fresh.PetManager.GivePet(7, 20, Math.floor(Date.now() / 1000) - 100, 'test'));
        const battle2 = await new BattleInitService(fresh).CreateBossBattle(MUSHROOM_MAP, 0); assert.ok(shroom && battle2);
        const reward = await new BattleRewardService(fresh).ProcessVictoryReward(fresh.Uid, battle2, MUSHROOM_MAP, 0);
        assert.equal(reward.rewardPet.petId, 46); assert.equal(reward.finishedTaskId, MUSHROOM); assert.equal((await accept(fresh)).result, 0);
    });
    await test('client files are in place and 赫尔卡星荒地 has its waste back', async () => {
        for (const file of ['resource/Games/InstructorExam/Questions.swf', 'resource/task/instructor/seerInstructor.swf', 'module/com/robot/module/task/Instructor.swf', 'resource/book/instructorBook.swf'])
            assert.ok(parseSwf(fs.readFileSync(path.join(overlay, file))).tags.length > 3, file);
        const { tags } = parseSwf(fs.readFileSync(path.join(overlay, 'dll/NieoCore.swf')));
        const maps = tags.filter(tag => tag.code === 87).map(tag => tag.payload.toString('utf8', 6)).find(text => text.includes('name="赫尔卡星荒地"') && text.includes('standWasteMC'));
        for (const id of [11, 17, 21, 25, 32]) {
            const start = maps.indexOf(`<map id="${id}"`), map = maps.slice(start, maps.indexOf('</map>', start)).replace(/<!--[\s\S]*?-->/g, '');
            assert.match(map, /name="wasteMC"[^>]*fun="clearWaste"/, '地图 ' + id);
            const code = tags.find(tag => tag.name === 'com/robot/app/mapProcess/MapProcess_' + id).payload;
            assert.ok(code.includes('chekWaste') && code.includes('setWaste'), '地图 ' + id);
        }
        // 地图表里登记的每样东西，地图文件里都要有；少一样客户端就报「32号地图配置有误」，整张图进不去
        const start = maps.indexOf('<map id="32"'), helka = maps.slice(start, maps.indexOf('</map>', start)).replace(/<!--[\s\S]*?-->/g, '');
        const file = parseSwf(fs.readFileSync(path.join(overlay, 'resource/map/32.swf'))).tags.filter(tag => tag.code === 39).map(tag => tag.payload.toString('latin1')).join();
        const needed = [...helka.matchAll(/<component name="(\w+)" hit="(\w+)"/g)].flatMap(match => [match[1], match[2]]);
        assert.ok(needed.length >= 8 && needed.includes('wasteMC'));
        for (const name of needed) assert.ok(file.includes(name + '\0'), '赫尔卡星荒地的地图文件缺少 ' + name);
    });
    console.log(`通过 ${passed.length} 项：\n- ` + passed.join('\n- '));
})().catch(error => { console.error('失败，已通过：', passed, '\n', error); process.exitCode = 1; }).finally(async () => {
    for (const p of players) { p.Data.cleanup(); DatabaseHelper.Instance.RemoveCache(p.Uid); }
    await db.Shutdown();
    for (const suffix of ['', '-wal', '-shm']) try { fs.rmSync(database + suffix, { force: true }); } catch {}
    process.exit(process.exitCode || 0);
});
