import { BaseProto } from '../../../base/BaseProto';
import { CommandID } from '../../../../protocol/CommandID';

/**
 * 更换服装响应
 * CMD 2604
 */
export class ChangeClothRspProto extends BaseProto {
  private userId: number;
  private clothes: Array<{ id: number; level: number }>;

  constructor(userId: number, clothes: Array<{ id: number; level: number }>) {
    super(CommandID.CHANGE_CLOTH);
    this.userId = userId;
    this.clothes = clothes;
  }

  public serialize(): Buffer {
    const buffer = Buffer.alloc(8 + this.clothes.length * 8);
    let offset = 0;

    buffer.writeUInt32BE(this.userId, offset);
    offset += 4;
    buffer.writeUInt32BE(this.clothes.length, offset);
    offset += 4;

    for (const cloth of this.clothes) {
      buffer.writeUInt32BE(cloth.id, offset);
      offset += 4;
      buffer.writeUInt32BE(cloth.level, offset);
      offset += 4;
    }

    return buffer;
  }
}
