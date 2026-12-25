"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoldCheckRemainHandler = void 0;
const decorators_1 = require("../../../../../shared/decorators");
const CommandID_1 = require("../../../../../shared/protocol/CommandID");
const PacketGoldCheckRemain_1 = require("../../Send/User/PacketGoldCheckRemain");
const utils_1 = require("../../../../../shared/utils");
const PacketEmpty_1 = require("../../Send/PacketEmpty");
const GoldCurrency_1 = require("../../../../../shared/protocol/GoldCurrency");
/**
 * [CMD: 1105 GOLD_CHECK_REMAIN] 查询余额
 * 本客户端只在金豆商品的确认框里用它，框里写的是“目前你拥有 N 赛尔豆”，所以回赛尔豆余额；XIN 客户端仍按金豆百分单位。
 */
let GoldCheckRemainHandler = class GoldCheckRemainHandler {
    async Handle(session, head, body) {
        const player = session.Player;
        if (!player)
            return;
        let balance;
        try {
            balance = player.ClientProtocol === 'xin-20261013' ? (0, GoldCurrency_1.GoldToWire)(player.Data.gold) : player.Data.coins;
        }
        catch {
            await player.SendPacket(new PacketEmpty_1.PacketEmpty(CommandID_1.CommandID.GOLD_CHECK_REMAIN).setResult(5000));
            return;
        }
        await player.SendPacket(new PacketGoldCheckRemain_1.PacketGoldCheckRemain(balance));
        utils_1.Logger.Info(`[GoldCheckRemainHandler] 查询余额: UserID=${player.Data.userID}, Balance=${balance}`);
    }
};
exports.GoldCheckRemainHandler = GoldCheckRemainHandler;
exports.GoldCheckRemainHandler = GoldCheckRemainHandler = __decorate([
    (0, decorators_1.Opcode)(CommandID_1.CommandID.GOLD_CHECK_REMAIN, decorators_1.InjectType.NONE)
], GoldCheckRemainHandler);
//# sourceMappingURL=GoldCheckRemainHandler.js.map