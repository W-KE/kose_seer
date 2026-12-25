'use strict';

/** 加速器/自动战斗器/能量吸收器/学习力双倍仪的剩余次数，以及小屋家具摆放。 */
const COUNTERS = ['two_times', 'three_times', 'auto_fight', 'auto_fight_times', 'energy_times', 'learn_times'];

class Migration035AddBattleAids {
    constructor() {
        this.version = 35;
        this.name = 'add_battle_aids';
        this.atomicSQLite = true;
    }
    upSQLite() {
        return [
            ...COUNTERS.map(column => `ALTER TABLE players ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`),
            "CREATE TABLE IF NOT EXISTS player_room_fitments (owner_id INTEGER PRIMARY KEY, placed TEXT NOT NULL DEFAULT '[]')",
        ];
    }
    upMySQL() {
        return [
            ...COUNTERS.map(column => `ALTER TABLE players ADD COLUMN ${column} INT NOT NULL DEFAULT 0`),
            'CREATE TABLE IF NOT EXISTS player_room_fitments (owner_id INT PRIMARY KEY, placed MEDIUMTEXT NOT NULL) ENGINE=InnoDB',
        ];
    }
    downSQLite() { return []; }
    downMySQL() { return []; }
}

module.exports = { Migration035AddBattleAids };
