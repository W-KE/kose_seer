/**
 * 勇者之塔，地图 500。
 * 1–60 层对手和等级来自经典版攻略（7k7k / 4399，2010）。
 * 客户端最高 80 层，61–80 层沿用 51–60 层的阵容，等级 100。
 * 点「开始挑战」发 2414，参数 0 表示当前层。
 * 层数列表发的是十层入口序号：1→1 层，2→11 层，…，8→71 层。
 */
export declare const BRAVE_TOWER_MAX = 80;
interface TowerFloor {
    pets: number[];
    level: number;
}
export declare function braveTowerFloor(level: number): TowerFloor;
export declare function braveTowerBosses(level: number): number[];
export declare function braveTowerEnemyLevel(level: number): number;
export declare function resolveBraveTowerFloor(requested: number, current: number, maxCleared: number): number;
export declare function saveBraveTowerStage(userId: number, current: number, maxCleared: number): Promise<void>;
/** 打赢当前层后进入下一层。首次通关给 层数×10 赛尔豆。重打已过的层不发豆，也不把进度打回去。 */
export declare function AdvanceBraveTower(userId: number, data: {
    curStage: number;
    maxStage: number;
    coins: number;
}, floor: number): Promise<void>;
export {};
//# sourceMappingURL=BraveTower.d.ts.map