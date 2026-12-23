import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
import { IPetListInfo } from '../../../../../shared/proto/packets/rsp/pet/PetRoomListRspProto';
/**
 * KOSE简表：2303完整库存，2324基地展示名单，2323展示保存确认。
 */
export declare class PacketPetRoomList extends BaseProto {
    private _data;
    constructor(petList: IPetListInfo[], command?: number);
    serialize(): Buffer;
}
//# sourceMappingURL=PacketPetRoomList.d.ts.map