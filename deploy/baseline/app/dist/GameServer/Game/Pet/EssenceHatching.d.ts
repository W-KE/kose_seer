import type { PlayerInstance } from '../Player/PlayerInstance';
export interface EssenceHatchState {
    active: boolean;
    remaining: number;
    petId: number;
    catchTime: number;
}
export declare class InvalidEssenceHatch extends Error {
}
export declare class EssenceIncubatorBusy extends Error {
}
export declare class EssenceHatching {
    private readonly player;
    constructor(player: PlayerInstance);
    private CheckNoNo;
    Start(itemId: number): Promise<number>;
    Get(): Promise<EssenceHatchState>;
}
//# sourceMappingURL=EssenceHatching.d.ts.map