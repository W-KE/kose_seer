'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { BaseProto } = require('../../../../../shared/proto/base/BaseProto');
const { Logger } = require('../../../../../shared/utils/Logger');
const { DatabaseManager } = require('../../../../../DataBase/DatabaseManager');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { PacketPetRoomList } = require('../../Send/Pet/PacketPetRoomList');
const { GetPetSkillPP } = require('../../../../Game/Pet/PetPP');

/**
 * 放生与找回。放生的精灵不删除，只打上 isReleased 标记并移出仓库列表，随时可以免费找回。
 */
async function setReleased(player, catchTime, petId, released) {
    const pets = player.PetManager.PetData;
    const release = await pets.AcquireMutation();
    try {
        const pet = pets.GetPetByCatchTime(catchTime);
        if (!pet || pet.isInBag || Number(pet.course) > 0 || !!pet.isReleased === released ||
            (petId !== undefined && pet.petId !== petId)) return false;
        await pets.CommitPetUpdate(pet, { ...pet, isReleased: released, isRoomShow: false });
        return true;
    } finally { release(); }
}

function handler(command, handle) {
    class RoweiHandler {
        async Handle(session, _head, body) {
            const player = session.Player;
            if (!player) return;
            let response;
            try { response = await handle(player, body); }
            catch (error) {
                Logger.Error(`[PetRowei] Command ${command} failed`, error);
                response = new PacketEmpty(command).setResult(5000);
            }
            await player.SendPacket(response);
        }
    }
    Opcode(command, InjectType.NONE)(RoweiHandler);
    return RoweiHandler;
}
const reply = (command, ok) => new PacketEmpty(command).setResult(ok ? 0 : 5001);

exports.PetRoweiListHandler = handler(CommandID.PET_ROWEI_LIST, async player => new PacketPetRoomList(
    player.PetManager.PetData.PetList.filter(pet => pet.isReleased).sort((a, b) => a.catchTime - b.catchTime)
        .map(pet => ({ id: pet.petId, catchTime: pet.catchTime, skinID: pet.skinId || 0 })), CommandID.PET_ROWEI_LIST));

exports.PetRoweiHandler = handler(CommandID.PET_ROWEI, async (player, body) => reply(CommandID.PET_ROWEI,
    body.length === 8 && await setReleased(player, body.readUInt32BE(4), body.readUInt32BE(0), true)));

exports.PetRetrieveHandler = handler(CommandID.PET_RETRIEVE, async (player, body) => reply(CommandID.PET_RETRIEVE,
    body.length === 4 && await setReleased(player, body.readUInt32BE(0), undefined, false)));

class PacketRoomPetInfo extends BaseProto {
    constructor(ownerId, pet) { super(CommandID.PET_ROOM_INFO); this.ownerId = ownerId; this.pet = pet; }
    serialize() {
        const pet = this.pet, skills = pet.skillArray.filter(id => id > 0).slice(0, 4), effects = pet.effectList || [];
        const words = [this.ownerId, pet.catchTime, pet.petId, pet.nature, pet.level, pet.maxHp, pet.atk, pet.def, pet.spAtk, pet.spDef,
            pet.speed, skills.length, ...skills.flatMap(id => [id, GetPetSkillPP(pet, id)]),
            pet.evHp, pet.evAtk, pet.evDef, pet.evSpAtk, pet.evSpDef, pet.evSpeed];
        const body = Buffer.alloc(words.length * 4 + 2 + effects.length * 24);
        words.forEach((value, index) => body.writeUInt32BE(value, index * 4));
        let offset = words.length * 4;
        body.writeUInt16BE(effects.length, offset);
        offset += 2;
        for (const effect of effects) {
            const args = String(effect.args || '').split(' ').map(value => Number(value) & 0xff);
            body.writeUInt32BE(effect.itemId || 0, offset);
            body[offset + 4] = effect.status || 2;
            body[offset + 5] = effect.leftCount & 0xff;
            body.writeUInt16BE(effect.effectID || 0, offset + 6);
            body[offset + 8] = args[0] || 0;
            body[offset + 10] = args[1] || 0;
            offset += 24;
        }
        return body;
    }
}

/** [2325] ownerId, catchTime —— 小屋展示/个人资料里点精灵看详情。 */
exports.PetRoomInfoHandler = handler(CommandID.PET_ROOM_INFO, async (player, body) => {
    if (body.length !== 8) return reply(CommandID.PET_ROOM_INFO, false);
    const ownerId = body.readUInt32BE(0), catchTime = body.readUInt32BE(4);
    let pets = player.PetManager.PetData.PetList;
    if (ownerId !== player.Uid) {
        const [row] = await DatabaseManager.Instance.Query('SELECT pet_list FROM player_pets WHERE owner_id = ?', [ownerId]);
        pets = row ? JSON.parse(row.pet_list) : [];
    }
    const pet = pets.find(entry => entry.catchTime === catchTime && !entry.isReleased);
    return pet ? new PacketRoomPetInfo(ownerId, pet) : reply(CommandID.PET_ROOM_INFO, false);
});
