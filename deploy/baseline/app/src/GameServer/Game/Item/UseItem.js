'use strict';
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');

class ItemUseError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}

/**
 * 消耗一个道具，并把它的效果和扣除写进同一个事务：要么都生效，要么都不变。
 *
 * apply 收到 commit(write, publish)：write 在事务里写效果，publish 在提交后同步更新内存。
 */
async function UseItem(player, itemId, apply) {
    const inventory = player.ItemManager.ItemData;
    const release = await inventory.AcquireReward();
    try {
        if (player.Session.Socket.destroyed || player.Session.Player !== player) throw new ItemUseError(5001, 'Session ended');
        const staged = inventory.ItemList.map(item => ({ ...item }));
        const stock = staged.find(item => item.itemId === itemId);
        if (!stock || !Number.isSafeInteger(stock.count) || stock.count < 1) throw new ItemUseError(10016, 'Item missing');
        stock.count--;
        const items = stock.count ? staged : staged.filter(item => item !== stock);
        return await apply((write, publish) => DatabaseManager.Instance.WithConnection(async driver => {
            await driver.beginTransaction();
            let committed = false;
            try {
                await write(driver);
                const saved = await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?',
                    [JSON.stringify(items), player.Uid]);
                if (saved.affectedRows !== 1) throw new Error('Item use was not saved');
                await driver.commit();
                committed = true;
                inventory.ItemList = items;
                publish?.();
            } catch (error) {
                if (!committed) await driver.rollback();
                throw error;
            }
        }));
    } finally { release(); }
}

module.exports = { UseItem, ItemUseError };
