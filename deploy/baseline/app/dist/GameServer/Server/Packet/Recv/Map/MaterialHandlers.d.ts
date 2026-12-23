import { IClientSession, IHandler } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
export declare class MaterialPacket extends BaseProto {
    private readonly values;
    constructor(command: number, values: number[]);
    serialize(): Buffer;
}
export declare class MaterialGameOverHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
export declare class FortressMaterialHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
export declare class OpenMaterialDarkGateHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
export declare class FightMaterialDarkGateHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
export declare class LeaveMaterialDarkGateHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void>;
}
//# sourceMappingURL=MaterialHandlers.d.ts.map