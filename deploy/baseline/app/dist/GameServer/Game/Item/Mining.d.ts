import type { PlayerInstance } from '../Player/PlayerInstance';
/** Fixed Nieo collection types share TALK_COUNT/TALK_CATE with experience receivers. */
export declare class Mining {
    private readonly player;
    constructor(player: PlayerInstance);
    private Site;
    Count(type: number): Promise<number>;
    Claim(type: number): Promise<{
        itemId: number;
        count: number;
    }[]>;
}
//# sourceMappingURL=Mining.d.ts.map