import { BaseProto } from '../../../base/BaseProto';
/**
 * 更换服装响应
 * CMD 2604
 */
export declare class ChangeClothRspProto extends BaseProto {
    private userId;
    private clothes;
    constructor(userId: number, clothes: Array<{
        id: number;
        level: number;
    }>);
    serialize(): Buffer;
}
//# sourceMappingURL=ChangeClothRspProto.d.ts.map