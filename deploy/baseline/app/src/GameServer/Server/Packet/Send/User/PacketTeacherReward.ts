import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
import { CommandID } from '../../../../../shared/protocol/CommandID';

/**
 * 教官带学员的奖励
 * CMD 3008：毕业学员数(4) + 奖励件数(4) + 奖励物品ID(4) × 件数
 */
export class PacketTeacherReward extends BaseProto {
  private _data: Buffer;

  constructor(graduationCount: number, itemIds: number[]) {
    super(CommandID.TEACHERREWARD_COMPLETE);
    this._data = Buffer.alloc(8 + itemIds.length * 4);
    [graduationCount, itemIds.length, ...itemIds].forEach((value, index) => this._data.writeUInt32BE(value, index * 4));
  }

  public serialize(): Buffer {
    return this._data;
  }
}
