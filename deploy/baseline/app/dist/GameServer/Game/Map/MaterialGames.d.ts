import type { PlayerInstance } from '../Player/PlayerInstance';
import { MaterialReward } from '../Item/MaterialRewards';
/** Resource games use normalized scores; arcade games also report raw points. */
export declare class MaterialGames {
    private static readonly sessions;
    private static readonly lookoutSessions;
    private static readonly standardSessions;
    static Join(player: PlayerInstance, gameId: number): void;
    static Finish(player: PlayerInstance, score: number, rawScore: number): Promise<MaterialReward[]>;
}
//# sourceMappingURL=MaterialGames.d.ts.map