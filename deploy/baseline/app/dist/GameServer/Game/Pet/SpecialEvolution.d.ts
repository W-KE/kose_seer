import type { IPetInfo } from '../../../shared/models/PetModel';
import type { PlayerInstance } from '../Player/PlayerInstance';
interface StagedPets {
    ToRow(): {
        pet_list: string;
    };
}
interface EvolutionManager {
    Player: PlayerInstance;
    PetData: {
        AcquireMutation(): Promise<() => void>;
        GetPetByCatchTime(time: number): IPetInfo | null;
        CommitPetUpdate(pet: IPetInfo, candidate: IPetInfo, persist?: (staged: StagedPets) => Promise<void>, publish?: () => void): Promise<void>;
    };
    recalculateStats(pet: IPetInfo): void;
    sendNoteUpdateProp(pets: IPetInfo[], experience: number): Promise<void>;
    sendNoteUpdateSkill(pet: IPetInfo, all: number[], active: number[], inactive: number[]): Promise<void>;
}
interface EvolutionBranch {
    petId: number;
    itemId: number;
    count: number;
}
/** Branch order and material costs come from the deployed client's CondEvolves XML. */
export declare function ResolveEvolution(petId: number, index: number): EvolutionBranch | undefined;
/** Called only by PetManager; keep its existing notification and attribute calculation methods. */
export declare function HandleEvolution(manager: EvolutionManager, catchTime: number, index: number): Promise<void>;
export {};
//# sourceMappingURL=SpecialEvolution.d.ts.map