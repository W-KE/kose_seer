import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
import { ClientProtocol } from '../../../../../shared/protocol/ClientProtocol';
import { SeerMapUserInfoProto } from '../../../../../shared/proto/common/SeerMapUserInfoProto';
/**
 * 进入地图响应包
 * CMD 2001
 */
export declare class PacketEnterMap extends BaseProto {
    private _data;
    constructor(userInfo?: SeerMapUserInfoProto, result?: number, protocol?: ClientProtocol);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketEnterMap.d.ts.map