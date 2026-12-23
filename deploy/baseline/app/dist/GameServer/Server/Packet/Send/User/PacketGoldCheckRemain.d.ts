import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
/**
 * 查询金豆余额响应包（整金豆输入，百分单位输出）
 * CMD 1105
 */
export declare class PacketGoldCheckRemain extends BaseProto {
    private _data;
    constructor(gold: number);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketGoldCheckRemain.d.ts.map