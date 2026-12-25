'use strict';

/** 精灵繁殖：每个玩家一条培育仓状态（冷却、正在孵化的蛋、照顾记录），以及还没开始孵化的精灵蛋。 */
class Migration036CreateBreeding {
    constructor() {
        this.version = 36;
        this.name = 'create_breeding';
        this.atomicSQLite = true;
    }
    upSQLite() {
        return [
            `CREATE TABLE IF NOT EXISTS player_breeding (
                owner_id INTEGER PRIMARY KEY, cooldown_until INTEGER NOT NULL DEFAULT 0,
                hatch_egg INTEGER NOT NULL DEFAULT 0, ready_at INTEGER NOT NULL DEFAULT 0, care_mask INTEGER NOT NULL DEFAULT 0
            )`,
            `CREATE TABLE IF NOT EXISTS player_eggs (
                owner_id INTEGER NOT NULL, source_id INTEGER NOT NULL, catch_time INTEGER NOT NULL, egg_id INTEGER NOT NULL,
                PRIMARY KEY (owner_id, source_id, catch_time)
            )`,
        ];
    }
    upMySQL() {
        return [
            `CREATE TABLE IF NOT EXISTS player_breeding (
                owner_id INT NOT NULL PRIMARY KEY, cooldown_until BIGINT NOT NULL DEFAULT 0,
                hatch_egg INT NOT NULL DEFAULT 0, ready_at BIGINT NOT NULL DEFAULT 0, care_mask INT NOT NULL DEFAULT 0
            ) ENGINE=InnoDB`,
            `CREATE TABLE IF NOT EXISTS player_eggs (
                owner_id INT NOT NULL, source_id INT NOT NULL, catch_time BIGINT NOT NULL, egg_id INT NOT NULL,
                PRIMARY KEY (owner_id, source_id, catch_time)
            ) ENGINE=InnoDB`,
        ];
    }
    downSQLite() { return []; }
    downMySQL() { return []; }
}

module.exports = { Migration036CreateBreeding };
