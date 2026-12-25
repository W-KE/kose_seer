import { IClientSession, IHandler } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
import { Opcode, InjectType } from '../../../../../shared/decorators';
import { CommandID } from '../../../../../shared/protocol/CommandID';
import { PacketTeacherReward } from '../../Send/User/PacketTeacherReward';

/**
 * [CMD: 3008 TEACHERREWARD_COMPLETE] 通过考核后，在总教官雷蒙处选“我是来领取奖励的”
 * 还没有收学员的功能，所以只回毕业学员数，不发奖励；客户端据此提示“你还没有培养出一个赛尔精英,加油”。
 */
@Opcode(CommandID.TEACHERREWARD_COMPLETE, InjectType.NONE)
export class TeacherRewardHandler implements IHandler {
  public async Handle(session: IClientSession, _head: HeadInfo, _body: Buffer): Promise<void> {
    const player = session.Player;
    if (!player) return;
    await player.SendPacket(new PacketTeacherReward(player.Data.graduationCount || 0, []));
  }
}
