import { IHandler, IClientSession } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
/**
 * [CMD: 10008 SET_FITMENT] 保存小屋摆放
 * 请求：roomId, count, count×(id, x, y, dir, status)
 */
export declare class SetFitmentHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
//# sourceMappingURL=SetFitmentHandler.d.ts.map