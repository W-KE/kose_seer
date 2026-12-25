'use strict';
const { ConfigLoader } = require('../../../shared/config/ConfigLoader');
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');

/**
 * 装备强化（瞭望露台）。只有灵能束腰、金布甲、无敌之气能强化，1 到 3 级，穿上后给出战的精灵加成。
 * 等级存在背包物品的 level 字段上；没有这个字段的旧物品算 1 级。
 */
const equips = () => ConfigLoader.Instance.LoadJson('data/json/equip-upgrades.json').equips;

class EquipUpgradeError extends Error {}

/** 客户端看到的物品等级：能强化的装备从 1 级起，其余物品都是 0。 */
function LevelOf(item) {
    return equips().some(equip => equip.itemId === item.itemId) ? item.level || 1 : 0;
}

/** 强化一次，扣材料和升级写进同一条记录。sendId 是客户端强化表里的编号。 */
async function Upgrade(player, sendId) {
    const equip = equips().find(entry => entry.upgrades.some(step => step.sendId === sendId));
    if (!equip) throw new EquipUpgradeError('Unknown upgrade ' + sendId);
    const step = equip.upgrades.find(entry => entry.sendId === sendId);
    const inventory = player.ItemManager.ItemData;
    const release = await inventory.AcquireReward();
    try {
        if (player.Session.Socket.destroyed || player.Session.Player !== player) throw new EquipUpgradeError('Session ended');
        const staged = inventory.ItemList.map(item => ({ ...item }));
        const target = staged.find(item => item.itemId === equip.itemId && item.count > 0);
        if (!target || LevelOf(target) !== step.level - 1) throw new EquipUpgradeError('Equipment is not at the previous level');
        for (const [itemId, count] of step.cost) {
            const stock = staged.find(item => item.itemId === itemId);
            if (!stock || stock.count < count) throw new EquipUpgradeError('Material missing: ' + itemId);
            stock.count -= count;
        }
        target.level = step.level;
        const items = staged.filter(item => item.count > 0);
        await DatabaseManager.Instance.WithConnection(async driver => {
            const saved = await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?',
                [JSON.stringify(items), player.Uid]);
            if (saved.affectedRows !== 1) throw new Error('Equipment upgrade was not saved');
            inventory.ItemList = items;
        });
        return equip.itemId;
    } finally { release(); }
}

/** 返回加上穿戴装备加成的精灵副本。满体力的精灵加成后仍是满的，受伤的精灵不会因此回血。 */
function BattlePet(player, pet) {
    const worn = player.Data?.clothIds || [], result = { ...pet };
    for (const equip of equips().filter(entry => worn.includes(entry.itemId))) {
        const item = player.ItemManager.ItemData.ItemList.find(entry => entry.itemId === equip.itemId && entry.count > 0);
        if (!item) continue;
        const percent = equip.percentByLevel[LevelOf(item) - 1];
        result[equip.stat] = Math.floor(result[equip.stat] * (100 + percent) / 100);
        if (equip.stat === 'maxHp' && pet.hp >= pet.maxHp) result.hp = result.maxHp;
    }
    return result;
}

module.exports = { EquipUpgradeError, LevelOf, Upgrade, BattlePet };
