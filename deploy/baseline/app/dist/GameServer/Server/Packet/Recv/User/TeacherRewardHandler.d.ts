import { IClientSession, IHandler } from '../../IHandler';
import { HeadInfo } from '../../../../../shared/protocol';
/**
 * [CMD: 3008 TEACHERREWARD_COMPLETE] 通过考核后，在总教官雷蒙处选“我是来领取奖励的”
 * 还没有收学员的功能，所以只回毕业学员数，不发奖励；客户端据此提示“你还没有培养出一个赛尔精英,加油”。
 */
export declare class TeacherRewardHandler implements IHandler {
    Handle(session: IClientSession, _head: HeadInfo, _body: Buffer): Promise<void>;
}
//# sourceMappingURL=TeacherRewardHandler.d.ts.map