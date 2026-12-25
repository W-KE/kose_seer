'use strict';
// 成就与称号回归：进度计算、老存档补记、面板各包、佩戴、奖励组、战斗记录。
// 走真实的命令注册表、真实迁移和临时 SQLite。用法: node scripts/test-achievements.cjs <app 目录>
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
const { Handlers } = load('shared/decorators/Opcode'), Achievements = load('GameServer/Game/Achievement/Achievements');
const { NotifyAfterBattle } = load('GameServer/Server/Packet/Recv/User/AchievementHandlers');
const db = DatabaseManager.Instance, players = [], passed = [];
const database = path.join(os.tmpdir(), 'seer-achievements-' + crypto.randomBytes(10).toString('hex') + '.sqlite');
const TITLES = 3403, WEAR = 3404, ACTIVE = 80003, LIST = 80004, CURRENT = 80005, INFO = 80006, GOT = 70005, GROUPS = 9528, GIFT = 9529;

const u32 = (...values) => { const body = Buffer.alloc(values.length * 4); values.forEach((v, i) => body.writeUInt32BE(v, i * 4)); return body; };
const words = body => body.length % 4 ? [] : Array.from({ length: body.length / 4 }, (_, i) => body.readUInt32BE(i * 4));
async function instance(uid) {
    const session = { Socket: { destroyed: false, write: () => true } }, p = new PlayerInstance(session, uid, {});
    session.Player = p; p.packets = [];
    p.SendPacket = async packet => p.packets.push({ command: packet.getCmdId(), result: packet.getResult(), words: words(packet.serialize(p.ClientProtocol)) });
    await p.Initialize(); players.push(p); return p;
}
async function account(name) {
    const uid = await new AccountRepository().CreateAccount(name + '-' + crypto.randomBytes(5).toString('hex') + '@fixture.invalid', 'private-fixture-hash');
    await new PlayerRepository().CreatePlayer(uid, name, 0x3399cc); await new AccountRepository().UpdateRoleCreated(uid, true);
    return instance(uid);
}
async function send(p, command, ...values) {
    const start = p.packets.length; await new (Handlers.Get(command))().Handle(p.Session, { UserID: p.Uid }, u32(...values));
    const reply = p.packets.slice(start).filter(packet => packet.command === command); assert.equal(reply.length, 1, 'One reply per request: ' + command); return reply[0];
}
const info = async (p, id) => { await new Promise(r => setTimeout(r, 230)); const { words: w, result } = await send(p, INFO, id); assert.equal(result, 0); assert.equal(w.length, 5); return { id: w[0], points: w[1], value: w[2], mask: w[3], status: w[4] }; };
const titles = async p => { const [n, ...rest] = (await send(p, TITLES)).words; assert.equal(rest.length, n); return rest; };
const own = (p, ids) => Promise.all(ids.map(id => db.Execute('INSERT OR IGNORE INTO player_pet_collection (owner_id, pet_id) VALUES (?, ?)', [p.Uid, id])));
const boss = (map, param, extra = {}) => ({ bossMapId: map, bossParam2: param, roundCount: 5, enemy: { id: 1 }, player: {}, ...extra });
const table = () => ConfigLoader.Instance.LoadJson('data/json/achievements.json'), items = async p => JSON.parse((await db.Query('SELECT item_list FROM player_items WHERE owner_id = ?', [p.Uid]))[0].item_list);
async function test(name, run) { await run(); passed.push(name); }

(async () => {
    ConfigLoader.Instance._configDir = path.join(app, 'config'); Config.Config.database = { type: 'sqlite', path: database };
    await db.Initialize(); await new MigrationRunner().RunAll();
    ConfigRegistry.Instance.RegisterBatch(GetGameConfigRegistrations()); await ConfigRegistry.Instance.Initialize();

    await test('fresh account opens every panel page', async () => {
        const p = await account('fresh'); assert.deepEqual(await titles(p), []);
        const [count, ...ids] = (await send(p, LIST)).words; assert.equal(count, ids.length); assert.equal(new Set(ids).size, count); assert.ok(count > 120);
        assert.equal((await send(p, ACTIVE, 10)).result, 0);
        const view = (await send(p, CURRENT)).words; assert.equal(view.length, 18); assert.deepEqual(view.slice(0, 4), [0, 0, 0, 0]);
        const size = type => table().branches.filter(b => b.type === type).flatMap(b => b.rules).filter(r => r.points > 0 && !r.hidden).length, totals = view.slice(4).filter((_, i) => i % 2);
        assert.deepEqual(totals.slice(1), [5, 0, 1, 2, 3, 4].map(size)); assert.equal(totals[0], totals.slice(1).reduce((s, v) => s + v)); // 总览在最前
        const answers = await Promise.all(ids.map(id => send0(p, id))); assert.deepEqual(answers.map(a => a[0]), ids);
        // 有进度条的分支从 1 开始（客户端按 status-1 取档位），且第一档必须存在
        for (const branch of table().branches) if (branch.tiered && branch.id !== 9) assert.ok(branch.rules.some(rule => rule.id === 1), 'tier 1 of ' + branch.id);
        assert.equal((await info(p, 1)).status, 1); assert.equal((await info(p, 2)).status, 0); assert.equal((await info(p, 999)).status, 0);
    });
    await test('collection tiers, title and points', async () => {
        const p = await account('collector'); await own(p, Array.from({ length: 52 }, (_, i) => i + 1));
        const branch = await info(p, 1); assert.equal(branch.status, 7); assert.equal(branch.value, 52); // 六档完成，正在第七档
        assert.ok((await titles(p)).includes(1)); assert.ok(!(await titles(p)).includes(2));
        const total = await info(p, 0); assert.ok(total.points >= branch.points && branch.points > 0);
        const view = (await send(p, CURRENT)).words; assert.notEqual(view[0], view[2]);
        await db.Execute('DELETE FROM player_pet_collection WHERE owner_id = ?', [p.Uid]); assert.ok((await titles(p)).includes(1)); // 达成后不会失去
        assert.equal((await info(p, 1)).status, 7);
    });
    await test('level branch follows the highest pet', async () => {
        const p = await account('trainer'); assert.equal((await info(p, 9)).status, 0);
        await p.PetManager.GivePet(1, 57, 1700000001); assert.equal((await info(p, 9)).status, 5);
        await p.PetManager.GivePet(4, 100, 1700000002); assert.equal((await info(p, 9)).status, 10); assert.ok((await titles(p)).includes(13));
    });
    await test('old first-kill flags count and repeat kill needs a second win', async () => {
        const p = await account('veteran'), spt = p.ChallengeProgressManager; spt.MarkSPTBossDefeated(6); spt.MarkSPTBossDefeated(26);
        const mask = (await info(p, 2)).mask; assert.ok(mask & 1 << 5); assert.ok(mask & 1 << 16); assert.ok(!(mask & 1 << 17));
        assert.ok((await titles(p)).includes(3)); await Achievements.RecordVictory(p, boss(435, 0)); assert.ok((await info(p, 2)).mask & 1 << 17); assert.ok((await titles(p)).includes(27));
        const q = await account('newcomer'); await Achievements.RecordVictory(q, boss(435, 0)); assert.equal((await info(q, 2)).mask, 1 << 16); // 第一次只算一次
    });
    await test('one hit, trainer gate, wild and private fights', async () => {
        const p = await account('fighter'); await Achievements.RecordVictory(p, boss(12, 0)); assert.equal((await info(p, 14)).mask, 0);
        await Achievements.RecordVictory(p, boss(12, 0, { enemyOneHit: true })); assert.equal((await info(p, 14)).mask, 1);
        await Achievements.RecordVictory(p, boss(102, 201)); assert.equal((await info(p, 63)).mask, 1); await Achievements.RecordVictory(p, boss(102, 301)); assert.equal((await info(p, 63)).mask, 3);
        const before = await db.Query('SELECT * FROM player_achievement_counts WHERE owner_id = ?', [p.Uid]);
        await Achievements.RecordVictory(p, { enemy: {}, player: {} }); await Achievements.RecordVictory(p, boss(12, 0, { isPvp: true })); await Achievements.RecordVictory(p, boss(12, 0, { universeBoss: {} }));
        assert.deepEqual(await db.Query('SELECT * FROM player_achievement_counts WHERE owner_id = ?', [p.Uid]), before);
    });
    await test('Gaia and Elsera weekday rules', async () => {
        const p = await account('weekday'), RealDate = Date;
        const on = async (day, run) => { global.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(2026, 11, 20 + day, 12); } static now() { return RealDate.now(); } }; try { await run(); } finally { global.Date = RealDate; } };
        await on(5, () => Achievements.RecordVictory(p, boss(15, 0, { roundCount: 9 }))); assert.equal((await info(p, 10)).value, 0); assert.equal((await info(p, 10)).mask, 1); // 打赢但没按规则
        await on(5, () => Achievements.RecordVictory(p, boss(15, 0, { roundCount: 2 }))); assert.equal((await info(p, 10)).value, 1);
        await on(6, () => Achievements.RecordVictory(p, boss(105, 1, { roundCount: 11 }))); await on(0, () => Achievements.RecordVictory(p, boss(54, 0, { lastHitWasCritical: true })));
        assert.deepEqual([(await info(p, 10)).value, (await info(p, 10)).mask], [7, 3]); assert.ok((await titles(p)).includes(14));
        for (let day = 0; day < 7; day++) { assert.ok(!(await titles(p)).includes(17)); await on(day, () => Achievements.RecordVictory(p, boss(61, 0))); }
        assert.equal((await info(p, 20)).value, 127); assert.ok((await titles(p)).includes(17));
    });
    await test('towers and Puni', async () => {
        const p = await account('climber'); p.Data.maxStage = 61; p.Data.maxFreshStage = 30; assert.equal((await info(p, 7)).status, 6); assert.equal((await info(p, 6)).status, 3);
        p.ChallengeProgressManager.SetPuniLevel(7); assert.ok(!(await titles(p)).includes(25)); p.ChallengeProgressManager.SetPuniLevel(8);
        assert.deepEqual((await titles(p)).sort((a, b) => a - b), [9, 10, 25]);
    });
    await test('wear, refuse and remove titles', async () => {
        const p = await account('wearer'); assert.equal((await send(p, WEAR, 1)).result, 5001); assert.equal((await send(p, WEAR, 38)).result, 5001);
        await own(p, Array.from({ length: 50 }, (_, i) => i + 1)); assert.deepEqual((await send(p, WEAR, 1)).words, [p.Uid, 1]);
        const saved = async () => (await db.Query('SELECT cur_title FROM players WHERE user_id = ?', [p.Uid]))[0].cur_title; assert.equal(await saved(), 1); assert.equal(p.Data.curTitle, 1);
        assert.deepEqual((await send(p, WEAR, 0)).words, [p.Uid, 0]); assert.equal(await saved(), 0);
        assert.equal((await send(p, WEAR)).result, 5001);
    });
    await test('reward group pays exactly once', async () => {
        const p = await account('rewards'); assert.equal((await send(p, GIFT, 4)).result, 5001); assert.equal((await send(p, GIFT, 99)).result, 5001);
        await own(p, Array.from({ length: 100 }, (_, i) => i + 1)); const [n, ...rows] = (await send(p, GROUPS, 1, 10)).words; assert.equal(n, 10); assert.equal(rows.length, 30); assert.deepEqual(rows.slice(9, 12), [4, 0, 31]);
        const coins = p.Data.coins, count = async id => (await items(p)).find(item => item.itemId === id)?.count || 0, had = [await count(300107), await count(400063)];
        const start = p.packets.length, handler = Handlers.Get(GIFT); await Promise.all([1, 2].map(() => new handler().Handle(p.Session, {}, u32(4))));
        assert.deepEqual(p.packets.slice(start).filter(x => x.command === GIFT).map(x => x.result).sort(), [0, 5001]);
        assert.equal(p.Data.coins, coins + 100000); assert.deepEqual([await count(300107), await count(400063)], [had[0] + 1, had[1] + 1]);
        assert.deepEqual((await send(p, GROUPS, 1, 10)).words.slice(10, 13), [4, 1, 31]); const again = await instance(p.Uid); assert.equal(again.Data.coins, coins + 100000); assert.equal((await send(again, GIFT, 4)).result, 5001);
    });
    await test('new titles are announced once', async () => {
        const p = await account('notice'); await own(p, Array.from({ length: 50 }, (_, i) => i + 1)); const start = p.packets.length;
        await Promise.all([NotifyAfterBattle(p), NotifyAfterBattle(p)]); await NotifyAfterBattle(p);
        const got = p.packets.slice(start).filter(x => x.command === GOT).map(x => x.words[0]); assert.equal(got.filter(id => id === 1).length, 1); assert.equal(new Set(got).size, got.length);
        assert.ok(p.packets.slice(start).some(x => x.command === INFO && x.words[0] === 0 && x.words[1] > 0));
    });
    await test('titles exist in the client table and are unique per rule', async () => {
        for (const branch of table().branches) for (const rule of branch.rules) if (rule.title) assert.ok(rule.titleName, `${branch.id}.${rule.id}`);
        for (const group of table().groups) for (const [b, r] of group.rules) assert.ok(table().branches.find(x => x.id === b)?.rules.some(x => x.id === r), `${group.id}: ${b}.${r}`);
    });
    console.log(`通过 ${passed.length} 项：\n- ` + passed.join('\n- '));
})().catch(error => { console.error('失败，已通过：', passed, '\n', error); process.exitCode = 1; }).finally(async () => {
    for (const p of players) { p.Data.cleanup(); DatabaseHelper.Instance.RemoveCache(p.Uid); }
    await db.Shutdown();
    for (const suffix of ['', '-wal', '-shm']) { try { fs.rmSync(database + suffix, { force: true }); } catch {} }
    process.exit(process.exitCode || 0);
});
async function send0(p, id) { const packets = []; const session = { ...p.Session, Player: new Proxy(p, { get: (t, k) => k === 'SendPacket' ? async packet => packets.push(words(packet.serialize(p.ClientProtocol))) : Reflect.get(t, k) }) }; await new (Handlers.Get(INFO))().Handle(session, {}, u32(id)); assert.equal(packets.length, 1); return packets[0]; }
