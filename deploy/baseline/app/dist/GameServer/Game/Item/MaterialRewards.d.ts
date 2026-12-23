import type { PlayerInstance } from '../Player/PlayerInstance';
export interface MaterialReward {
    itemId: number;
    count: number;
}
/** Persist every item in one collection/game reward before acknowledging it. */
export declare function GrantMaterials(player: PlayerInstance, reward: () => MaterialReward[]): Promise<MaterialReward[]>;
//# sourceMappingURL=MaterialRewards.d.ts.map