'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { MaterialPacket } = require('../Map/MaterialHandlers');
const { UseBattleAid, ToggleAutoFight } = require('../../../../Game/Player/BattleAids');
const { ItemUseError } = require('../../../../Game/Item/UseItem');

/** 五个命令请求体都是一个 uint32，成功后回传最新次数。 */
function handler(command, action, fields) {
    class BattleAidHandler {
        async Handle(session, _head, body) {
            const player = session.Player;
            if (!player) return;
            let committed = false;
            try {
                if (body.length !== 4) throw new ItemUseError(5001, 'Invalid battle aid request');
                await action(player, body.readUInt32BE(0));
                committed = true;
                await player.SendPacket(new MaterialPacket(command, fields.map(field => player.Data[field] || 0)));
            } catch (error) {
                if (!(error instanceof ItemUseError)) Logger.Error(`[BattleAid] Command ${command} failed`, error);
                if (!committed) await player.SendPacket(new PacketEmpty(command).setResult(error instanceof ItemUseError ? error.code : 5000));
            }
        }
    }
    Opcode(command, InjectType.NONE)(BattleAidHandler);
    return BattleAidHandler;
}

const use = kind => (player, itemId) => UseBattleAid(player, itemId, kind);
exports.UseSpeedupItemHandler = handler(CommandID.USE_SPEEDUP_ITEM, use('speedup'), ['twoTimes', 'threeTimes']);
exports.UseAutoFightItemHandler = handler(CommandID.USE_AUTO_FIGHT_ITEM, use('autoFight'), ['autoFight', 'autoFightTimes']);
exports.OnOffAutoFightHandler = handler(CommandID.ON_OFF_AUTO_FIGHT, (player, value) => ToggleAutoFight(player, value !== 0), ['autoFight', 'autoFightTimes']);
exports.UseEnergyXishouHandler = handler(CommandID.USE_ENERGY_XISHOU, use('energy'), ['energyTimes']);
exports.UseStudyItemHandler = handler(CommandID.USE_STUDY_ITEM, use('study'), ['learnTimes']);
