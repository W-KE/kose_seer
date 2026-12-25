import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
/**
 * 查询余额响应包，数值原样写出
 * CMD 1105
 */
export declare class PacketGoldCheckRemain extends BaseProto {
    private _data;
    constructor(balance: number);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketGoldCheckRemain.d.ts.map