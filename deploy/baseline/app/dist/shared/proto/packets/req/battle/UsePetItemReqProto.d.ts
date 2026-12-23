import { BaseProto } from '../../../base/BaseProto';
import { ClientProtocol } from '../../../../protocol/ClientProtocol';
/**
 * [CMD: 2406 USE_PET_ITEM] 使用精灵道具请求
 */
export declare class UsePetItemReqProto extends BaseProto {
    itemId: number;
    catchTime?: number;
    constructor();
    serialize(): Buffer;
    static fromBuffer(buffer: Buffer, profile?: ClientProtocol): UsePetItemReqProto;
}
//# sourceMappingURL=UsePetItemReqProto.d.ts.map