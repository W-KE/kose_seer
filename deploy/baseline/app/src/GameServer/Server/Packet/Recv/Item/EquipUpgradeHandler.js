'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { MaterialPacket } = require('../Map/MaterialHandlers');
const { Upgrade, EquipUpgradeError } = require('../../../../Game/Item/EquipUpgrades');

/** 装备强化 CMD 2609：回传 1 表示成功，其他值客户端提示“升级失败！”。 */
class EquipUpgradeHandler {
    async Handle(session, _head, body) {
        const player = session.Player;
        if (!player) return;
        let itemId = 0;
        try {
            if (body.length !== 4) throw new EquipUpgradeError('Invalid equipment upgrade request');
            itemId = await Upgrade(player, body.readUInt32BE(0));
        } catch (error) {
            if (error instanceof EquipUpgradeError) Logger.Warn(`[EquipUpgrade] UserID=${player.Uid}: ${error.message}`);
            else Logger.Error('[EquipUpgrade] Upgrade failed', error);
        }
        await player.SendPacket(new MaterialPacket(CommandID.EQUIP_UPDATA, [itemId ? 1 : 0]));
        // 正穿在身上时，外观要跟着等级变
        if (itemId && player.Data.clothIds.includes(itemId)) await player.ItemManager.HandleChangeCloth(player.Data.clothIds);
    }
}
Opcode(CommandID.EQUIP_UPDATA, InjectType.NONE)(EquipUpgradeHandler);
exports.EquipUpgradeHandler = EquipUpgradeHandler;
