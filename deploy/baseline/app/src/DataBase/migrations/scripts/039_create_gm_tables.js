'use strict';

const { Migration009CreateGMWhitelist } = require('./009_create_gm_whitelist');
const { Migration010CreateGMSessions } = require('./010_create_gm_sessions');

/** GM 后台的白名单和会话表。旧脚本的版本号 9、10 被好友表和任务表占用，从来没有执行过，这里补建。 */
class Migration039CreateGMTables {
    constructor() {
        this.version = 39;
        this.name = 'create_gm_tables';
        this.atomicSQLite = true;
        this.parts = [new Migration009CreateGMWhitelist(), new Migration010CreateGMSessions()];
    }
    upSQLite() { return this.parts.flatMap(part => part.upSQLite()); }
    upMySQL() { return this.parts.flatMap(part => part.upMySQL()); }
    downSQLite() { return this.parts.flatMap(part => part.downSQLite()); }
    downMySQL() { return this.parts.flatMap(part => part.downMySQL()); }
}

module.exports = { Migration039CreateGMTables };
