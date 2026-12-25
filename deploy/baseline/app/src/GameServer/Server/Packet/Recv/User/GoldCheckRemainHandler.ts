import { IClientSession, IHandler } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
import { Opcode, InjectType } from '../../../../../shared/decorators';
import { CommandID } from '../../../../../shared/protocol/CommandID';
import { PacketGoldCheckRemain } from '../../Send/User/PacketGoldCheckRemain';
import { Logger } from '../../../../../shared/utils';
import { PacketEmpty } from '../../Send/PacketEmpty';
import { GoldToWire } from '../../../../../shared/protocol/GoldCurrency';

/**
 * [CMD: 1105 GOLD_CHECK_REMAIN] 查询余额
 * 本客户端只在金豆商品的确认框里用它，框里写的是“目前你拥有 N 赛尔豆”，所以回赛尔豆余额；XIN 客户端仍按金豆百分单位。
 */
@Opcode(CommandID.GOLD_CHECK_REMAIN, InjectType.NONE)
export class GoldCheckRemainHandler implements IHandler {
  public async Handle(session: IClientSession, head: HeadInfo, body: Buffer): Promise<void> {
    const player = session.Player;
    if (!player) return;

    let balance: number;
    try { balance = player.ClientProtocol === 'xin-20261013' ? GoldToWire(player.Data.gold) : player.Data.coins; } catch {
      await player.SendPacket(new PacketEmpty(CommandID.GOLD_CHECK_REMAIN).setResult(5000));
      return;
    }
    
    await player.SendPacket(new PacketGoldCheckRemain(balance));
    
    Logger.Info(`[GoldCheckRemainHandler] 查询余额: UserID=${player.Data.userID}, Balance=${balance}`);
  }
}
