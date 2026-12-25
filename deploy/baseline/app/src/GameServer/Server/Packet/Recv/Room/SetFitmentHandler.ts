import { IHandler, IClientSession } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
import { Opcode, InjectType } from '../../../../../shared/decorators';
import { CommandID } from '../../../../../shared/protocol/CommandID';
import { IFitmentInfo } from '../../../../../shared/proto/packets/rsp/room/FitmentUseringRspProto';
import { Logger } from '../../../../../shared/utils/Logger';
import { PacketEmpty } from '../../Send/PacketEmpty';
import { FitmentError, SavePlaced } from '../../../../Game/Item/RoomFitments';

/**
 * [CMD: 10008 SET_FITMENT] 保存小屋摆放
 * 请求：roomId, count, count×(id, x, y, dir, status)
 */
@Opcode(CommandID.SET_FITMENT, InjectType.NONE)
export class SetFitmentHandler implements IHandler {
  public async Handle(session: IClientSession, _head: HeadInfo, body: Buffer): Promise<void> {
    const player = session.Player;
    if (!player) return;
    let result = 0;
    try {
      if (body.length < 8 || body.readUInt32BE(0) !== player.Uid || body.length !== 8 + body.readUInt32BE(4) * 20) {
        throw new FitmentError(5001, 'Invalid room layout');
      }
      const placed: IFitmentInfo[] = [];
      for (let offset = 8; offset < body.length; offset += 20) {
        const [id, x, y, dir, status] = [0, 4, 8, 12, 16].map(field => body.readUInt32BE(offset + field));
        placed.push({ id, x, y, dir, status });
      }
      await SavePlaced(player, placed);
    } catch (error) {
      if (!(error instanceof FitmentError)) Logger.Error('[SetFitmentHandler] 保存摆放失败', error as Error);
      result = error instanceof FitmentError ? error.code : 5000;
    }
    await player.SendPacket(new PacketEmpty(CommandID.SET_FITMENT).setResult(result));
  }
}
