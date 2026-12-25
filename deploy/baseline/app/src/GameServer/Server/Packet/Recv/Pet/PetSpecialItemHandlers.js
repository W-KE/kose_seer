'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { BaseProto } = require('../../../../../shared/proto/base/BaseProto');
const { GameConfig } = require('../../../../../shared/config/game/GameConfig');
const { Logger } = require('../../../../../shared/utils/Logger');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { UseItem, ItemUseError } = require('../../../../Game/Item/UseItem');
const { PetCalculator } = require('../../../../Game/Pet/PetCalculator');
const { GetBead, WithBead } = require('../../../../Game/Pet/EnergyBeads');

const NATURE_ITEM = 300136, NATURE_COUNT = 25;

/** 对背包里的一只精灵使用道具：扣道具和改精灵在同一个事务里。 */
async function useOnPet(player, itemId, catchTime, change) {
    const recovery = player.BattleManager.BeginOutOfBattleRecovery();
    if (!recovery) throw new ItemUseError(5001, 'Pet item needs an idle player');
    try {
        const pets = player.PetManager.PetData;
        await UseItem(player, itemId, async commit => {
            const release = await pets.AcquireMutation();
            try {
                const pet = pets.GetPetByCatchTime(catchTime);
                if (!recovery.isCurrent() || !pet?.isInBag || Number(pet.course) > 0) throw new ItemUseError(5001, 'Pet unavailable');
                const candidate = JSON.parse(JSON.stringify(pet));
                change(candidate);
                await pets.CommitPetUpdate(pet, candidate, staged => commit(async driver => {
                    const saved = await driver.execute('UPDATE player_pets SET pet_list = ? WHERE owner_id = ?',
                        [staged.ToRow().pet_list, player.Uid]);
                    if (saved.affectedRows !== 1) throw new Error('Pet item was not saved');
                }));
            } finally { release(); }
        });
    } finally { recovery.release(); }
}

function handler(command, length, action) {
    class PetItemHandler {
        async Handle(session, _head, body) {
            const player = session.Player;
            if (!player) return;
            let response;
            try {
                if (body.length !== length) throw new ItemUseError(5001, 'Invalid pet item request');
                response = await action(player, body);
            } catch (error) {
                if (!(error instanceof ItemUseError)) Logger.Error(`[PetItem] Command ${command} failed`, error);
                response = new PacketEmpty(command).setResult(error instanceof ItemUseError ? error.code : 5000);
            }
            await player.SendPacket(response);
        }
    }
    Opcode(command, InjectType.NONE)(PetItemHandler);
    return PetItemHandler;
}

class PacketSpecialMedicine extends BaseProto {
    constructor(catchTime, effect) { super(CommandID.EAT_SPECIAL_MEDICINE); this.catchTime = catchTime; this.effect = effect; }
    serialize() {
        const body = Buffer.alloc(7);
        body.writeUInt32BE(this.catchTime, 0);
        body.writeUInt16BE(this.effect.effectID, 4);
        body.writeInt8(this.effect.leftCount, 6);
        return body;
    }
}

/** [2343] catchTime, nature, 1 —— 全能性格转化剂：直接改成选定的性格。 */
exports.PetResetNatureHandler = handler(CommandID.PET_RESET_NATURE, 12, async (player, body) => {
    const nature = body.readUInt32BE(4);
    if (nature >= NATURE_COUNT) throw new ItemUseError(5001, 'Unknown nature');
    await useOnPet(player, NATURE_ITEM, body.readUInt32BE(0), pet => {
        if (pet.nature === nature) throw new ItemUseError(5001, 'Nature is unchanged');
        const hp = pet.hp;
        pet.nature = nature;
        PetCalculator.UpdatePetStats(pet);
        pet.hp = Math.min(hp, pet.maxHp);
    });
    return new PacketEmpty(CommandID.PET_RESET_NATURE);
});

/** [2610] catchTime, itemId —— 喂能量珠。配置里没有数值的药剂直接拒绝，不扣道具。 */
exports.EatSpecialMedicineHandler = handler(CommandID.EAT_SPECIAL_MEDICINE, 8, async (player, body) => {
    const catchTime = body.readUInt32BE(0), itemId = body.readUInt32BE(4);
    const bead = GetBead(itemId);
    if (!bead) throw new ItemUseError(5001, `Medicine ${itemId} has no configured effect`);
    await useOnPet(player, itemId, catchTime, pet => {
        if (bead.petClasses && !bead.petClasses.includes(Number(GameConfig.GetPetById(pet.petId)?.PetClass)))
            throw new ItemUseError(5001, 'Medicine does not fit this pet');
        pet.effectList = WithBead(pet.effectList, bead);
        pet.effectCount = pet.effectList.length;
    });
    return new PacketSpecialMedicine(catchTime, bead.effect);
});
