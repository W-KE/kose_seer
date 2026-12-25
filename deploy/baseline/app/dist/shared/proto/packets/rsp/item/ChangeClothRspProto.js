"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChangeClothRspProto = void 0;
const BaseProto_1 = require("../../../base/BaseProto");
const CommandID_1 = require("../../../../protocol/CommandID");
/**
 * 更换服装响应
 * CMD 2604
 */
class ChangeClothRspProto extends BaseProto_1.BaseProto {
    userId;
    clothes;
    constructor(userId, clothes) {
        super(CommandID_1.CommandID.CHANGE_CLOTH);
        this.userId = userId;
        this.clothes = clothes;
    }
    serialize() {
        const buffer = Buffer.alloc(8 + this.clothes.length * 8);
        let offset = 0;
        buffer.writeUInt32BE(this.userId, offset);
        offset += 4;
        buffer.writeUInt32BE(this.clothes.length, offset);
        offset += 4;
        for (const cloth of this.clothes) {
            buffer.writeUInt32BE(cloth.id, offset);
            offset += 4;
            buffer.writeUInt32BE(cloth.level, offset);
            offset += 4;
        }
        return buffer;
    }
}
exports.ChangeClothRspProto = ChangeClothRspProto;
//# sourceMappingURL=ChangeClothRspProto.js.map