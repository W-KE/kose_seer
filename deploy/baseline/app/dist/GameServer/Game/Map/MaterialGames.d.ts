import type { PlayerInstance } from '../Player/PlayerInstance';
import { MaterialReward } from '../Item/MaterialRewards';
/** Scores use the original Flash game's first GAME_OVER uint32 (0..100). */
export declare class MaterialGames {
    private static readonly sessions;
    static Join(player: PlayerInstance, gameId: number): void;
    static Finish(player: PlayerInstance, score: number): Promise<MaterialReward[]>;
}
//# sourceMappingURL=MaterialGames.d.ts.map