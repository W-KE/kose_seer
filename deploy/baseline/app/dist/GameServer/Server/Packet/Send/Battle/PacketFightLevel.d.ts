import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
/** 2414 / 2415：当前层 + 这一层要出现的精灵编号。 */
export declare class PacketFightLevel extends BaseProto {
    private body;
    constructor(cmdId: number, level: number, bosses: number[]);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketFightLevel.d.ts.map