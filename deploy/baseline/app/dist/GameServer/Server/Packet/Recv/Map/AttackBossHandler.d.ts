import { IClientSession, IHandler } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
/** Preserve ordinary stationary bosses; map 502 uses the native local shield animation. */
export declare class AttackBossHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
//# sourceMappingURL=AttackBossHandler.d.ts.map