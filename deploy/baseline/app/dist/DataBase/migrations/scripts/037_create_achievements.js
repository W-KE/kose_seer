'use strict';

/** 成就：已达成的条目（达成后不会失去），以及只能在战斗时记录的次数。 */
class Migration037CreateAchievements {
    constructor() {
        this.version = 37;
        this.name = 'create_achievements';
        this.atomicSQLite = true;
    }
    upSQLite() {
        return [
            `CREATE TABLE IF NOT EXISTS player_achievements (
                owner_id INTEGER NOT NULL, branch_id INTEGER NOT NULL, rule_id INTEGER NOT NULL, achieved_at INTEGER NOT NULL,
                PRIMARY KEY (owner_id, branch_id, rule_id)
            )`,
            `CREATE TABLE IF NOT EXISTS player_achievement_counts (
                owner_id INTEGER NOT NULL, counter TEXT NOT NULL, value INTEGER NOT NULL,
                PRIMARY KEY (owner_id, counter)
            )`,
        ];
    }
    upMySQL() {
        return [
            `CREATE TABLE IF NOT EXISTS player_achievements (
                owner_id INT NOT NULL, branch_id INT NOT NULL, rule_id INT NOT NULL, achieved_at BIGINT NOT NULL,
                PRIMARY KEY (owner_id, branch_id, rule_id)
            ) ENGINE=InnoDB`,
            `CREATE TABLE IF NOT EXISTS player_achievement_counts (
                owner_id INT NOT NULL, counter VARCHAR(40) NOT NULL, value INT NOT NULL,
                PRIMARY KEY (owner_id, counter)
            ) ENGINE=InnoDB`,
        ];
    }
    downSQLite() { return []; }
    downMySQL() { return []; }
}

module.exports = { Migration037CreateAchievements };
