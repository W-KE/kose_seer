'use strict';
/** 圣诞节和跨年活动，以及各个节日共用的进图处理和领取记录。规则和出处见 config/data/json/festivals.json。 */
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { CommandID } = require('../../../shared/protocol/CommandID');
const { BattleType } = require('../../../shared/models/BattleModel');
const { Logger } = require('../../../shared/utils/Logger');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { PacketSystemMessage } = require('../../Server/Packet/Send/System/PacketSystemMessage');
const { CommitBalanceReward } = require('../Reward/CommitBalanceReward');
const { ItemEventType, ItemGainSource, PetObtainSource } = require('../Event/EventTypes');
const { ItemSystem } = require('../Item/ItemSystem');
const settings = require('../../../../config/data/json/festivals.json'), { christmas, newYear } = settings;

const BEIJING = 8 * 3600, DAY = 86400, FOREVER = 0x057E40;
/** 客户端补丁认得的消息类型：npc 为 1～12 时打开那位 NPC 的金蛋，为 0 时打开送礼时间表。 */
const FESTIVE_MESSAGE = CommandID.EXCHANGE_NEXYEAR, CAPTAIN = 1;
/** 每位在线玩家的临时状态；玩家对象释放后自动清掉。 */
const visits = new WeakMap();

class FestivalError extends Error {}
class AlreadyClaimed extends Error {}

const nowSeconds = () => Math.floor(Date.now() / 1000);
const beijingDay = seconds => Math.floor((seconds + BEIJING) / DAY) * DAY - BEIJING;
/** 今年某月某日（北京时间）零点。 */
const dateOf = (seconds, month, day) => Date.UTC(new Date((seconds + BEIJING) * 1000).getUTCFullYear(), month - 1, day) / 1000 - BEIJING;

/** 圣诞活动期间返回今年活动开始的时刻，否则返回 0。 */
function ChristmasSeason(seconds = nowSeconds()) {
    const start = dateOf(seconds, christmas.month, christmas.firstDay), end = dateOf(seconds, christmas.month, christmas.lastDay) + DAY;
    return seconds >= start && seconds < end ? start : 0;
}
const partyStart = seconds => dateOf(seconds, newYear.month, newYear.day) + newYear.startHour * 3600;
const slotSeconds = newYear.slotMinutes * 60;
/** 现在轮到第几位 NPC（1～12），不在活动时间内返回 0。 */
function CurrentHost(seconds = nowSeconds()) {
    const slot = Math.floor((seconds - partyStart(seconds)) / slotSeconds);
    return slot >= 0 && slot < newYear.hosts.length ? slot + 1 : 0;
}

const FIND = 'SELECT amount FROM receiver_claims WHERE owner_id = ? AND reward_key = ? AND period_start = ?';
const SAVE = 'INSERT INTO receiver_claims (owner_id, reward_key, period_start, claimed_at, amount) VALUES (?, ?, ?, ?, 1)';
const hasClaimed = (player, key, period) => DatabaseManager.Instance.WithConnection(async driver => (await driver.query(FIND, [player.Uid, key, period])).length > 0);

/** 每个周期只能领一次：领取记录、背包、赛尔豆和经验在同一个事务里提交。choose(背包) 决定送什么物品，返回实际送出的物品。 */
async function claimOnce(player, key, period, choose, { balance = {}, alsoClaim } = {}) {
    const inventory = player.ItemManager.ItemData;
    let reward;
    await CommitBalanceReward(player, balance, async (driver, now) => {
        if ((await driver.query(FIND, [player.Uid, key, period])).length) throw new AlreadyClaimed(key);
        const items = inventory.ItemList.map(item => ({ ...item }));
        reward = choose(items);
        for (const { itemId, count } of reward) {
            const owned = items.find(item => item.itemId === itemId), total = (owned?.count ?? 0) + count;
            if (!ItemSystem.Exists(itemId) || !Number.isSafeInteger(total) || total > ItemSystem.GetMaxStack(itemId)) throw new FestivalError('储存箱里这种物品已经放不下了，用掉一些再来领取吧。');
            if (owned) owned.count = total;
            else items.push({ itemId, count, expireTime: FOREVER });
        }
        for (const name of alsoClaim ? [key, alsoClaim] : [key]) {
            if ((await driver.execute(SAVE, [player.Uid, name, period, now])).affectedRows !== 1) throw new Error('Festival claim was not saved');
        }
        if (reward.length && (await driver.execute('UPDATE player_items SET item_list = ? WHERE owner_id = ?', [JSON.stringify(items), player.Uid])).affectedRows !== 1) throw new Error('Festival items were not saved');
        return () => { if (reward.length) inventory.ItemList = items; };
    });
    for (const { itemId, count } of reward) {
        try { await player.EventBus.Emit({ type: ItemEventType.ITEM_GAINED, timestamp: Date.now(), playerId: player.Uid, itemId, count, source: ItemGainSource.GIVE }); }
        catch (error) { Logger.Error('[Festival] Reward committed; event delivery failed', error); }
    }
    return reward;
}

const owns = (items, itemId) => items.some(item => item.itemId === itemId && item.count > 0);
const alert = (player, message) => require('../Map/ForestMechanisms').SendForestAlert(player, message);

/** 传送舱的圣诞礼物：人人有圣诞帽，带着超能 NoNo 来再送圣诞伞。每年各一次。 */
async function giveChristmasGift(player, season) {
    const { hat, superNonoUmbrella } = christmas.gift, data = player.Data, given = [];
    const withSuperNono = data.superNono && data.hasNono && (data.nonoState & 2);
    for (const itemId of withSuperNono ? [hat, superNonoUmbrella] : [hat]) {
        try {
            const got = await claimOnce(player, 'festival:gift-' + itemId, season, items => owns(items, itemId) ? [] : [{ itemId, count: 1 }]);
            if (got.length) given.push(GameConfig.GetItemById(itemId).Name);
        } catch (error) { if (!(error instanceof AlreadyClaimed)) throw error; }
    }
    if (given.length) await alert(player, `圣诞快乐！船长送你${given.join('和')}，已经放入你的储存箱。` + (withSuperNono ? '' : '带着超能NoNo再来传送舱，还能领到赛尔圣诞伞哦！'));
}

/** 正轮到这个房间就请玩家砸蛋；还没轮到就定时，留在房间里的玩家也能收到。 */
async function inviteToEgg(player, mapId, now) {
    const host = CurrentHost(now), party = partyStart(now), visit = visits.get(player);
    if (beijingDay(now) === beijingDay(party)) {
        const next = newYear.hosts.findIndex((entry, i) => entry.mapId === mapId && party + i * slotSeconds > now), session = player.Session;
        if (next >= 0) {
            clearTimeout(visit.timer);
            visit.timer = setTimeout(() => {
                if (!session || player.Session !== session || session.Socket.destroyed || player.Data.mapID !== mapId) return;
                inviteToEgg(player, mapId, nowSeconds()).catch(error => Logger.Error('[Festival] Invitation failed', error));
            }, (party + next * slotSeconds) * 1000 - Date.now() + 500);
            visit.timer.unref();
        }
    }
    if (!host || newYear.hosts[host - 1].mapId !== mapId || await hasClaimed(player, 'festival:egg-' + host, party)) return false;
    await player.SendPacket(new PacketSystemMessage('', host, FESTIVE_MESSAGE));
    return true;
}

/** 玩家换图：停掉上一张图的邀请，等客户端把新地图载完。 */
function OnEnterMap(player) {
    const visit = visits.get(player);
    if (!visit) return;
    clearTimeout(visit.timer);
    clearTimeout(visit.opening);
    visit.ready = false;
}

/**
 * 客户端载完地图会请求同图玩家列表，登录后的第一张图也一样；对战结束后的重复请求不算。
 * 转场动画（1 秒）结束时客户端会清空整个面板层，所以要再等一会儿才能开面板。
 */
function OnMapReady(player) {
    const visit = visits.get(player) || {}, session = player.Session, mapId = player.Data.mapID;
    if (visit.ready) return;
    visits.set(player, visit);
    visit.ready = true;
    clearTimeout(visit.opening);
    visit.opening = setTimeout(() => { if (session && player.Session === session && !session.Socket.destroyed && player.Data.mapID === mapId) visit.work = arrive(player, visit); }, settings.panelDelayMs);
    visit.opening.unref();
}

/** 站定以后：送礼、开面板、发信。出错只记日志。 */
async function arrive(player, visit) {
    const mapId = player.Data.mapID, now = nowSeconds(), season = ChristmasSeason(now);
    try { await require('./IceKing').Announce(player, visit); } catch (error) { Logger.Error('[Festival] Ice King notice failed', error); }
    try { await require('./SpringFestival').Arrive(player, visit); } catch (error) { Logger.Error('[Festival] Spring Festival failed', error); }
    if (!season) return;
    try {
        const invited = await inviteToEgg(player, mapId, now);
        if (mapId === christmas.gift.mapId) {
            await giveChristmasGift(player, season);
            const party = partyStart(now);
            if (!invited && !visit.timetable && beijingDay(now) === beijingDay(party) && now < party + slotSeconds * newYear.hosts.length) {
                visit.timetable = true;
                await player.SendPacket(new PacketSystemMessage('', 0, FESTIVE_MESSAGE));
            }
        }
        if (!visit.mail) { // 每次登录一封
            visit.mail = true;
            await player.SendPacket(new PacketSystemMessage('　　圣诞快乐！到<font color="#ff0000">传送舱</font>就能领到赛尔圣诞帽。\n　　12月25日到31日，神秘的圣诞老人在<font color="#ff0000">赫鲁卡城</font>等你挑战，每天赢他一次，就送一件圣诞套装。\n　　12月31日20点到21点，伙伴们会轮流请你砸金蛋，稀有精灵<font color="#ff0000">祖拉</font>也会现身，别迟到！', CAPTAIN));
        }
    } catch (error) { Logger.Error('[Festival] Map entry failed', error); }
}

/** 砸金蛋。items 里 1 是赛尔豆、3 是经验，和客户端面板一致；已经领过时返回空结果，由面板自己提示。 */
async function OpenEgg(player, host) {
    const now = nowSeconds(), party = partyStart(now), entry = newYear.hosts[host - 1];
    if (!entry || CurrentHost(now) !== host) throw new FestivalError('领取新年礼物时间不对，快去看看送礼时间表吧！');
    if (player.Data.mapID !== entry.mapId) throw new FestivalError(`${entry.name}在${entry.room}等你哦！`);
    const egg = newYear.eggs[Math.floor(Math.random() * newYear.eggs.length)], { petId, level, chance } = newYear.rarePet, petKey = 'festival:rare-pet';
    // 祖拉每年一只：每个蛋都有机会，最后一位的蛋一定有
    const lucky = (host === newYear.hosts.length || Math.random() < chance) && !await hasClaimed(player, petKey, party);
    try {
        await claimOnce(player, 'festival:egg-' + host, party, () => egg.itemId ? [{ itemId: egg.itemId, count: egg.count }] : [],
            { balance: { coins: egg.coins, experience: egg.experience }, alsoClaim: lucky ? petKey : undefined });
    } catch (error) {
        if (error instanceof AlreadyClaimed) return { petId: 0, catchTime: 0, items: [] };
        throw error;
    }
    let catchTime = 0;
    if (lucky) {
        const obtained = nowSeconds();
        // 先进仓库，面板收到后会自己请求放进背包
        if (await player.PetManager.GivePet(petId, level, obtained, PetObtainSource.GIVE, true)) catchTime = obtained;
        else await DatabaseManager.Instance.WithConnection(driver => driver.execute('DELETE FROM receiver_claims WHERE owner_id = ? AND reward_key = ? AND period_start = ?', [player.Uid, petKey, party]));
    }
    return { petId: catchTime ? petId : 0, catchTime, items: [egg.coins ? { itemId: 1, count: egg.coins } : egg.experience ? { itemId: 3, count: egg.experience } : { itemId: egg.itemId, count: egg.count }] };
}

/** 赢了圣诞老人：每天一次，送一件还没有的圣诞套装；集齐后改送扭蛋牌。 */
async function GrantSantaGift(player, battle, mapId) {
    const { santa } = christmas;
    if (mapId !== santa.mapId || battle.battleType !== BattleType.BOSS || battle.enemy.id !== santa.petId || !ChristmasSeason()) return [];
    try {
        return await claimOnce(player, 'festival:santa', beijingDay(nowSeconds()), items => {
            const missing = santa.cloths.filter(id => !owns(items, id));
            return [missing.length ? { itemId: missing[Math.floor(Math.random() * missing.length)], count: 1 } : { ...santa.afterSet }];
        });
    } catch (error) {
        if (error instanceof AlreadyClaimed) return [];
        throw error;
    }
}

/** 活动对战的开放时间：christmas 是圣诞老人，iceKing 是冰系精灵争霸赛的勇士。 */
const IsOpen = festival => Boolean(festival === 'christmas' ? ChristmasSeason() : festival === 'iceKing' && require('./IceKing').Season());

/** 活动没开始时点圣诞老人或三族勇士：说明什么时候来，返回 true。 */
async function ExplainAway(player, mapId, region) {
    if (player.Data.mapID !== mapId) return false;
    if (mapId === settings.iceKing.mapId) return require('./IceKing').ExplainAway(player, region);
    if (mapId !== christmas.santa.mapId || ChristmasSeason()) return false;
    await alert(player, `圣诞老人的礼物还没准备好，${christmas.month}月${christmas.firstDay}日到${christmas.lastDay}日再来找他吧！`);
    return true;
}

/** 捡起藏在当前地图里的精灵邀请函。 */
const PickInvitation = player => require('./SpringFestival').PickInvitation(player, visits.get(player));

/** 测试用：等这次进图的活动处理结束。 */
const Settled = player => visits.get(player)?.work;

module.exports = { Settled, IsOpen, ExplainAway, ChristmasSeason, CurrentHost, OnEnterMap, OnMapReady, OpenEgg, GrantSantaGift, PickInvitation, claimOnce, FestivalError, AlreadyClaimed, alert };
