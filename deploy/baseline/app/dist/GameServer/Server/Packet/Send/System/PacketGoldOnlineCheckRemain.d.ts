import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
import { ClientProtocol } from '../../../../../shared/protocol/ClientProtocol';
/**
 * [CMD: 1106 GOLD_ONLINE_CHECK_REMAIN] 金豆余额（整金豆输入，百分单位输出）
 */
export declare class PacketGoldOnlineCheckRemain extends BaseProto {
    private readonly _proto;
    constructor(gold: number, coins: number);
    serialize(protocol?: ClientProtocol): Buffer;
}
//# sourceMappingURL=PacketGoldOnlineCheckRemain.d.ts.map