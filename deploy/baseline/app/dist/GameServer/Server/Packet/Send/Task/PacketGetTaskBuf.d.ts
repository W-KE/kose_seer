import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
import { ClientProtocol } from '../../../../../shared/protocol/ClientProtocol';
export declare class PacketGetTaskBuf extends BaseProto {
    private readonly _proto;
    constructor(taskId: number, buffers: number[], rawBuffer?: Buffer, result?: number);
    serialize(protocol?: ClientProtocol): Buffer;
}
//# sourceMappingURL=PacketGetTaskBuf.d.ts.map