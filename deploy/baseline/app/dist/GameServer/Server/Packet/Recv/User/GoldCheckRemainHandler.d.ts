import { IClientSession, IHandler } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
/**
 * [CMD: 1105 GOLD_CHECK_REMAIN] 查询余额
 * 本客户端只在金豆商品的确认框里用它，框里写的是“目前你拥有 N 赛尔豆”，所以回赛尔豆余额；XIN 客户端仍按金豆百分单位。
 */
export declare class GoldCheckRemainHandler implements IHandler {
    Handle(session: IClientSession, head: HeadInfo, body: Buffer): Promise<void>;
}
//# sourceMappingURL=GoldCheckRemainHandler.d.ts.map