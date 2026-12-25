'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { MaterialPacket } = require('../Map/MaterialHandlers');
const { BaseProto } = require('../../../../../shared/proto/base/BaseProto');
const { ItemUseError } = require('../../../../Game/Item/UseItem');
const { OnlineTracker } = require('../../../../Game/Player/OnlineTracker');
const { BroadcastService } = require('../../../../Game/Broadcast/BroadcastService');
const Chips = require('../../../../Game/NoNo/NoNoChips');

/** 使用芯片和玩耍后的 NoNo 状态。AI 只占两个字节。 */
class NoNoStatusPacket extends BaseProto {
    constructor(command, player, itemId) {
        super(command);
        const { nonoPower, nonoAi, nonoMate, nonoIq } = player.Data, body = Buffer.alloc(22);
        [player.Uid, itemId, nonoPower].forEach((value, index) => body.writeUInt32BE(value, index * 4));
        body.writeUInt16BE(nonoAi, 12); body.writeUInt32BE(nonoMate, 14); body.writeUInt32BE(nonoIq, 18);
        this.body = body;
    }
    serialize() { return this.body; }
}

/** size 是请求体字节数，省略时由 action 自己检查；action 做完并保存后返回要发的包。 */
function handler(command, size, action) {
    class NoNoChipHandler {
        async Handle(session, _head, body) {
            const player = session.Player;
            if (!player) return;
            let reply;
            try {
                if (size !== undefined && body.length !== size) throw new ItemUseError(5001, 'Invalid NoNo request');
                reply = await action(player, body);
            } catch (error) {
                if (!(error instanceof ItemUseError)) Logger.Error(`[NoNoChips] Command ${command} failed`, error);
                reply = new PacketEmpty(command).setResult(error instanceof ItemUseError ? error.code : 5000);
            }
            await player.SendPacket(reply);
        }
    }
    Opcode(command, InjectType.NONE)(NoNoChipHandler);
    return NoNoChipHandler;
}

exports.NoNoChipMixtureHandler = handler(CommandID.NONO_CHIP_MIXTURE, undefined, async (player, body) => {
    const count = body.length >= 8 ? body.readUInt32BE(4) : 0;
    if (count < 1 || count > 3 || body.length !== 8 + count * 8) throw new ItemUseError(5001, 'Invalid mixture');
    const materials = Array.from({ length: count }, (_, index) => [body.readUInt32BE(8 + index * 8), body.readUInt32BE(12 + index * 8)]);
    const chip = await Chips.Mix(player, body.readUInt32BE(0), materials);
    return new MaterialPacket(CommandID.NONO_CHIP_MIXTURE, chip ? [1, chip, 1] : [0]);
});
exports.NoNoGetChipHandler = handler(CommandID.NONO_GET_CHIP, 4, async (player, body) =>
    new MaterialPacket(CommandID.NONO_GET_CHIP, [0, 0, 0, 1, await Chips.Claim(player, body.readUInt32BE(0)), 1]));
exports.NoNoImplementToolHandler = handler(CommandID.NONO_IMPLEMENT_TOOL, 4, async (player, body) => {
    const itemId = body.readUInt32BE(0), { color } = await Chips.UseChip(player, itemId);
    if (color !== undefined) {
        // 变色要让同一张地图上的人都看到
        const packet = new MaterialPacket(CommandID.NONO_CHANGE_COLOR, [player.Uid, color]), mapId = OnlineTracker.Instance.GetPlayerMap(player.Uid);
        if (mapId > 0) await BroadcastService.Instance.BroadcastToMap(mapId, packet); else await player.SendPacket(packet);
    }
    return new NoNoStatusPacket(CommandID.NONO_IMPLEMENT_TOOL, player, itemId);
});
exports.NoNoPlayHandler = handler(CommandID.NONO_PLAY, 4, async (player, body) => {
    const itemId = body.readUInt32BE(0);
    await Chips.Play(player, itemId);
    return new NoNoStatusPacket(CommandID.NONO_PLAY, player, itemId);
});
const toggle = (command, change) => handler(command, 4, async (player, body) => {
    const on = body.readUInt32BE(0) !== 0;
    await change(player, on);
    return new MaterialPacket(command, [player.Uid, Number(on)]);
});
exports.NoNoChargeHandler = toggle(CommandID.NONO_CHARGE, Chips.SetCharging);
exports.NoNoCloseOpenHandler = toggle(CommandID.NONO_CLOSE_OPEN, Chips.SetPowered);
exports.NoNoMateChangeHandler = handler(CommandID.NONO_MATE_CHANGE, undefined, async player => {
    await Chips.FillMate(player);
    return new PacketEmpty(CommandID.NONO_MATE_CHANGE);
});
exports.NoNoExeListHandler = handler(CommandID.NONO_EXE_LIST, undefined, async player => {
    const pets = Chips.TrainingList(player);
    return new MaterialPacket(CommandID.NONO_EXE_LIST,
        [pets.length, ...pets.flatMap(pet => [Number(pet.done), pet.catchTime, pet.petId, pet.left, pet.course])]);
});
exports.NoNoStartExeHandler = handler(CommandID.NONO_START_EXE, 8, async (player, body) => {
    const pet = await Chips.StartTraining(player, body.readUInt32BE(0), body.readUInt32BE(4));
    return new MaterialPacket(CommandID.NONO_START_EXE, [pet.catchTime, pet.petId, 0, pet.course]);
});
exports.NoNoEndExeHandler = handler(CommandID.NONO_END_EXE, 4, async (player, body) =>
    new MaterialPacket(CommandID.NONO_END_EXE, [await Chips.EndTraining(player, body.readUInt32BE(0))]));
