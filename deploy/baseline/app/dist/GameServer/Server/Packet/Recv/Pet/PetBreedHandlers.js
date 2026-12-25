'use strict';
const { Opcode, InjectType } = require('../../../../../shared/decorators/Opcode');
const { CommandID } = require('../../../../../shared/protocol/CommandID');
const { BaseProto } = require('../../../../../shared/proto/base/BaseProto');
const { Logger } = require('../../../../../shared/utils/Logger');
const { PacketEmpty } = require('../../Send/PacketEmpty');
const { ItemUseError } = require('../../../../Game/Item/UseItem');
const Breeding = require('../../../../Game/Pet/Breeding');

class PacketWords extends BaseProto {
    constructor(command, values) { super(command); this.values = values; }
    serialize() {
        const body = Buffer.alloc(this.values.length * 4);
        this.values.forEach((value, index) => body.writeUInt32BE(value, index * 4));
        return body;
    }
}

/** 请求体是 words 个 uint；action 返回回复体里的 uint 列表，不返回则回空包。 */
function handler(command, words, action) {
    class PetBreedHandler {
        async Handle(session, _head, body) {
            const player = session.Player;
            if (!player) return;
            let response;
            try {
                if (body.length !== words * 4) throw new Breeding.BreedingError(5001, 'Invalid breeding request');
                const reply = await action(player, ...Array.from({ length: words }, (_, index) => body.readUInt32BE(index * 4)));
                response = reply ? new PacketWords(command, reply) : new PacketEmpty(command);
            } catch (error) {
                const known = error instanceof Breeding.BreedingError || error instanceof ItemUseError;
                if (!known) Logger.Error(`[PetBreed] Command ${command} failed`, error);
                response = new PacketEmpty(command).setResult(known ? error.code : 5000);
            }
            await player.SendPacket(response);
        }
    }
    Opcode(command, InjectType.NONE)(PetBreedHandler);
    return PetBreedHandler;
}
const petReply = pet => [pet.petId, pet.catchTime];

/** [2364] 雄性 catchTime → 背包里能配对的雌性 */
exports.GetBreedPetHandler = handler(CommandID.GET_BREED_PET, 1, async (player, male) => {
    const mates = Breeding.GetMates(player, male);
    return [mates.length, ...mates];
});

/** [2365] breedState, breedLeft, cooldown, 雄(catchTime,id), 雌(catchTime,id), hatchState, hatchLeft, eggId, intimacy */
exports.GetBreedInfoHandler = handler(CommandID.GET_BREED_INFO, 0, async player => {
    const info = await Breeding.GetInfo(player);
    return [0, 0, info.cooldown, 0, 0, 0, 0, info.hatchState, info.hatchLeft, info.eggId, info.intimacy];
});

/** [2367] count, count×(ownerId, eggCatchTime, eggId) */
exports.GetEggListHandler = handler(CommandID.GET_EGG_LIST, 0, async player => {
    const eggs = await Breeding.GetEggs(player);
    return [eggs.length, ...eggs.flatMap(egg => [egg.sourceId, egg.catchTime, egg.eggId])];
});

/** [2368] ownerId, eggCatchTime */
exports.StartHatchHandler = handler(CommandID.START_HATCH, 2, (player, sourceId, catchTime) => Breeding.StartHatch(player, sourceId, catchTime));

/** [2369] 照顾方式 1-4 → 亲密度 1-5 */
exports.EffectHatchHandler = handler(CommandID.EFFECT_HATCH, 1, async (player, action) => [await Breeding.Care(player, action)]);

/** [2370] 领取孵好的精灵 → petId, catchTime */
exports.GetHatchPetHandler = handler(CommandID.GET_HATCH_PET, 0, async player => petReply(await Breeding.TakeHatched(player)));

/** [2374] 雄性 catchTime, 雌性 catchTime */
exports.StartBreedHandler = handler(CommandID.START_BREED, 2, (player, male, female) => Breeding.StartBreeding(player, male, female));

/** [2375] ownerId, eggCatchTime：用极速孵化剂孵化还没开始孵的蛋 */
exports.QuickHatchEggHandler = handler(CommandID.START_USE_ITEM_HATCH, 2,
    async (player, sourceId, catchTime) => petReply(await Breeding.QuickHatch(player, { sourceId, catchTime })));

/** [9755] 用极速孵化剂让正在孵化的蛋立刻完成 */
exports.QuickHatchCurrentHandler = handler(CommandID.QUICKBREED_AFTER_STARTBREED, 0, async player => petReply(await Breeding.QuickHatch(player)));
