import { TaskData } from '../../../DataBase/models/TaskData';
import { PetData } from '../../../DataBase/models/PetData';
/** Task 86 has exactly one chosen pet and no other rewards. Stage without
 * touching proxied live data; publish only after both durable writes commit. */
export declare function CompleteStarterTask(tasks: TaskData, pets: PetData, petId: number, catchTime: number): Promise<void>;
//# sourceMappingURL=CompleteStarterTask.d.ts.map