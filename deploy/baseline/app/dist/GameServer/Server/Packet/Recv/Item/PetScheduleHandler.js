'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { ScheduleAccess, ClosedNotice } = require('../../../../Game/Festival/SpringFestival');
const { alert } = require('../../../../Game/Festival/Festivals');

/** CMD 1109：在传送舱查看稀有精灵大拜年时刻表。成功时由客户端打开面板；103202 对应客户端自带的「没有精灵邀请函」提示。 */
class PetScheduleHandler {
    async Handle(session) {
        const player = session.Player;
        if (!player) return;
        const access = ScheduleAccess(player), reply = new PacketEmpty(CommandID.PET_SCHEDULE);
        if (access === 'closed') await alert(player, ClosedNotice);
        await player.SendPacket(access === 'ok' ? reply : reply.setResult(access === 'missing' ? 103202 : 900));
    }
}
Opcode(CommandID.PET_SCHEDULE, InjectType.NONE)(PetScheduleHandler);
exports.PetScheduleHandler = PetScheduleHandler;
