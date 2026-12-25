'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { Logger } = require('../../../../../shared/utils/Logger');
const { TaskConfig } = require('../../../../../shared/config/game/TaskConfig');
const { SaveAbandonedTask } = require('../../../../Game/Task/SaveTaskState');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { MaterialPacket } = require('../Map/MaterialHandlers');

/** [2205] taskId —— 放弃进行中的普通任务，清掉进度，之后可以重新接取。 */
class DeleteTaskHandler {
    async Handle(session, _head, body) {
        const player = session.Player;
        if (!player) return;
        const taskId = body.length === 4 ? body.readUInt32BE(0) : 0;
        const config = TaskConfig.Instance.GetTask(taskId);
        const tasks = player.TaskManager.TaskData;
        let result = 5001;
        if (config && config.type !== 'daily' && tasks.IsTaskAccepted(taskId) && !tasks.IsTaskCompleted(taskId)) {
            try {
                await SaveAbandonedTask(tasks, taskId);
                result = 0;
            } catch (error) {
                Logger.Error(`[DeleteTask] Task ${taskId} was not abandoned`, error);
                result = 5000;
            }
        }
        await player.SendPacket(result ? new PacketEmpty(CommandID.DELETE_TASK).setResult(result)
            : new MaterialPacket(CommandID.DELETE_TASK, [taskId]));
    }
}
Opcode(CommandID.DELETE_TASK, InjectType.NONE)(DeleteTaskHandler);
exports.DeleteTaskHandler = DeleteTaskHandler;
