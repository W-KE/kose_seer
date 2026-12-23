import { BaseProto } from '../../../base/BaseProto';
/**
 * 添加/更新任务缓存请求
 * CMD 2204: ADD_TASK_BUF
 *
 * 请求格式：taskId(4) + 旧KOSE index(1)/value(4)，或 fixed Nieo/XIN 完整缓存
 */
export declare class AddTaskBufReqProto extends BaseProto {
    taskId: number;
    bufferIndex: number;
    bufferValue: number;
    /** taskId 之后的原始任务缓存，由协议处理器按客户端类型解释。 */
    rawBuffer: Buffer;
    constructor();
    deserialize(buffer: Buffer): void;
    serialize(): Buffer;
}
//# sourceMappingURL=AddTaskBufReqProto.d.ts.map