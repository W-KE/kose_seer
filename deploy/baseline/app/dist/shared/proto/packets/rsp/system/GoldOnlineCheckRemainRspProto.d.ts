import { BaseProto } from '../../../base/BaseProto';
import { ClientProtocol } from '../../../../protocol/ClientProtocol';
/**
 * [CMD: 1106 GOLD_ONLINE_CHECK_REMAIN] 金豆余额及 KOSE 金币读回
 */
export declare class GoldOnlineCheckRemainRspProto extends BaseProto {
    gold: number;
    coins: number;
    constructor();
    serialize(protocol?: ClientProtocol): Buffer;
    setGold(gold: number): this;
    setCoins(coins: number): this;
}
//# sourceMappingURL=GoldOnlineCheckRemainRspProto.d.ts.map