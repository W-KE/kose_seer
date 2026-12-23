import type { PlayerInstance } from '../Player/PlayerInstance';
/** Unix second of the Beijing midnight that starts the day containing the timestamp. */
export declare function GachaTicketDay(unixSeconds?: number): number;
export declare class GachaTicketAlreadyClaimed extends Error {
}
/** The observation deck's native daily claim (type 2051): two gacha tickets per Beijing day. */
export declare class GachaTicket {
    private readonly player;
    constructor(player: PlayerInstance);
    private Validate;
    Count(): Promise<number>;
    Claim(): Promise<{
        itemId: number;
        count: number;
    }>;
}
//# sourceMappingURL=GachaTicket.d.ts.map