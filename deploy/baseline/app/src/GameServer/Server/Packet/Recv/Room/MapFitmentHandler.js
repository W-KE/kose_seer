"use strict";
const { Opcode, InjectType } = require('../../../../../shared/decorators');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { BaseProto } = require('../../../../../shared/proto/base/BaseProto');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { Grant, IsMapPickup, MapFitmentAlreadyOwned } = require('../../../../Game/Item/MapFitmentRewards');
const { BuyFitment, FitmentError } = require('../../../../Game/Item/RoomFitments');
const { InsufficientCoins } = require('../../../../Game/Reward/CommitBalanceReward');

function errorCode(error) {
    if (error instanceof MapFitmentAlreadyOwned) return 103240;
    if (error instanceof InsufficientCoins) return 10016;
    return error instanceof FitmentError ? error.code : 5001;
}
const { Logger } = require('../../../../../shared/utils');

class PacketMapFitment extends BaseProto {
    constructor(coins, itemId, count) { super(CommandID.BUY_FITMENT); this.coins = coins; this.itemId = itemId; this.count = count; }
    serialize() {
        const body = Buffer.alloc(12);
        body.writeUInt32BE(this.coins, 0);
        body.writeUInt32BE(this.itemId, 4);
        body.writeUInt32BE(this.count, 8);
        return body;
    }
}
class MapFitmentHandler {
    async Handle(session, _head, body) {
        const player = session.Player;
        if (!player || player.Session !== session) return;
        let reward;
        try {
            if (body.length !== 8) throw new Error('Invalid map furniture request');
            const itemId = body.readUInt32BE(0), count = body.readUInt32BE(4);
            if (IsMapPickup(itemId)) reward = await Grant(player, itemId, count);
            else {
                await BuyFitment(player, itemId, count);
                reward = { itemId, count };
            }
        } catch (error) {
            Logger.Error('[MapFitmentHandler] Furniture request rejected', error);
            if (player.Session === session && !session.Socket.destroyed)
                await player.SendPacket(new PacketEmpty(CommandID.BUY_FITMENT).setResult(errorCode(error)));
            return;
        }
        if (player.Session !== session || session.Socket.destroyed) return;
        try {
            // The native listener reads but does not use the third word; send the actual granted count.
            await player.SendPacket(new PacketMapFitment(player.Data.coins, reward.itemId, reward.count));
        } catch (error) {
            Logger.Error('[MapFitmentHandler] Furniture committed; response delivery failed', error);
        }
    }
}
Opcode(CommandID.BUY_FITMENT, InjectType.NONE)(MapFitmentHandler);
module.exports = { MapFitmentHandler };
