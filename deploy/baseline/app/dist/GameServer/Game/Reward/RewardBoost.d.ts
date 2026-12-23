import { PlayerInstance } from '../Player/PlayerInstance';
export type RewardBoostKind = 'experience' | 'learning' | 'coins';
export interface RewardBoostItem {
    itemId: number;
    kind: RewardBoostKind;
    multiplier: number;
    durationSeconds: number;
    price: number;
    maxCount: number;
}
export interface RewardBoostEffect {
    multiplier: number;
    expiresAt: number;
}
export interface RewardBoostStatus {
    now: number;
    experience: RewardBoostEffect;
    learning: RewardBoostEffect;
    coins: RewardBoostEffect;
}
export interface RewardBoostUseReceipt {
    itemId: number;
    remainingCount: number;
    expiresAt: number;
    now: number;
}
export interface RewardBoostBuyReceipt {
    itemId: number;
    count: number;
    coins: number;
}
export declare class RewardBoostError extends Error {
    readonly code: number;
    constructor(code: number, message: string);
}
export declare function GetRewardBoostItem(itemId: number): RewardBoostItem | undefined;
export declare function GetRewardBoostStatus(userId: number, now?: number): Promise<RewardBoostStatus>;
export declare function UseRewardBoost(player: PlayerInstance, itemId: number): Promise<RewardBoostUseReceipt>;
export declare function BuyRewardBoost(player: PlayerInstance, config: RewardBoostItem, count: number): Promise<RewardBoostBuyReceipt>;
//# sourceMappingURL=RewardBoost.d.ts.map