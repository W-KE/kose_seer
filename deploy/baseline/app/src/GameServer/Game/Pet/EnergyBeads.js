'use strict';
const { GameConfig } = require('../../../shared/config/game/GameConfig');

/**
 * 能量珠：喂给精灵后，在接下来若干场 PvE 战斗里提高一项能力。
 * 与特性共用 pet.effectList，靠 itemId 区分（特性是 1006..1045，能量珠是 300030 起的物品编号）。
 * 客户端把 effectList[0] 当特性显示，所以能量珠始终排在特性后面。
 */
const FIRST_ITEM_ID = 300000;
const EID_STAT = 26, EID_CRIT = 30;
// Args 第一项：1防御 2特防 3攻击 4特攻 5速度
const STATS = [null, 'defence', 'spDef', 'attack', 'spAtk', 'speed'];

const IsBead = effect => Number(effect?.itemId) >= FIRST_ITEM_ID;

function definitionByIndex(index) {
    const effects = GameConfig.GetSkillEffectsConfig()?.NewSe?.NewSeIdx || [];
    return effects.find(effect => Number(effect.Idx) === index && Number(effect.Stat) === 2 && effect.ItemId);
}

/** 只有配置里写明了数值的能量珠才能使用，其余返回 null。 */
function GetBead(itemId) {
    const item = GameConfig.GetItemById(itemId);
    const effect = Number(item?.NewSeIdx) > 0 ? definitionByIndex(Number(item.NewSeIdx)) : undefined;
    const eid = Number(effect?.Eid), times = Number(effect?.Times);
    if (!effect || ![EID_STAT, EID_CRIT].includes(eid) || !Number.isInteger(times) || times < 1) return null;
    return {
        petClasses: item.LimitPetClass ? String(item.LimitPetClass).trim().split(/\s+/).map(Number) : null,
        effect: { itemId: Number(effect.ItemId), status: 2, leftCount: times, effectID: Number(effect.Idx), args: String(effect.Args).trim() },
    };
}

/** 效果种类：同一项能力的能量珠互相替换，不叠加。 */
function slot(effect) {
    const definition = definitionByIndex(Number(effect.effectID));
    return Number(definition?.Eid) === EID_CRIT ? 'crit' : STATS[Number(String(effect.args).split(' ')[0])];
}

function WithBead(effectList, bead) {
    const list = effectList || [];
    return [...list.filter(effect => !IsBead(effect) || slot(effect) !== slot(bead.effect)), { ...bead.effect }];
}

/** 战斗结束后各能量珠少一场，用完的移除。没有能量珠时返回 null。 */
function AfterBattle(effectList) {
    if (!effectList?.some(IsBead)) return null;
    return effectList.map(effect => IsBead(effect) ? { ...effect, leftCount: effect.leftCount - 1 } : effect)
        .filter(effect => !IsBead(effect) || effect.leftCount > 0);
}

/** 把能量珠加成写进战斗精灵；换精灵时重复调用会先清掉上一只的暴击加成。 */
function ApplyToBattlePet(battlePet, pet) {
    battlePet.beadCritRate = 0;
    for (const effect of (pet.effectList || []).filter(IsBead)) {
        const [first, amount] = String(effect.args).split(' ').map(Number);
        const kind = slot(effect);
        if (kind === 'crit') battlePet.beadCritRate += first;
        else if (kind && amount > 0) battlePet[kind] += amount;
    }
}

module.exports = { IsBead, GetBead, WithBead, AfterBattle, ApplyToBattlePet };
