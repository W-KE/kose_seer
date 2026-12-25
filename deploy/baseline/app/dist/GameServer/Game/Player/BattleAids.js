'use strict';
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { UseItem, ItemUseError } = require('../Item/UseItem');

/** 次数类战斗辅助。物品配置里的次数字段 -> 玩家数据字段。 */
const EFFECTS = {
    speedup: { DualEffectTimes: 'twoTimes', TrinalEffectTimes: 'threeTimes' },
    autoFight: { AutoBtlTimes: 'autoFightTimes' },
    energy: { EnergyAbsorbTimes: 'energyTimes' },
    study: { DualEvTimes: 'learnTimes' },
};
const COLUMNS = {
    twoTimes: 'two_times', threeTimes: 'three_times', autoFight: 'auto_fight',
    autoFightTimes: 'auto_fight_times', energyTimes: 'energy_times', learnTimes: 'learn_times',
};
// 客户端只认 3 为“开启”；其他非零值表示拥有但关闭。
const AUTO_FIGHT_ON = 3, AUTO_FIGHT_OFF = 1;

async function save(driver, player, values) {
    const fields = Object.keys(values);
    const result = await driver.execute(
        `UPDATE players SET ${fields.map(field => `${COLUMNS[field]} = ?`).join(', ')} WHERE user_id = ?`,
        [...fields.map(field => values[field]), player.Uid]);
    if (result.affectedRows !== 1) throw new Error('Battle aid was not saved');
}

async function UseBattleAid(player, itemId, kind) {
    const item = GameConfig.GetItemById(itemId);
    const [attribute, field] = Object.entries(EFFECTS[kind]).find(([name]) => Number(item?.[name]) > 0) || [];
    if (!field) throw new ItemUseError(5001, `Item ${itemId} is not a ${kind} aid`);
    const release = await player.Data.AcquireConsumableMutation();
    try {
        const total = (player.Data[field] || 0) + Number(item[attribute]);
        if (total > 0x7fffffff) throw new ItemUseError(5001, 'Battle aid is full');
        const values = { [field]: total };
        // 客户端用完道具只显示灰色图标，点图标才开启；续次数时保持原来的开关状态。
        if (field === 'autoFightTimes' && player.Data.autoFight !== AUTO_FIGHT_ON) values.autoFight = AUTO_FIGHT_OFF;
        await UseItem(player, itemId, commit => commit(
            driver => save(driver, player, values), () => player.Data.PublishBattleAids(values)));
    } finally { release(); }
}

async function ToggleAutoFight(player, enabled) {
    const release = await player.Data.AcquireConsumableMutation();
    try {
        if (!player.Data.autoFightTimes) throw new ItemUseError(5001, 'No automatic battles left');
        const values = { autoFight: enabled ? AUTO_FIGHT_ON : AUTO_FIGHT_OFF };
        await DatabaseManager.Instance.WithConnection(driver => save(driver, player, values));
        player.Data.PublishBattleAids(values);
    } finally { release(); }
}

/** 扣一次使用次数；没有次数（或自动战斗未开启）时返回 false。 */
async function SpendBattleAid(player, field) {
    if (!player.Data[field]) return false;
    const release = await player.Data.AcquireConsumableMutation();
    try {
        const left = player.Data[field] || 0;
        if (left < 1 || (field === 'autoFightTimes' && player.Data.autoFight !== AUTO_FIGHT_ON)) return false;
        const values = { [field]: left - 1 };
        if (field === 'autoFightTimes' && left === 1) values.autoFight = 0;
        await DatabaseManager.Instance.WithConnection(driver => save(driver, player, values));
        player.Data.PublishBattleAids(values);
        return true;
    } finally { release(); }
}

/** 本场胜利适用的次数类经验倍率，三倍优先于双倍。 */
function ExperienceAid(data) {
    for (const [field, multiplier] of [['threeTimes', 3], ['twoTimes', 2]])
        if (data[field] > 0) return { field, column: COLUMNS[field], multiplier, expected: data[field], remaining: data[field] - 1 };
    return null;
}

module.exports = { UseBattleAid, ToggleAutoFight, SpendBattleAid, ExperienceAid };
