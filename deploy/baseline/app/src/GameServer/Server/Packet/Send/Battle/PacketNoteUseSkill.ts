import { ClientProtocol } from '../../../../../shared/protocol/ClientProtocol';
import { BaseProto } from '../../../../../shared/proto/base/BaseProto';
import { CommandID } from '../../../../../shared/protocol/CommandID';
import { NoteUseSkillRspProto } from '../../../../../shared/proto/packets/rsp/battle/NoteUseSkillRspProto';
import { AttackValueProto } from '../../../../../shared/proto/common/AttackValueProto';

/**
 * 使用技能通知包
 * CMD 2505
 */
export class PacketNoteUseSkill extends BaseProto {
  private _data: Buffer;

  constructor(
    firstAttack: AttackValueProto,
    secondAttack: AttackValueProto,
    protocol: ClientProtocol = 'kose',
    firstActionBattleLv?: [number[], number[]]
  ) {
    super(CommandID.NOTE_USE_SKILL);
    
    const proto = new NoteUseSkillRspProto();
    proto.setFirstAttack(firstAttack);
    proto.setSecondAttack(secondAttack);
    
    this._data = proto.serialize(protocol);
    if (protocol === 'kose' && firstActionBattleLv) {
      // 可选尾部扩展：版本号、先手六项等级、后手六项等级，均取自先手出招后。
      const frame = Buffer.alloc(13);
      frame[0] = 1;
      firstActionBattleLv.forEach((levels, side) => {
        for (let stat = 0; stat < 6; stat++) frame.writeInt8(levels[stat] ?? 0, 1 + side * 6 + stat);
      });
      this._data = Buffer.concat([this._data, frame]);
    }
  }

  public serialize(): Buffer {
    return this._data;
  }
}
