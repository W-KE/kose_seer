import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
/**
 * 教官带学员的奖励
 * CMD 3008：毕业学员数(4) + 奖励件数(4) + 奖励物品ID(4) × 件数
 */
export declare class PacketTeacherReward extends BaseProto {
    private _data;
    constructor(graduationCount: number, itemIds: number[]);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketTeacherReward.d.ts.map