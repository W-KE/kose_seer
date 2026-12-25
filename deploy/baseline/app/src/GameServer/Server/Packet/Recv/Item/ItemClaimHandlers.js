'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { DatabaseManager } = require('../../../../../DataBase/DatabaseManager');
const { PacketEmpty } = require('../../Send/PacketEmpty');

const LAS_EGG = 400107, LAS_MAP = 5, LAS_SPT = 3, LAS_PETS = [41, 42], CLAIM_KEY = 'las-egg';
// 客户端对应的提示：10018“战胜里奥斯就能获得它的精元”，13022“你已经获得了里奥斯”，103202“专为已战胜里奥斯但没有获得胡里亚的赛尔开设”。
const NOT_DEFEATED = 10018, ALREADY_OWNED = 13022, NOT_ELIGIBLE = 103202;

/** 里奥斯的精元补领：战胜过里奥斯、但手上没有精元也没有胡里亚的玩家，每个账号一次。成功返回 0，否则返回错误码。 */
async function claimLasEgg(player) {
    const inventory = player.ItemManager.ItemData;
    const release = await inventory.AcquireReward();
    try {
        if (player.Data.mapID !== LAS_MAP) throw new Error('Las egg is only available in the lab');
        if (!player.ChallengeProgressManager.HasDefeatedSPTBoss(LAS_SPT)) return NOT_DEFEATED;
        if (player.PetManager.PetData.PetList.some(pet => LAS_PETS.includes(pet.petId))) return ALREADY_OWNED;
        const items = inventory.ItemList.map(item => ({ ...item }));
        const owned = items.find(item => item.itemId === LAS_EGG);
        if (owned?.count > 0) return ALREADY_OWNED;
        if (owned) owned.count = 1;
        else items.push({ itemId: LAS_EGG, count: 1, expireTime: 0x057E40 });
        return await DatabaseManager.Instance.WithConnection(async driver => {
            await driver.beginTransaction();
            let committed = false;
            try {
                const hatching = await driver.query('SELECT item_id FROM player_essence_hatches WHERE owner_id = ? AND item_id = ?', [player.Uid, LAS_EGG]);
                if (hatching.length) { await driver.rollback(); return ALREADY_OWNED; }
                const claimed = await driver.query(
                    'SELECT amount FROM receiver_claims WHERE owner_id = ? AND reward_key = ? AND period_start = 0', [player.Uid, CLAIM_KEY]);
                if (claimed.length) { await driver.rollback(); return NOT_ELIGIBLE; }
                await driver.execute(
                    'INSERT INTO receiver_claims (owner_id, reward_key, period_start, claimed_at, amount) VALUES (?, ?, 0, ?, 1)',
                    [player.Uid, CLAIM_KEY, Math.floor(Date.now() / 1000)]);
                const saved = await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?', [JSON.stringify(items), player.Uid]);
                if (saved.affectedRows !== 1) throw new Error('Las egg was not saved');
                await driver.commit();
                committed = true;
                inventory.ItemList = items;
                return 0;
            } catch (error) {
                if (!committed) await driver.rollback();
                throw error;
            }
        });
    } finally { release(); }
}

class GetLasEggHandler {
    async Handle(session) {
        const player = session.Player;
        if (!player) return;
        let result = 5001;
        try { result = await claimLasEgg(player); }
        catch (error) { Logger.Error('[GetLasEgg] Claim failed', error); }
        await player.SendPacket(new PacketEmpty(CommandID.GET_LAS_EGG).setResult(result));
    }
}
Opcode(CommandID.GET_LAS_EGG, InjectType.NONE)(GetLasEggHandler);
exports.GetLasEggHandler = GetLasEggHandler;
