"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PacketTeacherReward = void 0;
const BaseProto_1 = require("../../../../../shared/proto/base/BaseProto");
const CommandID_1 = require("../../../../../shared/protocol/CommandID");
/**
 * 教官带学员的奖励
 * CMD 3008：毕业学员数(4) + 奖励件数(4) + 奖励物品ID(4) × 件数
 */
class PacketTeacherReward extends BaseProto_1.BaseProto {
    _data;
    constructor(graduationCount, itemIds) {
        super(CommandID_1.CommandID.TEACHERREWARD_COMPLETE);
        this._data = Buffer.alloc(8 + itemIds.length * 4);
        [graduationCount, itemIds.length, ...itemIds].forEach((value, index) => this._data.writeUInt32BE(value, index * 4));
    }
    serialize() {
        return this._data;
    }
}
exports.PacketTeacherReward = PacketTeacherReward;
//# sourceMappingURL=PacketTeacherReward.js.map