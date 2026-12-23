import { HeadInfo } from '../../../../../shared/protocol/HeadInfo';
import { IHandler, IClientSession } from '../../IHandler';
export declare class PetHatchHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
export declare class PetHatchGetHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
//# sourceMappingURL=PetHatchHandlers.d.ts.map