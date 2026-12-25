'use strict';
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { CommitBalanceReward } = require('../Reward/CommitBalanceReward');

const DEFAULT_ROOM = 500001, FIRST = 500001, LAST = 599999, CATEGORY_MAX = 999, MAX_PLACED = 300;
const NOT_FOR_SALE = 999999999;
const IsFitment = itemId => itemId >= FIRST && itemId <= LAST;

class FitmentError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}

async function GetPlaced(ownerId) {
    const [row] = await DatabaseManager.Instance.Query('SELECT placed FROM player_room_fitments WHERE owner_id = ?', [ownerId]);
    return row ? JSON.parse(row.placed) : [];
}

/** 摆放只能用自己拥有的家具，数量不能超过库存；默认房型人人都有。 */
async function SavePlaced(player, placed) {
    if (placed.length > MAX_PLACED) throw new FitmentError(5001, 'Too much furniture');
    const used = new Map();
    for (const { id } of placed) used.set(id, (used.get(id) || 0) + 1);
    for (const [id, count] of used) {
        const owned = id === DEFAULT_ROOM ? 1 : player.ItemManager.GetItemCount(id);
        if (!IsFitment(id) || count > owned) throw new FitmentError(5001, `Furniture ${id} is not owned`);
    }
    const db = DatabaseManager.Instance;
    await db.Execute('INSERT INTO player_room_fitments (owner_id, placed) VALUES (?, ?) ' + (db.DatabaseType === 'mysql'
        ? 'ON DUPLICATE KEY UPDATE placed = VALUES(placed)' : 'ON CONFLICT(owner_id) DO UPDATE SET placed = excluded.placed'),
        [player.Uid, JSON.stringify(placed)]);
}

async function GetStorage(player) {
    const placed = await GetPlaced(player.Uid);
    return player.ItemManager.ItemData.ItemList.filter(item => IsFitment(item.itemId) && item.count > 0).map(item => ({
        id: item.itemId, usedCount: placed.filter(entry => entry.id === item.itemId).length, allCount: item.count,
    }));
}

/** 按物品表价格买家具：扣赛尔豆和入库在同一个事务里。价格为 0 的是免费领取，受 Max 限制。 */
async function BuyFitment(player, itemId, count) {
    const item = IsFitment(itemId) ? GameConfig.GetItemById(itemId) : undefined;
    const price = Number(item?.Price ?? NOT_FOR_SALE), max = Number(item?.Max) || CATEGORY_MAX;
    if (!item || !Number.isSafeInteger(price) || price < 0 || price >= NOT_FOR_SALE || !Number.isInteger(count) || count < 1 || count > max)
        throw new FitmentError(5001, 'Furniture is not for sale');
    if (Number(item.VipOnly) === 1 && !player.Data.vip) throw new FitmentError(5001, 'Furniture needs super NoNo');
    const inventory = player.ItemManager.ItemData;
    await CommitBalanceReward(player, {}, async driver => {
        const items = inventory.ItemList.map(entry => ({ ...entry }));
        const owned = items.find(entry => entry.itemId === itemId);
        if ((owned?.count || 0) + count > max) throw new FitmentError(103203, 'Furniture limit reached');
        if (owned) owned.count += count;
        else items.push({ itemId, count, expireTime: 0x057E40 });
        const saved = await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?', [JSON.stringify(items), player.Uid]);
        if (saved.affectedRows !== 1) throw new Error('Furniture was not saved');
        return () => { inventory.ItemList = items; };
    }, { coins: price * count });
}

module.exports = { FitmentError, GetPlaced, SavePlaced, GetStorage, BuyFitment, IsFitment };
