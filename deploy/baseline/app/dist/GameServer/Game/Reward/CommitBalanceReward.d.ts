import { IDriver } from '../../../DataBase/drivers/IDriver';
import { PlayerInstance } from '../Player/PlayerInstance';
export declare class InsufficientCoins extends Error {
}
export interface BalanceReward {
    coins?: number;
    experience?: number;
    gold?: number;
}
/** Caller provides the durable claim/task write; both it and balances commit together. */
export declare function CommitBalanceReward(player: PlayerInstance, reward: BalanceReward, record: (driver: IDriver, now: number) => Promise<() => void>, cost?: {
    coins: number;
}): Promise<void>;
//# sourceMappingURL=CommitBalanceReward.d.ts.map