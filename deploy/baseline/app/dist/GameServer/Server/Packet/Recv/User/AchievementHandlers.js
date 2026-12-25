'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { BroadcastService } = require('../../../../Game/Broadcast/BroadcastService');
const Achievements = require('../../../../Game/Achievement/Achievements');
const { MaterialPacket } = require('../Map/MaterialHandlers');
const { PacketEmpty } = require('../../Send/PacketEmpty');

/** 官方 RobotCoreDLL 里的命令号，重制客户端原本漏掉了。 */
const GROUP_CHECK = 9528, GROUP_GIFT = 9529;

/** action 返回回复体里的 uint 列表；抛出 AchievementError 时回错误码。 */
function handler(command, words, action) {
    class AchievementHandler {
        async Handle(session, _head, body) {
            const player = session.Player;
            if (!player) return;
            let response;
            try {
                if (body.length < words * 4) throw new Achievements.AchievementError(5001, 'Invalid achievement request');
                response = new MaterialPacket(command, await action(player, ...Array.from({ length: words }, (_, i) => body.readUInt32BE(i * 4))));
            } catch (error) {
                const known = error instanceof Achievements.AchievementError;
                if (!known) Logger.Error(`[Achievement] Command ${command} failed`, error);
                response = new PacketEmpty(command).setResult(known ? error.code : 5000);
            }
            await player.SendPacket(response);
        }
    }
    Opcode(command, InjectType.NONE)(AchievementHandler);
    return AchievementHandler;
}

/** 面板一次会连着查几十个分支：同一轮请求共用一次计算。 */
const loading = new WeakMap();
function load(player) {
    if (!loading.has(player)) {
        const state = Achievements.Load(player);
        loading.set(player, state);
        const done = () => setTimeout(() => loading.delete(player), 200).unref();
        state.then(done, done);
    }
    return loading.get(player);
}
/** 与客户端 AchieveInfo 一致的 5 个 uint：分支、成就点、数值、完成位、状态。分支 0 只问总成就点。 */
const info = (state, id) => {
    if (id === 0) return [0, state.points, 0, 0, 0];
    const branch = Achievements.BranchInfo(state, id);
    return [id, branch.points, branch.value, branch.mask, branch.status];
};

/** [3403] count, count×称号编号 */
exports.AchieveTitleListHandler = handler(CommandID.ACHIEVETITLELIST, 0, async player => {
    const titles = Achievements.TitlesOf(await Achievements.Load(player));
    return [titles.length, ...titles];
});
/** [3404] 佩戴称号，回 uid, 称号；同地图的人也会看到 */
exports.SetTitleHandler = handler(CommandID.SETTITLE, 1, async (player, title) => {
    await Achievements.WearTitle(player, title);
    await BroadcastService.Instance.BroadcastToMap(player.Data.mapID, new MaterialPacket(CommandID.SETTITLE, [player.Uid, title]), player.Uid);
    return [player.Uid, title];
});
/** [80003] 客户端只数回复的条数；所有分支一直都是激活的 */
exports.ActiveAchieveHandler = handler(CommandID.ACTIVEACHIEVE, 1, async (_player, branch) => [branch]);
/** [80004] count, count×分支编号 */
exports.AchieveListHandler = handler(CommandID.ACHIEVELIST, 0, async () => {
    const ids = Achievements.BranchIds();
    return [ids.length, ...ids];
});
/** [80005] 最近两条(分支,条目)，然后七组(完成数,总数)：总览、其他、赛尔、精灵、挑战、闯关、对抗 */
exports.AchieveCurrentHandler = handler(CommandID.ACHIEVE_CURRENT, 0, async player => {
    const view = Achievements.Overview(await load(player));
    return [...view.recent.flat(), ...view.totals.flat()];
});
/** [80006] AchieveInfo */
exports.AchieveInfoHandler = handler(CommandID.ACHIEVEINFO, 1, async (player, branch) => info(await load(player), branch));
/** [9528] count, count×(组编号, 是否已领, 五个条目的完成位) */
exports.AchieveGroupCheckHandler = handler(GROUP_CHECK, 0, async player => {
    const groups = await Achievements.Groups(player, await Achievements.Load(player));
    return [groups.length, ...groups.flatMap(group => [group.id, group.claimed ? 1 : 0, group.mask])];
});
/** [9529] 领取奖励组 */
exports.AchieveGroupGiftHandler = handler(GROUP_GIFT, 1, async (player, group) => {
    await Achievements.ClaimGroup(player, group);
    return [group];
});

/** 战斗后有新成就：弹出称号提示，并更新客户端的总成就点。 */
exports.NotifyAfterBattle = player => Achievements.CheckAfterBattle(player, async (titles, state) => {
    for (const title of titles) await player.SendPacket(new MaterialPacket(CommandID.GET_ACHIEVETITLE, [title]));
    await player.SendPacket(new MaterialPacket(CommandID.ACHIEVEINFO, info(state, 0)));
});
