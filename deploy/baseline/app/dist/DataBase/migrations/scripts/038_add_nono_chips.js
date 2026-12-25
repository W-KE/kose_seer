'use strict';

/** NoNo 已装入的功能芯片、已领取的超能芯片、超能值最近一次增长的日期。 */
const STARTER = '700001,700002,700003';
// 以前所有功能都默认开通，已有 NoNo 的账号全部保留。
const EVERYTHING = [...Array.from({ length: 20 }, (_, index) => 700001 + index), 700061].join(',');

class Migration038AddNonoChips {
    constructor() {
        this.version = 38;
        this.name = 'add_nono_chips';
        this.atomicSQLite = true;
    }
    upSQLite() { return this.statements('INTEGER', 'TEXT'); }
    upMySQL() { return this.statements('INT', 'VARCHAR(500)'); }
    statements(integer, text) {
        return [
            `ALTER TABLE players ADD COLUMN nono_functions ${text} NOT NULL DEFAULT '${STARTER}'`,
            `ALTER TABLE players ADD COLUMN nono_chip_claims ${integer} NOT NULL DEFAULT 0`,
            `ALTER TABLE players ADD COLUMN nono_growth_day ${integer} NOT NULL DEFAULT 0`,
            `UPDATE players SET nono_functions = '${EVERYTHING}' WHERE has_nono = 1`,
        ];
    }
    downSQLite() { return []; }
    downMySQL() { return []; }
}

module.exports = { Migration038AddNonoChips };
