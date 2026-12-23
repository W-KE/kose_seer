import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
/** Fixed Nieo private extension: ordered uint32 words, big endian. */
export declare class PacketRewardBoost extends BaseProto {
    private readonly data;
    constructor(command: number, words: readonly number[]);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketRewardBoost.d.ts.map