'use strict';
/** 冰系精灵争霸赛（斯诺星，每年 12 月 31 日到 1 月 14 日）。规则和出处见 config/data/json/festivals.json。 */
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { CommandID } = require('../../../shared/protocol/CommandID');
const { BattleType } = require('../../../shared/models/BattleModel');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { Logger } = require('../../../shared/utils/Logger');
const { ElementSystem } = require('../Battle/ElementSystem');
const { CommitBalanceReward } = require('../Reward/CommitBalanceReward');
const { ItemEventType, ItemGainSource } = require('../Event/EventTypes');
const { PacketSystemMessage } = require('../../Server/Packet/Send/System/PacketSystemMessage');
const settings = require('../../../../config/data/json/festivals.json').iceKing;

const BEIJING = 8 * 3600, DAY = 86400, FOREVER = 0x057E40, IRIS = 4;
/** receiver_claims 的 amount：period_start 为 0 的一行是历年累计，其余各行是当天得到的枚数。 */
const TOTAL = 'iceKing:medals', TODAY = 'iceKing:medals-day', TROPHY = 'iceKing:trophy-';
const { start, end } = settings, dates = `${start.month}月${start.day}日到${end.month}月${end.day}日`;

const nowSeconds = () => Math.floor(Date.now() / 1000);
const beijingDay = seconds => Math.floor((seconds + BEIJING) / DAY) * DAY - BEIJING;
const alert = (player, message) => require('../Map/ForestMechanisms').SendForestAlert(player, message);
const midnight = (year, { month, day }) => Date.UTC(year, month - 1, day) / 1000 - BEIJING;

/** 比赛期间返回这一届的开幕时刻，否则返回 0。赛期跨年，所以要看今年和去年开幕的两届。 */
function Season(seconds = nowSeconds()) {
    const year = new Date((seconds + BEIJING) * 1000).getUTCFullYear();
    for (const opened of [year, year - 1]) {
        const from = midnight(opened, start);
        if (seconds >= from && seconds < midnight(opened + 1, end) + DAY) return from;
    }
    return 0;
}

const isIce = petId => ElementSystem.Components(Number(GameConfig.GetPetById(petId)?.Type) || 0).includes(settings.type);
const hasIcePet = player => player.PetManager.GetPetsInBag().some(pet => isIce(pet.petId));

/** 登录时读出累计冰牌，随登录包发给客户端的冰牌面板。 */
async function LoadMedals(player) {
    const rows = await DatabaseManager.Instance.Query('SELECT amount FROM receiver_claims WHERE owner_id = ? AND reward_key = ? AND period_start = 0', [player.Uid, TOTAL]);
    player.Data.monBtlMedal = Number(rows[0]?.amount) || 0;
}

const FIND = 'SELECT amount FROM receiver_claims WHERE owner_id = ? AND reward_key = ? AND period_start = ?';
const ADD = 'UPDATE receiver_claims SET amount = amount + ?, claimed_at = ? WHERE owner_id = ? AND reward_key = ? AND period_start = ?';
const SAVE = 'INSERT INTO receiver_claims (owner_id, reward_key, period_start, claimed_at, amount) VALUES (?, ?, ?, ?, ?)';

/** 发冰牌：超过当天上限的部分不给。累计枚数够了就顺带送出奖杯，和冰牌在同一个事务里提交。 */
async function awardMedals(player, wanted) {
    const inventory = player.ItemManager.ItemData, day = beijingDay(nowSeconds());
    let given = 0, trophies = [];
    await CommitBalanceReward(player, {}, async (driver, now) => {
        const read = async (key, period) => { const rows = await driver.query(FIND, [player.Uid, key, period]); return rows.length ? Number(rows[0].amount) : null; };
        const add = async (key, period, before) => {
            const result = before === null ? await driver.execute(SAVE, [player.Uid, key, period, now, given]) : await driver.execute(ADD, [given, now, player.Uid, key, period]);
            if (result.affectedRows !== 1) throw new Error('Medals were not saved');
        };
        const today = await read(TODAY, day), total = await read(TOTAL, 0);
        given = Math.max(0, Math.min(wanted, settings.dailyMedals - (today || 0)));
        if (!given) return () => {};
        await add(TODAY, day, today);
        await add(TOTAL, 0, total);
        const items = inventory.ItemList.map(item => ({ ...item })), sum = (total || 0) + given;
        for (const { itemId, medals } of settings.trophies) {
            if (sum < medals || await read(TROPHY + itemId, 0) !== null) continue;
            if ((await driver.execute(SAVE, [player.Uid, TROPHY + itemId, 0, now, 1])).affectedRows !== 1) throw new Error('Trophy was not saved');
            if (items.some(item => item.itemId === itemId && item.count > 0)) continue;
            items.push({ itemId, count: 1, expireTime: FOREVER });
            trophies.push(itemId);
        }
        if (trophies.length && (await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?', [JSON.stringify(items), player.Uid])).affectedRows !== 1) throw new Error('Trophy items were not saved');
        return () => { player.Data.monBtlMedal = sum; if (trophies.length) inventory.ItemList = items; };
    });
    if (given) {
        const { MaterialPacket } = require('../../Server/Packet/Recv/Map/MaterialHandlers');
        await player.SendPacket(new MaterialPacket(CommandID.MEDAL_GET_COUNT, [given]));
    } else await alert(player, `今天已经拿满${settings.dailyMedals}枚斯诺冰牌了，明天再来吧！`);
    for (const itemId of trophies) {
        await alert(player, `你累计获得了${player.Data.monBtlMedal}枚斯诺冰牌，奖杯“${GameConfig.GetItemById(itemId).Name}”已经放入你的基地仓库！`);
        try { await player.EventBus.Emit({ type: ItemEventType.ITEM_GAINED, timestamp: Date.now(), playerId: player.Uid, itemId, count: 1, source: ItemGainSource.GIVE }); }
        catch (error) { Logger.Error('[IceKing] Trophy committed; event delivery failed', error); }
    }
}

/** 斯诺星的四个小游戏：平时照样能玩、照样得雪球能源，比赛期间带着冰系精灵还能得冰牌。冰牌出错不影响小游戏本身的结算。 */
async function FinishGame(player, score) {
    if (player.Data.mapID !== settings.mapId || !Number.isInteger(score) || score <= 0 || score > 100 || !Season()) return;
    try {
        if (hasIcePet(player)) await awardMedals(player, Math.ceil(score / settings.pointsPerMedal));
        else await alert(player, '背包里带上冰系精灵再来玩，就能赢得斯诺冰牌哦！');
    } catch (error) { Logger.Error('[IceKing] Game medals failed', error); }
}

/** 出战的必须是冰系精灵。 */
async function AcceptFighter(player, battle) {
    if (isIce(battle.player.petId)) return true;
    await alert(player, '三族勇士只和冰系精灵比试，把还有体力的冰系精灵设为首发再来吧！');
    return false;
}

async function WinFight(player, battle, mapId) {
    if (mapId !== settings.mapId || battle.battleType !== BattleType.BOSS || !battle.singlePet || !Season()) return;
    if (settings.warriors.some(warrior => warrior.petId === battle.enemy.petId)) await awardMedals(player, settings.medalsPerWin);
}

/** 不在赛期时点勇士：说明什么时候来，返回 true。 */
async function ExplainAway(player, region) {
    if (Season() || !settings.warriors.some(warrior => warrior.region === region)) return false;
    await alert(player, `三族勇士还在训练，每年${dates}的冰系精灵争霸赛再来挑战他们吧！`);
    return true;
}

/** 比赛期间每次登录提醒一封信。 */
async function Announce(player, visit) {
    if (visit.iceKingMail || !Season()) return;
    visit.iceKingMail = true;
    await player.SendPacket(new PacketSystemMessage(`　　一年一度的<font color="#ff0000">冰系精灵争霸赛</font>在斯诺星开幕啦！比赛从${dates}，每天最多能赢${settings.dailyMedals}枚斯诺冰牌。\n　　带上冰系精灵，去玩四个小游戏、挑战三族勇士吧！冰牌攒得够多，还能把斯诺冰季、冰亚和冰冠三座奖杯带回基地。`, IRIS));
}

module.exports = { Season, LoadMedals, FinishGame, AcceptFighter, WinFight, ExplainAway, Announce };
