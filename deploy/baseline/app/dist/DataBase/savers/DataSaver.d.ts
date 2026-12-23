/**
 * 数据保存器
 * 负责将内存数据保存到数据库
 */
/**
 * 数据保存器
 */
export declare class DataSaver {
    private static _instance;
    /** 待保存的 UID 列表 */
    static ToSaveUidList: Set<number>;
    private shutdownRequested;
    private closed;
    private activeSaves;
    private playerRepository;
    private failedPlayerFields;
    private constructor();
    static get Instance(): DataSaver;
    /**
     * 保存单个数据
     */
    Save<T>(type: string, data: T, throwOnError?: boolean): Promise<void>;
    private SaveData;
    /**
     * 批量保存所有待保存的数据
     */
    SaveAll(): Promise<void>;
    /**
     * 保存指定用户的所有数据
     */
    SaveUser(uid: number): Promise<void>;
    BeginShutdown(): void;
    Resume(): void;
    /** Called after request and logout producers have stopped. */
    FlushForShutdown(): Promise<void>;
    private WaitForSaves;
}
//# sourceMappingURL=DataSaver.d.ts.map