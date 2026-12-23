import { IMigration } from '../IMigration';
export declare class Migration020CreateInvitations implements IMigration {
    version: number;
    name: string;
    upSQLite(): string[];
    upMySQL(): string[];
    downSQLite(): string[];
    downMySQL(): string[];
}
//# sourceMappingURL=020_create_invitations.d.ts.map