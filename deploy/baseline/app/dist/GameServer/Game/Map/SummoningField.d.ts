import type { PlayerInstance } from '../Player/PlayerInstance';
/** Native map 502 uses a local summoning animation and five flame hits in one minute. */
export declare class SummoningField {
    private readonly player;
    static readonly MAP_ID = 502;
    private static readonly sessions;
    private summoned;
    private hits;
    private windowStart;
    private joining;
    private visit;
    private constructor();
    static For(player: PlayerInstance): SummoningField;
    static Reset(player: PlayerInstance): void;
    Join(pad: number): Promise<void>;
    Hit(region: number): boolean;
    CanChallenge(region: number): boolean;
    private OnVictory;
}
//# sourceMappingURL=SummoningField.d.ts.map