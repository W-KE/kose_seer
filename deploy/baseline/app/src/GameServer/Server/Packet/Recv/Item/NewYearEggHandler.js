'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { MaterialPacket } = require('../Map/MaterialHandlers');
const { OpenEgg, PickInvitation, FestivalError, alert } = require('../../../../Game/Festival/Festivals');
const { INVITATION } = require('../../../../Game/Festival/SpringFestival');

/** 跨年砸金蛋 CMD 2065（13 号是捡起藏着的精灵邀请函，只回提示）：NPC 编号 → 奖励编号、精灵、捕获时间、物品数量和明细（ZadanPanel.swf）。 */
class NewYearEggHandler {
    async Handle(session, _head, body) {
        const player = session.Player;
        if (!player) return;
        try {
            if (body.length !== 4) throw new FestivalError('请求格式不对。');
            const host = body.readUInt32BE(0);
            if (host === INVITATION) { await PickInvitation(player); return; }
            const { petId, catchTime, items } = await OpenEgg(player, host);
            await player.SendPacket(new MaterialPacket(CommandID.EXCHANGE_NEXYEAR, [host, petId, catchTime, items.length, ...items.flatMap(item => [item.itemId, item.count])]));
        } catch (error) {
            if (!(error instanceof FestivalError)) Logger.Error('[Festival] Egg failed', error);
            await alert(player, error instanceof FestivalError ? error.message : '金蛋没有砸开，请再试一次。');
            await player.SendPacket(new PacketEmpty(CommandID.EXCHANGE_NEXYEAR).setResult(900)); // 900 及以下客户端不再弹错误码
        }
    }
}
Opcode(CommandID.EXCHANGE_NEXYEAR, InjectType.NONE)(NewYearEggHandler);
exports.NewYearEggHandler = NewYearEggHandler;
