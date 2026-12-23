import { PlayerInstance } from '../../../../Game/Player/PlayerInstance';
import { IClientSession } from '../../IHandler';
/** Bind the opaque room ticket to the authenticated main connection and issued target. */
export declare class RoomTicketBinding {
    static readonly Instance: RoomTicketBinding;
    private readonly _tickets;
    private readonly _sessions;
    private IsLive;
    private IsValidSession;
    Issue(main: IClientSession, targetUserId: number): Promise<Buffer>;
    CanBind(room: IClientSession, player: PlayerInstance, targetUserId: number, ticket: Buffer): boolean;
    Validate(room: IClientSession, userId: number, targetUserId: number, ticket: Buffer): Promise<PlayerInstance | null>;
}
//# sourceMappingURL=RoomTicketBinding.d.ts.map