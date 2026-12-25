'use strict';
const { ConfigLoader } = require('../../../shared/config/ConfigLoader');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { ItemSystem } = require('../Item/ItemSystem');
const { UseItem, ItemUseError } = require('../Item/UseItem');
const { CommitBalanceReward, InsufficientCoins } = require('../Reward/CommitBalanceReward');
const { PetCalculator } = require('../Pet/PetCalculator');

/** NoNo 芯片：合成、领取、装入、玩耍、充电和模拟训练。规则数值都在 nono-chips.json。 */
const rules = () => ConfigLoader.Instance.LoadJson('data/json/nono-chips.json');
const now = () => Math.floor(Date.now() / 1000);
const today = () => Math.floor((now() + 28800) / 86400); // 北京时间零点换日

const FULL = 100000, UNIT = 1000; // 能量和心情在数据库里是客户端显示值的 1000 倍
const POWERED = 1, FOLLOWING = 2; // nonoState：开机、跟随
const KIND = { FUNCTION: 1, COLOR: 2, ENERGY: 3, IQ: 4, TOY: 101 };
const TRAINING = 700004, BATTLE_EXPERIENCE = 700007, FOLLOW_CLAIM = 13;
// 这些错误码的中文提示客户端自带
const ERROR = {
    INVALID: 5001, NO_COINS: 10016, PET_MAX_LEVEL: 13021, NO_NONO: 17002, CLOSED: 17003, NO_POWER: 17004, NOT_OPENED: 17005,
    UNUSABLE: 17006, AI_TOO_LOW: 17007, NEED_SUPER: 17012, CLAIM_NEEDS_SUPER: 17015, CLAIMED: 17017, TOO_MANY: 103203, NO_ITEM: 103208,
};
const COLUMNS = {
    nonoFunctions: 'nono_functions', nonoChipClaims: 'nono_chip_claims', nonoGrowthDay: 'nono_growth_day', nonoState: 'nono_state',
    nonoColor: 'nono_color', nonoPower: 'nono_power', nonoMate: 'nono_mate', nonoIq: 'nono_iq', nonoAi: 'nono_ai', nonoChargeTime: 'nono_charge_time',
    nonoSuperEnergy: 'nono_super_energy', nonoSuperLevel: 'nono_super_level', vipLevel: 'vip_level', vipValue: 'vip_value',
};
const fail = (code, message) => { throw new ItemUseError(code, message); };

async function save(driver, player, values) {
    const fields = Object.keys(values);
    const result = await driver.execute(`UPDATE players SET ${fields.map(field => `${COLUMNS[field]} = ?`).join(', ')} WHERE user_id = ?`,
        [...fields.map(field => values[field]), player.Uid]);
    if (result.affectedRows !== 1) throw new Error('NoNo state was not saved');
}
/** 只改 NoNo 数据、不涉及道具时用：先写库，再更新内存。 */
async function commit(player, values) {
    await DatabaseManager.Instance.WithConnection(driver => save(driver, player, values));
    player.Data.PublishNoNo(values);
}
/** 同一账号的 NoNo 操作逐个执行。 */
async function exclusive(player, action) {
    const release = await player.Data.AcquireConsumableMutation();
    try {
        if (!player.Data.hasNono) fail(ERROR.NO_NONO, 'No NoNo');
        return await action(player.Data);
    } finally { release(); }
}

const Functions = data => (data.nonoFunctions || '').split(',').filter(Boolean).map(Number);
const HasFunction = (data, id) => Functions(data).includes(id);
/** 发给客户端的 160 个功能开关，第 n 位对应 700001 + n。 */
function FunctionFlags(data) {
    const flags = new Array(160).fill(false);
    for (const id of Functions(data)) flags[id - 700001] = true;
    return flags;
}

/** 下一级 AI 是 n 时，累计智慧值要达到 7n² + 93n，最高 100 级。 */
function AiLevel(iq) {
    let level = 0;
    while (level < 100 && iq >= 7 * (level + 1) ** 2 + 93 * (level + 1)) level++;
    return level;
}

/** 充电开始时间。旧数据里的 500 只是占位值，不代表在充电。 */
const chargingSince = data => data.nonoChargeTime > 1e9 ? data.nonoChargeTime : 0;
function CurrentPower(data) {
    const since = chargingSince(data);
    const gained = since ? Math.floor(Math.max(0, now() - since) / 60) * rules().projectRules.chargePowerPerMinute * UNIT : 0;
    return Math.max(data.nonoPower, Math.min(FULL, data.nonoPower + gained));
}
const stopCharging = data => ({ nonoPower: CurrentPower(data), nonoChargeTime: 0 });

/** 默认超能 NoNo 登录时会自动开机，下线前没停的充电在这时结算。 */
async function SettleOfflineCharge(player) {
    if (chargingSince(player.Data) && player.Data.nonoState & POWERED) await SetPowered(player, true);
}

/** 超能值每天自然增长，隔几天登录就补几天。 */
async function GrowSuperEnergy(player) {
    const data = player.Data, day = today();
    if (!data.hasNono || data.nonoGrowthDay >= day) return;
    const release = await data.AcquireConsumableMutation();
    try {
        const last = data.nonoGrowthDay || Math.floor((data.nonoBirth + 28800) / 86400);
        const values = { nonoGrowthDay: day };
        if (data.superNono) {
            const { energyPerDay, levelEnergy } = rules().superGrowth;
            const energy = (data.nonoSuperEnergy || 0) + Math.max(0, day - last) * energyPerDay;
            const level = Math.max(data.nonoSuperLevel, levelEnergy.filter(need => energy >= need).length);
            Object.assign(values, { nonoSuperEnergy: energy, vipValue: energy, nonoSuperLevel: level, vipLevel: Math.max(data.vipLevel, level) });
        }
        await commit(player, values);
    } finally { release(); }
}

function addItem(items, itemId) {
    const stock = items.find(item => item.itemId === itemId);
    if ((stock?.count || 0) >= ItemSystem.GetMaxStack(itemId)) fail(ERROR.TOO_MANY, 'Chip stack is full');
    if (stock) stock.count++; else items.push({ itemId, count: 1, expireTime: 0x057E40 });
}
/** 在一个事务里改背包、赛尔豆和 NoNo 数据。change 直接修改背包副本。 */
async function commitItems(player, coins, change, values) {
    const inventory = player.ItemManager.ItemData;
    try {
        await CommitBalanceReward(player, {}, async driver => {
            const staged = inventory.ItemList.map(item => ({ ...item }));
            change(staged);
            const items = staged.filter(item => item.count > 0);
            const saved = await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?', [JSON.stringify(items), player.Uid]);
            if (saved.affectedRows !== 1) throw new Error('Chip was not saved');
            if (values) await save(driver, player, values);
            return () => { inventory.ItemList = items; if (values) player.Data.PublishNoNo(values); };
        }, { coins });
    } catch (error) {
        if (error instanceof InsufficientCoins) fail(ERROR.NO_COINS, 'Not enough coins');
        throw error;
    }
}

/** 合成芯片。配方不对返回 null：客户端照样扣模板钱，所以这里也只扣钱，材料退回。 */
function Mix(player, template, materials) {
    return exclusive(player, async () => {
        const { templateCoins, recipes } = rules(), coins = templateCoins[template];
        if (!coins || !materials.length || materials.length > 3 || new Set(materials.map(([id]) => id)).size !== materials.length ||
            materials.some(([, count]) => count !== 1)) fail(ERROR.INVALID, 'Invalid mixture');
        const ids = materials.map(([id]) => id);
        const recipe = recipes.find(entry => entry.template === template && entry.materials.length === ids.length && entry.materials.every(id => ids.includes(id)));
        await commitItems(player, coins, items => {
            for (const id of ids) {
                const stock = items.find(item => item.itemId === id);
                if (!stock || stock.count < 1) fail(ERROR.NO_ITEM, 'Material missing: ' + id);
                if (recipe) stock.count--;
            }
            if (recipe) addItem(items, recipe.chip);
        });
        return recipe ? recipe.chip : null;
    });
}

/** 领取芯片，每种一次。肖恩送的跟随芯片重复领时不再发，但仍回成功，免得任务 96 卡住。 */
function Claim(player, index) {
    return exclusive(player, async data => {
        const chip = rules().claims[index], bit = 1 << (index - 1);
        if (!chip) fail(ERROR.INVALID, 'Unknown chip claim');
        if (index !== FOLLOW_CLAIM && !data.superNono) fail(ERROR.CLAIM_NEEDS_SUPER, 'Super NoNo required');
        if ((data.nonoChipClaims || 0) & bit) {
            if (index === FOLLOW_CLAIM) return chip;
            fail(ERROR.CLAIMED, 'Chip already claimed');
        }
        await commitItems(player, 0, items => addItem(items, chip), { nonoChipClaims: (data.nonoChipClaims || 0) | bit });
        return chip;
    });
}

function requirePowered(data) { if (!(data.nonoState & POWERED)) fail(ERROR.CLOSED, 'NoNo is switched off'); }

/** 给 NoNo 用一枚芯片。超能 NoNo 不看 AI，也不耗能量。 */
function UseChip(player, itemId) {
    return exclusive(player, async data => {
        const chip = GameConfig.GetItemById(itemId), kind = Number(chip?.ItemKind);
        const usable = itemId >= 700001 && itemId < 700500 && [KIND.FUNCTION, KIND.COLOR, KIND.ENERGY, KIND.IQ].includes(kind);
        if (!usable || (kind === KIND.FUNCTION && HasFunction(data, itemId))) fail(ERROR.UNUSABLE, 'Chip cannot be used');
        requirePowered(data);
        const values = { nonoPower: data.nonoPower, nonoMate: data.nonoMate };
        if (data.superNono) {
            if (Number(chip.NeedVipLv || 0) > data.nonoSuperLevel) fail(ERROR.NEED_SUPER, 'Super level too low');
        } else {
            if (Number(chip.VipOnly)) fail(ERROR.NEED_SUPER, 'Super NoNo required');
            if (data.nonoAi < Number(chip.UseAI || 0)) fail(ERROR.AI_TOO_LOW, 'AI too low');
            values.nonoPower -= Number(chip.UsePower || 0) * UNIT;
            if (values.nonoPower < 0) fail(ERROR.NO_POWER, 'Not enough power');
        }
        if (kind === KIND.FUNCTION) values.nonoFunctions = [...Functions(data), itemId].join(',');
        if (kind === KIND.COLOR) values.nonoColor = Number(chip.Color) || 1; // 0 在别处表示“没有颜色”，纯黑存成 1
        if (kind === KIND.ENERGY) {
            values.nonoPower = Math.min(FULL, values.nonoPower + Number(chip.AddPower) * UNIT);
            values.nonoMate = Math.min(FULL, values.nonoMate + Number(chip.AddCloseness) * UNIT);
        }
        if (kind === KIND.IQ) {
            if (data.nonoAi >= 100) fail(ERROR.UNUSABLE, 'AI is at the maximum');
            values.nonoIq = data.nonoIq + Number(chip.AddIQ);
            values.nonoAi = Math.max(data.nonoAi, AiLevel(values.nonoIq));
        }
        await UseItem(player, itemId, commitUse => commitUse(driver => save(driver, player, values), () => player.Data.PublishNoNo(values)));
        return { color: values.nonoColor };
    });
}

/** 玩具可以反复用，只涨心情。 */
function Play(player, itemId) {
    return exclusive(player, async data => {
        const toy = GameConfig.GetItemById(itemId);
        if (Number(toy?.ItemKind) !== KIND.TOY) fail(ERROR.UNUSABLE, 'Not a toy');
        if (!player.ItemManager.ItemData.ItemList.some(item => item.itemId === itemId && item.count > 0)) fail(ERROR.NO_ITEM, 'Toy missing');
        requirePowered(data);
        if (Number(toy.VipOnly) && !data.superNono) fail(ERROR.NEED_SUPER, 'Super NoNo required');
        const nonoPower = data.superNono ? data.nonoPower : data.nonoPower - Number(toy.UsePower || 0) * UNIT;
        if (nonoPower < 0) fail(ERROR.NO_POWER, 'Not enough power');
        await commit(player, { nonoPower, nonoMate: Math.min(FULL, data.nonoMate + Number(toy.AddCloseness) * UNIT) });
    });
}

/** 充电时 NoNo 关机，停止充电或开机时结算。 */
const SetCharging = (player, on) => exclusive(player, async data => {
    if (on && chargingSince(data)) return;
    await commit(player, on ? { nonoChargeTime: now(), nonoState: data.nonoState & ~POWERED } : stopCharging(data));
});
const SetPowered = (player, on) => exclusive(player, async data => {
    await commit(player, on ? { ...stopCharging(data), nonoState: data.nonoState | POWERED } : { nonoState: data.nonoState & ~POWERED });
});
const FillMate = player => exclusive(player, () => commit(player, { nonoMate: FULL }));

const training = player => player.PetManager.PetData.PetList.filter(pet => Number(pet.course) > 0);
const TrainingList = player => training(player).map(pet => {
    const left = Math.max(0, pet.courseEndTime - now());
    return { done: left === 0, catchTime: pet.catchTime, petId: pet.petId, left, course: pet.course };
});
const trainingSlots = data => !data.superNono ? 1 : data.nonoSuperLevel >= 5 ? 3 : 2;

/** 精灵离开背包去训练，满约定天数才有经验。 */
function StartTraining(player, catchTime, days) {
    return exclusive(player, async data => {
        const { bonusPercentByDays, powerPerDay } = rules().training, pets = player.PetManager.PetData;
        if (bonusPercentByDays[days] === undefined) fail(ERROR.INVALID, 'Unknown course');
        if (!HasFunction(data, TRAINING)) fail(ERROR.NOT_OPENED, 'Training is not opened');
        requirePowered(data);
        const nonoPower = data.superNono ? data.nonoPower : data.nonoPower - days * powerPerDay * UNIT;
        if (nonoPower < 0) fail(ERROR.NO_POWER, 'Not enough power');
        const idle = player.BattleManager.BeginOutOfBattleRecovery();
        if (!idle) fail(ERROR.INVALID, 'In battle');
        const release = await pets.AcquireMutation();
        try {
            const pet = pets.GetPetByCatchTime(catchTime);
            if (!pet || pet.isReleased || Number(pet.course) > 0 || training(player).length >= trainingSlots(data)) fail(ERROR.INVALID, 'Pet cannot train');
            if (pet.level >= 100) fail(ERROR.PET_MAX_LEVEL, 'Pet is at the maximum level');
            const candidate = { ...pet, course: days, courseEndTime: now() + days * 86400, isInBag: false, isDefault: false, isRoomShow: false };
            const heir = pet.isDefault ? pets.GetPetsInBag().find(other => other !== pet) : undefined;
            const planned = pets.PetList.map(other => other === pet ? candidate : other === heir ? { ...other, isDefault: true } : other);
            await pets.CommitPetUpdate(pet, candidate, () => DatabaseManager.Instance.Transaction(async driver => {
                const saved = await driver.execute('UPDATE player_pets SET pet_list = ? WHERE owner_id = ?', [JSON.stringify(planned), player.Uid]);
                if (saved.affectedRows !== 1) throw new Error('Training was not saved');
                await save(driver, player, { nonoPower });
            }), () => { if (heir) heir.isDefault = true; });
            data.PublishNoNo({ nonoPower });
            return candidate;
        } finally { release(); idle.release(); }
    });
}

/** 结束训练，返回得到的经验；没练满天数为 0。精灵留在仓库。 */
function EndTraining(player, catchTime) {
    return exclusive(player, async () => {
        const pets = player.PetManager.PetData, pet = pets.GetPetByCatchTime(catchTime);
        if (!pet || !(Number(pet.course) > 0)) fail(ERROR.INVALID, 'Pet is not training');
        const clear = candidate => Object.assign(candidate, { course: 0, courseEndTime: 0 });
        if (now() < pet.courseEndTime) {
            const release = await pets.AcquireMutation();
            try { await pets.CommitPetUpdate(pet, clear({ ...pet })); } finally { release(); }
            return 0;
        }
        const { training: { bonusPercentByDays }, projectRules } = rules();
        const perDay = PetCalculator.ExpForNextLevel(pet.level, pet.petId) * projectRules.trainingLevelsPerDay;
        const experience = Math.floor(perDay * pet.course * (100 + bonusPercentByDays[pet.course]) / 100);
        await player.PetManager.HandleAddPetExpByCatchTime(catchTime, experience, undefined, undefined, clear);
        return experience;
    });
}

/** 经验加成芯片：NoNo 开机跟随时，战斗经验的倍率。 */
function BattleExperienceScale(data) {
    const active = (data.nonoState & POWERED) && (data.nonoState & FOLLOWING) && HasFunction(data, BATTLE_EXPERIENCE);
    return active ? 1 + rules().projectRules.battleExperiencePercent / 100 : 1;
}

module.exports = {
    FunctionFlags, AiLevel, CurrentPower, GrowSuperEnergy, SettleOfflineCharge, Mix, Claim, UseChip, Play, SetCharging, SetPowered, FillMate,
    TrainingList, StartTraining, EndTraining, BattleExperienceScale,
};
