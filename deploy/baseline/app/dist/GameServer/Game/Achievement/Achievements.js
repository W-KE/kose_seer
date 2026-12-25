'use strict';
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { ConfigLoader } = require('../../../shared/config/ConfigLoader');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { Logger } = require('../../../shared/utils/Logger');
const { BossAbilityConfig } = require('../Battle/BossAbility/BossAbilityConfig');
const { BossSpecialRules } = require('../Battle/BossSpecialRules');
const { CommitBalanceReward } = require('../Reward/CommitBalanceReward');

const GAIA = 261, ELSERA = 421, COINS = 1, LEVEL_BRANCH = 9, GIFT_KEY = 'achieve_group:';
/** 盖亚三种规则在面板上的顺序：周五两回合内、周六十回合后、周日致命一击；本服按出现地图区分。 */
const GAIA_MAPS = [15, 105, 54];

class AchievementError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}

const table = () => ConfigLoader.Instance.LoadJson('data/json/achievements.json');
const mysql = () => DatabaseManager.Instance.DatabaseType === 'mysql';
const key = (branch, rule) => `${branch}.${rule}`;
const now = () => Math.floor(Date.now() / 1000);

/** 当前存档能直接算出来的数值。 */
async function readStats(player) {
    const db = DatabaseManager.Instance, uid = player.Uid, data = player.Data;
    const [owned, counts] = await Promise.all([
        db.Query('SELECT pet_id FROM player_pet_collection WHERE owner_id = ?', [uid]),
        db.Query('SELECT counter, value FROM player_achievement_counts WHERE owner_id = ?', [uid]),
    ]);
    const pets = player.PetManager.PetData.PetList, collected = new Set([...owned.map(row => row.pet_id), ...pets.map(pet => pet.petId)]);
    const single = new Set(), dual = new Set();
    for (const id of collected) {
        const type = Number(GameConfig.GetPetById(id)?.Type) || 0;
        if (type > 0) (type <= 20 ? single : dual).add(type); // 1–20 是单属性，更大的编号是双属性组合
    }
    return {
        collected, counts: new Map(counts.map(row => [row.counter, Number(row.value)])),
        values: {
            collection: collected.size, singleTypes: single.size, dualTypes: dual.size,
            level: pets.reduce((max, pet) => Math.max(max, pet.level), 0), maxLevelPets: pets.filter(pet => pet.level >= 100).length,
            monKingWin: data.monKingWin || 0, maxArenaWins: data.maxArenaWins || 0, messWin: data.messWin || 0,
            maxStage: data.maxStage || 0, maxFreshStage: data.maxFreshStage || 0,
        },
    };
}

/** 首胜标记早于成就系统，老存档靠它补上“击败一次”。 */
function timesBeaten(player, stats, bossKey) {
    const recorded = stats.counts.get('win:' + bossKey) || 0;
    if (recorded) return recorded;
    const [map, param] = bossKey.split('/').map(Number), spt = BossAbilityConfig.Instance.GetBossConfigByMapAndParam(map, param)?.spt?.sptId;
    return spt > 0 && player.ChallengeProgressManager.HasDefeatedSPTBoss(spt) ? 1 : 0;
}

function reached(player, stats, branch, rule) {
    if (branch.counter) return stats.values[branch.counter] >= rule.threshold;
    if (rule.oneHit) return rule.boss.some(boss => stats.counts.get('ohko:' + boss) > 0);
    if (rule.boss) return rule.boss.reduce((sum, boss) => sum + timesBeaten(player, stats, boss), 0) >= (rule.times || 1);
    if (rule.mask) return ((stats.counts.get(rule.mask) || 0) & rule.threshold) === rule.threshold;
    if (rule.puni) return player.ChallengeProgressManager.GetPuniLevel() >= rule.puni;
    if (rule.pets) return rule.pets.every(id => stats.collected.has(id));
    return false; // 多人、限时活动等本服没有的玩法
}

/** 算出全部成就状态并保存新达成的条目；fresh 是这次新达成的。 */
async function Load(player) {
    const db = DatabaseManager.Instance, uid = player.Uid, { branches } = table(), stats = await readStats(player);
    const saved = await db.Query('SELECT branch_id, rule_id, achieved_at FROM player_achievements WHERE owner_id = ?', [uid]);
    const done = new Map(saved.map(row => [key(row.branch_id, row.rule_id), Number(row.achieved_at)])), fresh = [], time = now();
    for (const branch of branches) for (const rule of branch.rules) {
        if (done.has(key(branch.id, rule.id)) || !reached(player, stats, branch, rule)) continue;
        const write = await db.Execute(`INSERT ${mysql() ? 'IGNORE' : 'OR IGNORE'} INTO player_achievements (owner_id, branch_id, rule_id, achieved_at) VALUES (?, ?, ?, ?)`, [uid, branch.id, rule.id, time]);
        done.set(key(branch.id, rule.id), time);
        if (write.affectedRows === 1) fresh.push({ branch, rule }); // 同时有两次检查时只有一次算新达成
    }
    const all = branches.flatMap(branch => branch.rules.filter(rule => done.has(key(branch.id, rule.id))).map(rule => ({ branch, rule, time: done.get(key(branch.id, rule.id)) })));
    return { stats, done, fresh, all, points: all.reduce((sum, entry) => sum + entry.rule.points, 0) };
}

const titlesOf = state => [...new Set(state.all.map(entry => entry.rule.title).filter(Boolean))];

/** 面板里一个分支的状态，字段含义见 AchieveInfo。 */
function BranchInfo(state, id) {
    const branch = table().branches.find(entry => entry.id === id);
    if (!branch) return { id, points: 0, value: 0, mask: 0, status: 0 };
    const finished = branch.rules.filter(rule => state.done.has(key(id, rule.id))), points = finished.reduce((sum, rule) => sum + rule.points, 0);
    if (id === LEVEL_BRANCH) return { id, points, value: state.stats.values.level, mask: 0, status: finished.length }; // 客户端自己按 status×10 显示等级
    if (branch.tiered) {
        const best = finished.reduce((max, rule) => Math.max(max, rule.threshold), 0), current = branch.counter ? state.stats.values[branch.counter] : 0;
        return { id, points, value: Math.max(best, current), mask: 0, status: finished.length + 1 };
    }
    const mask = finished.reduce((bits, rule) => rule.id <= 32 ? (bits | 1 << rule.id - 1) >>> 0 : bits, 0), rules = branch.rules.find(rule => rule.mask);
    return { id, points, value: rules ? state.stats.counts.get(rules.mask) || 0 : mask, mask, status: 0 };
}

/** 首页：最近两条，以及各类的完成数/总数。面板七个文字框的位置依次是：总览、其他(5)、赛尔(0)、精灵(1)、挑战(2)、闯关(3)、对抗(4)。 */
function Overview(state) {
    const visible = rule => rule.points > 0 && !rule.hidden;
    const recent = state.all.filter(entry => entry.branch.id !== LEVEL_BRANCH && visible(entry.rule)).sort((a, b) => b.time - a.time), shown = [];
    for (const entry of recent) {
        if (shown.length === 2) break;
        if (shown.some(other => other.branch.id === entry.branch.id)) continue; // 面板用分支编号区分两格
        const best = entry.branch.tiered ? state.all.filter(other => other.branch === entry.branch).at(-1) : entry;
        shown.push(best);
    }
    const totals = Array.from({ length: 6 }, (_, type) => {
        const rules = table().branches.filter(branch => branch.type === type).flatMap(branch => branch.rules.filter(visible).map(rule => key(branch.id, rule.id)));
        return [rules.filter(id => state.done.has(id)).length, rules.length];
    });
    return { recent: [0, 1].map(i => shown[i] ? [shown[i].branch.id, shown[i].rule.id] : [0, 0]), totals: [totals.reduce((sum, [a, b]) => [sum[0] + a, sum[1] + b], [0, 0]), totals[5], ...totals.slice(0, 5)] };
}

/** 战斗胜利后、发奖前记录首领次数；每场战斗只调用一次。 */
async function RecordVictory(player, battle) {
    if (battle.isPvp || battle.universeBoss || battle.bossMapId === undefined || battle.bossParam2 === undefined) return;
    const boss = BossAbilityConfig.Instance.GetBossConfigByMapAndParam(battle.bossMapId, battle.bossParam2);
    if (!boss) return;
    const bossKey = `${boss.mapId}/${boss.param2}`, add = [], bits = [];
    const listed = table().branches.some(branch => branch.rules.some(rule => rule.boss?.includes(bossKey)));
    if (!listed) return;
    // 第一次记录时，把成就系统上线前的那次首胜也算进去
    const beatenBefore = boss.spt?.sptId > 0 && player.ChallengeProgressManager.HasDefeatedSPTBoss(boss.spt.sptId);
    add.push(['win:' + bossKey, beatenBefore ? 2 : 1]);
    if (battle.enemyOneHit) add.push(['ohko:' + bossKey, 1]);
    if (boss.petId === GAIA && GAIA_MAPS.includes(boss.mapId) &&
        BossSpecialRules.ValidateWeekdayScheduleCondition(GAIA, boss.mapId, battle.roundCount || 0, battle.lastHitWasCritical || false).valid) bits.push(['gaia', 1 << GAIA_MAPS.indexOf(boss.mapId)]);
    if (boss.petId === ELSERA) bits.push(['elsera', 1 << (new Date().getDay() + 6) % 7]);
    const db = DatabaseManager.Instance, clash = mysql() ? 'ON DUPLICATE KEY UPDATE' : 'ON CONFLICT (owner_id, counter) DO UPDATE SET';
    const insert = 'INSERT INTO player_achievement_counts (owner_id, counter, value) VALUES (?, ?, ?) ';
    for (const [counter, first] of add) await db.Execute(insert + `${clash} value = value + 1`, [player.Uid, counter, first]);
    for (const [counter, bit] of bits) await db.Execute(insert + `${clash} value = value | ${bit}`, [player.Uid, counter, bit]);
}

/** 称号必须已经获得才能佩戴；0 表示不佩戴。 */
async function WearTitle(player, title) {
    if (title !== 0 && !titlesOf(await Load(player)).includes(title)) throw new AchievementError(5001, 'Title not earned');
    const saved = await DatabaseManager.Instance.Execute('UPDATE players SET cur_title = ? WHERE user_id = ?', [title, player.Uid]);
    if (saved.affectedRows !== 1) throw new Error('Title was not saved');
    player.Data.curTitle = title;
}

/** 奖励组：[编号, 是否已领, 五个条目的完成位]。 */
async function Groups(player, state) {
    const rows = await DatabaseManager.Instance.Query('SELECT reward_key FROM receiver_claims WHERE owner_id = ? AND reward_key LIKE ?', [player.Uid, GIFT_KEY + '%']);
    const claimed = new Set(rows.map(row => row.reward_key));
    return table().groups.map(group => ({ ...group, claimed: claimed.has(GIFT_KEY + group.id), mask: group.rules.reduce((bits, [branch, rule], i) => state.done.has(key(branch, rule)) ? bits | 1 << i : bits, 0) }));
}

/** 领取奖励组：登记、赛尔豆和道具在同一个事务里。 */
async function ClaimGroup(player, id) {
    const group = (await Groups(player, await Load(player))).find(entry => entry.id === id);
    if (!group || group.claimed || group.mask !== (1 << group.rules.length) - 1) throw new AchievementError(5001, 'Group reward unavailable');
    const coins = group.gifts.filter(([item]) => item === COINS).reduce((sum, [, count]) => sum + count, 0), gifts = group.gifts.filter(([item]) => item !== COINS);
    await CommitBalanceReward(player, { coins }, async (driver, time) => {
        const claim = await driver.execute(`INSERT ${mysql() ? 'IGNORE' : 'OR IGNORE'} INTO receiver_claims (owner_id, reward_key, period_start, claimed_at, amount) VALUES (?, ?, 0, ?, 1)`, [player.Uid, GIFT_KEY + id, time]);
        if (claim.affectedRows !== 1) throw new AchievementError(5001, 'Group reward already claimed');
        const inventory = player.ItemManager.ItemData, items = inventory.ItemList.map(item => ({ ...item }));
        for (const [itemId, count] of gifts) {
            const stock = items.find(item => item.itemId === itemId);
            if (stock) stock.count += count; else items.push({ itemId, count, expireTime: 0x057E40 });
        }
        const saved = await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?', [JSON.stringify(items), player.Uid]);
        if (saved.affectedRows !== 1) throw new Error('Group reward was not saved');
        return () => { inventory.ItemList = items; };
    });
}

/** 战斗或捕捉之后检查一遍；notify 收到新获得的称号编号。出错只记日志，不影响战斗。 */
async function CheckAfterBattle(player, notify) {
    try {
        const state = await Load(player);
        if (state.fresh.length) await notify([...new Set(state.fresh.map(entry => entry.rule.title).filter(Boolean))], state);
    } catch (error) { Logger.Error('[Achievement] Check failed', error); }
}

module.exports = { AchievementError, Load, BranchInfo, Overview, RecordVictory, WearTitle, Groups, ClaimGroup, CheckAfterBattle, TitlesOf: titlesOf, BranchIds: () => table().branches.map(branch => branch.id) };
