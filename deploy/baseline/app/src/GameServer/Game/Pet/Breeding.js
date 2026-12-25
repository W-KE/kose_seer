'use strict';
const { randomInt } = require('node:crypto');
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { ConfigLoader } = require('../../../shared/config/ConfigLoader');
const { createDefaultPetInfo } = require('../../../shared/models/PetModel');
const { Logger } = require('../../../shared/utils/Logger');
const { CommitBalanceReward, InsufficientCoins } = require('../Reward/CommitBalanceReward');
const { PetEventType, PetObtainSource } = require('../Event/EventTypes');
const { UseItem } = require('../Item/UseItem');
const { PetCalculator } = require('./PetCalculator');
const { ReconcilePetPP } = require('./PetPP');
const { SptSystem } = require('./SptSystem');

const POD = 500655, HATCH_AGENT = 400082, CARE_ACTIONS = 4;
/** 面板状态：0 选蛋，1 孵化中，2 可以领取。 */
const HatchState = { IDLE: 0, HATCHING: 1, READY: 2 };

class BreedingError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}

const now = () => Math.floor(Date.now() / 1000);
const settings = () => ConfigLoader.Instance.LoadJson('data/json/breeding.json');
const eggConfig = eggId => {
    const egg = settings().eggs.find(entry => entry.id === eggId);
    if (!egg) throw new Error(`Unknown egg ${eggId}`);
    return egg;
};
const careCount = mask => [0, 1, 2, 3].filter(bit => mask & (1 << bit)).length;

async function transaction(run) {
    return DatabaseManager.Instance.WithConnection(async driver => {
        await driver.beginTransaction();
        let committed = false;
        try {
            const publish = await run(driver);
            await driver.commit();
            committed = true;
            return publish?.();
        } catch (error) {
            if (!committed) await driver.rollback();
            throw error;
        }
    });
}

async function readPod(driver, uid) {
    const mysql = DatabaseManager.Instance.DatabaseType === 'mysql';
    await driver.execute(`INSERT ${mysql ? 'IGNORE' : 'OR IGNORE'} INTO player_breeding (owner_id) VALUES (?)`, [uid]);
    const [row] = await driver.query(`SELECT * FROM player_breeding WHERE owner_id = ?${mysql ? ' FOR UPDATE' : ''}`, [uid]);
    return { cooldownUntil: Number(row.cooldown_until), egg: row.hatch_egg, readyAt: Number(row.ready_at), care: row.care_mask };
}

/** 放一颗蛋进孵蛋器；同一秒得到多颗时顺延，保证编号不重复。 */
async function AddEgg(driver, uid, eggId) {
    eggConfig(eggId);
    const [last] = await driver.query('SELECT MAX(catch_time) AS latest FROM player_eggs WHERE owner_id = ? AND source_id = ?', [uid, uid]);
    const catchTime = Math.max(now(), Number(last?.latest || 0) + 1);
    await driver.execute('INSERT INTO player_eggs (owner_id, source_id, catch_time, egg_id) VALUES (?, ?, ?, ?)', [uid, uid, catchTime, eggId]);
}

const takeEgg = async (driver, uid, sourceId, catchTime) => {
    const key = [uid, sourceId, catchTime];
    const [egg] = await driver.query('SELECT egg_id FROM player_eggs WHERE owner_id = ? AND source_id = ? AND catch_time = ?', key);
    if (!egg) throw new BreedingError(5001, 'Egg not found');
    const removed = await driver.execute('DELETE FROM player_eggs WHERE owner_id = ? AND source_id = ? AND catch_time = ?', key);
    if (removed.affectedRows !== 1) throw new BreedingError(5001, 'Egg already used');
    return egg.egg_id;
};

const clearHatch = async (driver, uid) => {
    const cleared = await driver.execute('UPDATE player_breeding SET hatch_egg = 0, ready_at = 0, care_mask = 0 WHERE owner_id = ? AND hatch_egg <> 0', [uid]);
    if (cleared.affectedRows !== 1) throw new BreedingError(5001, 'Nothing is hatching');
};

async function GetInfo(player) {
    const pod = await DatabaseManager.Instance.WithConnection(driver => readPod(driver, player.Uid));
    const left = Math.max(0, pod.readyAt - now());
    return {
        cooldown: Math.max(0, pod.cooldownUntil - now()),
        hatchState: !pod.egg ? HatchState.IDLE : left ? HatchState.HATCHING : HatchState.READY,
        hatchLeft: pod.egg ? left : 0, eggId: pod.egg, intimacy: 1 + careCount(pod.care),
    };
}

async function GetEggs(player) {
    const rows = await DatabaseManager.Instance.Query(
        'SELECT source_id, catch_time, egg_id FROM player_eggs WHERE owner_id = ? ORDER BY catch_time', [player.Uid]);
    return rows.map(row => ({ sourceId: row.source_id, catchTime: Number(row.catch_time), eggId: row.egg_id }));
}

const canBreed = pet => Boolean(pet?.isInBag) && pet.level >= settings().minLevel;

/** 背包里能和这只雄性配对的雌性。没有就是空列表，由客户端提示。 */
function GetMates(player, maleCatchTime) {
    const pets = player.PetManager.PetData, male = pets.GetPetByCatchTime(maleCatchTime);
    if (!canBreed(male)) return [];
    const females = settings().eggs.filter(egg => egg.male === male.petId).map(egg => egg.female);
    return pets.PetList.filter(pet => canBreed(pet) && females.includes(pet.petId)).map(pet => pet.catchTime);
}

/** 扣赛尔豆、进入冷却、得到精灵蛋在同一个事务里。父母不会消失。 */
async function StartBreeding(player, maleCatchTime, femaleCatchTime) {
    const { cost, cooldownHours, eggs } = settings();
    try {
        await CommitBalanceReward(player, {}, async driver => {
            const pets = player.PetManager.PetData;
            const male = pets.GetPetByCatchTime(maleCatchTime), female = pets.GetPetByCatchTime(femaleCatchTime);
            const egg = canBreed(male) && canBreed(female) && eggs.find(entry => entry.male === male.petId && entry.female === female.petId);
            if (!egg) throw new BreedingError(5001, 'These pets cannot breed');
            const pod = await readPod(driver, player.Uid);
            if (pod.cooldownUntil > now()) throw new BreedingError(5001, 'The pod is still recovering');
            await driver.execute('UPDATE player_breeding SET cooldown_until = ? WHERE owner_id = ?', [now() + cooldownHours * 3600, player.Uid]);
            await AddEgg(driver, player.Uid, egg.id);
            return () => {};
        }, { coins: cost });
    } catch (error) {
        throw error instanceof InsufficientCoins ? new BreedingError(10016, error.message) : error;
    }
}

async function StartHatch(player, sourceId, catchTime) {
    await transaction(async driver => {
        const pod = await readPod(driver, player.Uid);
        if (pod.egg) throw new BreedingError(5001, 'An egg is already hatching');
        const eggId = await takeEgg(driver, player.Uid, sourceId, catchTime);
        await driver.execute('UPDATE player_breeding SET hatch_egg = ?, ready_at = ?, care_mask = 0 WHERE owner_id = ?',
            [eggId, now() + settings().hatchHours * 3600, player.Uid]);
    });
}

/**
 * 照顾正在孵化的蛋：四种照顾各算一次，每次亲密度升一档，孵出的精灵天赋下限也随之提高。
 * 重复照顾只返回当前亲密度——面板点击后会锁住，等不到成功回复就再也关不掉。
 */
async function Care(player, action) {
    if (!Number.isInteger(action) || action < 1 || action > CARE_ACTIONS) throw new BreedingError(5001, 'Unknown care action');
    return transaction(async driver => {
        const pod = await readPod(driver, player.Uid), bit = 1 << (action - 1);
        if (!pod.egg) throw new BreedingError(5001, 'Nothing is hatching');
        if (pod.readyAt > now() && !(pod.care & bit)) {
            pod.care |= bit;
            await driver.execute('UPDATE player_breeding SET care_mask = ? WHERE owner_id = ?', [pod.care, player.Uid]);
        }
        return () => 1 + careCount(pod.care);
    });
}

function rollPet(eggId) {
    const { outputs, weights } = eggConfig(eggId);
    let roll = randomInt(weights.reduce((sum, weight) => sum + weight, 0));
    return outputs[weights.findIndex(weight => (roll -= weight) < 0)];
}

/** 天赋在 [照顾次数 × talentPerCare, 31] 里随机。 */
function rollTalent(cares) {
    const lowest = Math.min(31, cares * settings().talentPerCare);
    return Object.fromEntries(['dvHp', 'dvAtk', 'dvDef', 'dvSpAtk', 'dvSpDef', 'dvSpeed'].map(key => [key, randomInt(lowest, 32)]));
}

/**
 * 把蛋变成 1 级精灵放进仓库，客户端随后会自己把它移到背包。
 * commit(write, publish) 提供事务；write 里由 consume 用掉蛋并返回 { eggId, cares }。
 */
async function hatchPet(player, commit, consume) {
    const pets = player.PetManager.PetData, release = await pets.AcquireMutation();
    let releaseIdentity, granted;
    try {
        await pets.WaitForStagedSave();
        let catchTime = now();
        while (pets.GetPetByCatchTime(catchTime)) catchTime++;
        releaseIdentity = pets.ReserveIdentity(catchTime);
        let staged, maxLevel;
        await commit(async driver => {
            const { eggId, cares } = await consume(driver), pet = createDefaultPetInfo(player.Uid, rollPet(eggId));
            Object.assign(pet, rollTalent(cares), { level: 1, obtainLevel: 1, catchTime, isInBag: false, isDefault: false });
            PetCalculator.UpdatePetStats(pet);
            pet.skillArray = SptSystem.GetDefaultSkills(pet.petId, 1).slice(0, 4).map(skill => skill.id);
            pet.skillPP = ReconcilePetPP(pet);
            staged = [...pets.PetList, pet];
            maxLevel = Math.max(...staged.map(entry => entry.level));
            const petWrite = await driver.execute('UPDATE player_pets SET pet_list = ? WHERE owner_id = ?', [JSON.stringify(staged), player.Uid]);
            const playerWrite = await driver.execute('UPDATE players SET pet_all_num = ?, pet_max_lev = ? WHERE user_id = ?', [staged.length, maxLevel, player.Uid]);
            if (petWrite.affectedRows !== 1 || playerWrite.affectedRows !== 1) throw new Error('Hatched pet was not saved');
            granted = pet;
        }, () => {
            pets.PetList = staged;
            player.Data.petAllNum = staged.length;
            player.Data.petMaxLev = maxLevel;
        });
    } finally { releaseIdentity?.(); release(); }
    try {
        await player.EventBus.Emit({ type: PetEventType.PET_OBTAINED, timestamp: Date.now(), playerId: player.Uid,
            petId: granted.petId, level: granted.level, catchTime: granted.catchTime, source: PetObtainSource.GIVE });
    } catch (error) { Logger.Error('[Breeding] Pet committed; notification failed', error); }
    return { petId: granted.petId, catchTime: granted.catchTime };
}

const plainCommit = (write, publish) => transaction(async driver => { await write(driver); return publish; });

/** 领取孵化完成的精灵。 */
const TakeHatched = player => hatchPet(player, plainCommit, async driver => {
    const pod = await readPod(driver, player.Uid);
    if (!pod.egg || pod.readyAt > now()) throw new BreedingError(5001, 'The egg is not ready');
    await clearHatch(driver, player.Uid);
    return { eggId: pod.egg, cares: careCount(pod.care) };
});

/** 用极速孵化剂直接孵出，亲密度按最高算：给定蛋就孵那颗，否则让正在孵化的蛋立刻完成。 */
const QuickHatch = (player, egg) => UseItem(player, HATCH_AGENT, commit => hatchPet(player, commit, async driver => {
    if (egg) return { eggId: await takeEgg(driver, player.Uid, egg.sourceId, egg.catchTime), cares: CARE_ACTIONS };
    const pod = await readPod(driver, player.Uid);
    await clearHatch(driver, player.Uid);
    return { eggId: pod.egg, cares: CARE_ACTIONS };
}));

/** 第一次打开培育仓送的蛋：八种里随机一种。 */
const FirstEgg = () => { const { eggs } = settings(); return eggs[randomInt(eggs.length)].id; };

/** 培育仓是免费家具，但客户端没有领取它的界面，所以打开小屋仓库时自动补给没有的玩家。 */
async function EnsurePod(player) {
    if (player.ItemManager.GetItemCount(POD) < 1) await player.ItemManager.GiveItem(POD, 1);
}

module.exports = { BreedingError, GetInfo, GetEggs, GetMates, StartBreeding, StartHatch, Care, TakeHatched, QuickHatch, AddEgg, FirstEgg, EnsurePod };
