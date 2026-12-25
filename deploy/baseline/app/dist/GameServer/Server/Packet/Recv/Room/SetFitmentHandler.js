"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SetFitmentHandler = void 0;
const decorators_1 = require("../../../../../shared/decorators");
const CommandID_1 = require("../../../../../shared/protocol/CommandID");
const Logger_1 = require("../../../../../shared/utils/Logger");
const PacketEmpty_1 = require("../../Send/PacketEmpty");
const RoomFitments_1 = require("../../../../Game/Item/RoomFitments");
/**
 * [CMD: 10008 SET_FITMENT] 保存小屋摆放
 * 请求：roomId, count, count×(id, x, y, dir, status)
 */
let SetFitmentHandler = class SetFitmentHandler {
    async Handle(session, _head, body) {
        const player = session.Player;
        if (!player)
            return;
        let result = 0;
        try {
            if (body.length < 8 || body.readUInt32BE(0) !== player.Uid || body.length !== 8 + body.readUInt32BE(4) * 20) {
                throw new RoomFitments_1.FitmentError(5001, 'Invalid room layout');
            }
            const placed = [];
            for (let offset = 8; offset < body.length; offset += 20) {
                const [id, x, y, dir, status] = [0, 4, 8, 12, 16].map(field => body.readUInt32BE(offset + field));
                placed.push({ id, x, y, dir, status });
            }
            await (0, RoomFitments_1.SavePlaced)(player, placed);
        }
        catch (error) {
            if (!(error instanceof RoomFitments_1.FitmentError))
                Logger_1.Logger.Error('[SetFitmentHandler] 保存摆放失败', error);
            result = error instanceof RoomFitments_1.FitmentError ? error.code : 5000;
        }
        await player.SendPacket(new PacketEmpty_1.PacketEmpty(CommandID_1.CommandID.SET_FITMENT).setResult(result));
    }
};
exports.SetFitmentHandler = SetFitmentHandler;
exports.SetFitmentHandler = SetFitmentHandler = __decorate([
    (0, decorators_1.Opcode)(CommandID_1.CommandID.SET_FITMENT, decorators_1.InjectType.NONE)
], SetFitmentHandler);
//# sourceMappingURL=SetFitmentHandler.js.map