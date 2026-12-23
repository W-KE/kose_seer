import { PlayerInstance } from '../Player/PlayerInstance';
/** User-approved private-server rule: shared weekly claim, Monday 00:00 Asia/Shanghai. */
export declare function ReceiverWeek(unixSeconds: number): number;
export declare class ReceiverAlreadyClaimed extends Error {
}
export declare class ExperienceReceiver {
    private readonly player;
    constructor(player: PlayerInstance);
    private ValidateType;
    Count(type: number): Promise<number>;
    Claim(type: number): Promise<number>;
}
//# sourceMappingURL=ExperienceReceiver.d.ts.map