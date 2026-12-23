import { ItemData } from '../../../DataBase/models/ItemData';
import { TaskData } from '../../../DataBase/models/TaskData';
import { ITaskRewardItem } from '../../../shared/config/game/TaskConfig';
/** Starter item tasks: inventory and completion are published after the same durable commit. */
export declare function CompleteItemTask(tasks: TaskData, items: ItemData, rewards: ITaskRewardItem[], taskId: 85 | 87): Promise<void>;
//# sourceMappingURL=CompleteItemTask.d.ts.map