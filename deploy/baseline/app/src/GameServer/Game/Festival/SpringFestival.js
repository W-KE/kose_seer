'use strict';
/** 春节：精灵邀请函、稀有精灵大拜年、新年红包和谜之精元。规则和出处见 config/data/json/festivals.json。 */
const { DatabaseManager } = require('../../../DataBase/DatabaseManager');
const { CommandID } = require('../../../shared/protocol/CommandID');
const { Logger } = require('../../../shared/utils/Logger');
const { GameConfig } = require('../../../shared/config/game/GameConfig');
const { PacketSystemMessage } = require('../../Server/Packet/Send/System/PacketSystemMessage');
const festivals = require('../../../../config/data/json/festivals.json');
const { visits, invitation, envelopes } = festivals.spring, crew = festivals.newYear.hosts;

const BEIJING = 8 * 3600, DAY = 86400, HOUR = 3600, DOCTOR = 3, FOREVER_KEY = 'spring:invitation', SLOTS = 9, SHOWN = 4;
/** 客户端补丁认得的编号：2065 类型的系统消息和请求里，13 表示藏起来的邀请函（1～12 是跨年的金蛋）。 */
const INVITATION = 13;

const nowSeconds = () => Math.floor(Date.now() / 1000);
const beijing = seconds => new Date((seconds + BEIJING) * 1000);
const dateOf = (seconds, { month, day }) => Date.UTC(beijing(seconds).getUTCFullYear(), month - 1, day) / 1000 - BEIJING;
const during = (from, to, seconds) => seconds >= dateOf(seconds, from) && seconds < dateOf(seconds, to) + DAY;
const alert = (player, message) => require('../Map/ForestMechanisms').SendForestAlert(player, message);
const text = ({ month, day }) => `${month}月${day}日`;
const visitDates = `${text(visits.start)}到${text(visits.end)}`;

/* ---------- 稀有精灵大拜年 ---------- */

const VisitSeason = (seconds = nowSeconds()) => during(visits.start, visits.end, seconds);
/** 这一刻来拜年的精灵：hourStart 是这一轮的整点，mapId 是地点；没有则返回 null。 */
function CurrentVisit(seconds = nowSeconds()) {
    if (!VisitSeason(seconds)) return null;
    const time = beijing(seconds), mapId = visits.timetable[time.getUTCDay()][time.getUTCHours()];
    return mapId ? { mapId, hourStart: Math.floor(seconds / HOUR) * HOUR, pets: visits.maps[mapId] } : null;
}

/** 每位在线玩家这一小时已经捉到的精灵；玩家对象释放后自动清掉。 */
const caught = new WeakMap();
const caughtKey = (petId, hourStart) => petId + '@' + hourStart, CAUGHT = 'spring:caught-';

/** 登录时读出这一小时已经捉过的精灵，重新登录不能再捉一次。 */
async function LoadCatches(player) {
    const set = new Set(), visit = CurrentVisit();
    caught.set(player, set);
    if (!visit) return;
    for (const { petId } of visit.pets) {
        const rows = await DatabaseManager.Instance.Query('SELECT amount FROM receiver_claims WHERE owner_id = ? AND reward_key = ? AND period_start = ?', [player.Uid, CAUGHT + petId, visit.hourStart]);
        if (rows.length) set.add(caughtKey(petId, visit.hourStart));
    }
}

/** 在这张图的野怪里加上正来拜年的精灵。客户端一次最多画四只，所以普通野怪让位。 */
function AddVisitors(player, mapId, ogres) {
    const visit = CurrentVisit();
    if (visit?.mapId !== mapId) return ogres;
    const pets = visit.pets.filter(({ petId }) => !caught.get(player)?.has(caughtKey(petId, visit.hourStart)));
    const result = ogres.slice(0, SHOWN - pets.length);
    for (const pet of pets) {
        const free = Array.from({ length: SLOTS }, (_, slot) => slot).filter(slot => !result.some(ogre => ogre.slot === slot));
        result.push({ petId: pet.petId, shiny: 0, originalPetId: pet.petId, slot: free[Math.floor(Math.random() * free.length)], spawnTime: Date.now(), isVisible: true,
            visitor: { minLevel: pet.minLevel, maxLevel: pet.maxLevel, hourStart: visit.hourStart } });
    }
    return result;
}

/** 捉到拜年精灵：这一小时不再出现，下一轮还会来。 */
async function Caught(player, battle) {
    if (!battle.springVisit) return;
    const { petId, hourStart } = battle.springVisit;
    if (!caught.has(player)) caught.set(player, new Set());
    caught.get(player).add(caughtKey(petId, hourStart));
    try { await DatabaseManager.Instance.Execute('INSERT INTO receiver_claims (owner_id, reward_key, period_start, claimed_at, amount) VALUES (?, ?, ?, ?, 1)', [player.Uid, CAUGHT + petId, hourStart, nowSeconds()]); }
    catch (error) { Logger.Error('[Spring] Catch was not recorded', error); }
}

/** 留在图里的玩家也能看到精灵到点来、到点走：下一个整点重新发一遍野怪。 */
function watchClock(player, visit, mapId, now) {
    const session = player.Session, next = (Math.floor(now / HOUR) + 1) * HOUR;
    if (!visits.maps[mapId] || !VisitSeason(now) && !VisitSeason(next)) return;
    clearTimeout(visit.timer);
    visit.timer = setTimeout(() => {
        if (!session || player.Session !== session || session.Socket.destroyed || player.Data.mapID !== mapId) return;
        const changed = [now, next].some(time => CurrentVisit(time)?.mapId === mapId);
        watchClock(player, visit, mapId, next);
        if (changed) redraw(player, mapId).catch(error => Logger.Error('[Spring] Redraw failed', error));
    }, next * 1000 - Date.now() + 500);
    visit.timer.unref();
}
/** 客户端不会替换已经画着的野怪，先发一张空表清掉。 */
async function redraw(player, mapId) {
    const { PacketMapOgreList } = require('../../Server/Packet/Send/Map/PacketMapOgreList');
    player.MapSpawnManager.Redraw(mapId);
    await player.SendPacket(new PacketMapOgreList(Array.from({ length: SLOTS }, () => ({ petId: 0, shiny: 0, originalPetId: 0 }))));
    await player.SendPacket(new PacketMapOgreList(player.MapSpawnManager.GetMapOgres(mapId)));
}

/* ---------- 精灵邀请函 ---------- */

const InvitationSeason = (seconds = nowSeconds()) => during(invitation.start, visits.end, seconds);
const hasInvitation = player => player.ItemManager.ItemData.ItemList.some(item => item.itemId === invitation.itemId && item.count > 0);

/** 还没有邀请函的玩家走进星球的第一个场景：在随机一处藏一封。 */
async function hideInvitation(player, visit, mapId) {
    const spots = invitation.places[mapId];
    visit.invitation = 0;
    if (!spots || !InvitationSeason() || hasInvitation(player)) return;
    visit.invitation = mapId;
    await player.SendPacket(new PacketSystemMessage(spots[Math.floor(Math.random() * spots.length)].join(','), INVITATION, CommandID.EXCHANGE_NEXYEAR));
}

/** 玩家点到了藏着的邀请函。 */
async function PickInvitation(player, visit) {
    const { FestivalError, claimOnce, AlreadyClaimed } = require('./Festivals'), mapId = player.Data.mapID;
    if (!InvitationSeason() || !visit || visit.invitation !== mapId) throw new FestivalError('这里没有精灵邀请函。');
    visit.invitation = 0;
    if (hasInvitation(player)) return;
    try { await claimOnce(player, FOREVER_KEY, dateOf(nowSeconds(), { month: 1, day: 1 }), () => [{ itemId: invitation.itemId, count: 1 }]); }
    catch (error) { if (error instanceof AlreadyClaimed) throw new FestivalError('你今年已经找到过精灵邀请函了。'); visit.invitation = mapId; throw error; }
    await alert(player, '恭喜你找到了博士派特藏起来的精灵邀请函！去传送舱找卫兵，就能查看稀有精灵大拜年时刻表。');
}

/** 能不能看时刻表：'closed' 不在活动期，'missing' 没有邀请函，'ok' 可以看。 */
const ScheduleAccess = player => !InvitationSeason() ? 'closed' : hasInvitation(player) ? 'ok' : 'missing';
const ClosedNotice = `稀有精灵大拜年每年${visitDates}举行，到时候再来看时刻表吧！`;

/* ---------- 新年红包和谜之精元 ---------- */

/** 某个公历年的正月初一零点（北京时间）；日期表里没有的年份返回 0，不发红包。Node 自带的农历会把 2027 年算晚一天，所以用表。 */
function NewYearDay(year) {
    const date = envelopes.newYearDays[year];
    if (!date) return 0;
    const [month, day] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / 1000 - BEIJING;
}
/** 发红包的日子返回今年正月初一零点，否则返回 0。 */
function EnvelopeSeason(seconds = nowSeconds()) {
    const day = NewYearDay(beijing(seconds).getUTCFullYear());
    return day && seconds >= day - envelopes.daysBefore * DAY && seconds < day + envelopes.daysAfter * DAY ? day : 0;
}

async function giveEnvelopes(player, mapId, season) {
    const { claimOnce, AlreadyClaimed, FestivalError } = require('./Festivals');
    for (const [i, host] of crew.entries()) {
        if (host.mapId !== mapId) continue;
        const { coins, items = [], words } = envelopes.gifts[i];
        try { await claimOnce(player, 'spring:envelope-' + (i + 1), season, () => items.map(item => ({ ...item })), { balance: { coins } }); }
        catch (error) {
            if (error instanceof AlreadyClaimed) continue;
            if (error instanceof FestivalError) { await alert(player, `${host.name}：${error.message}`); continue; }
            throw error;
        }
        const gifts = [coins && `${coins}赛尔豆`, ...items.map(({ itemId, count }) => GameConfig.GetItemById(itemId).Name + (count > 1 ? `×${count}` : ''))].filter(Boolean);
        await alert(player, `${host.name}：${words}\n新年红包：${gifts.join('、')}`);
    }
}

/* ---------- 进图和来信 ---------- */

/** 今天该写什么信；没有活动时返回空串。 */
function Letter(seconds = nowSeconds()) {
    const lines = [], red = value => `<font color="#ff0000">${value}</font>`;
    if (EnvelopeSeason(seconds)) lines.push(`新年快乐！船员们都准备了${red('新年红包')}，去飞船的各个舱室看看他们吧，我在实验室还给你留了一份${red('谜之精元')}。`);
    if (VisitSeason(seconds)) lines.push(`${red('稀有精灵大拜年')}正在进行，到${text(visits.end)}为止，每天12点到20点都有稀有精灵在各个星球现身，一到整点就换地方。`);
    else if (InvitationSeason(seconds)) lines.push(`${visitDates}是${red('稀有精灵大拜年')}。`);
    if (InvitationSeason(seconds)) lines.push(`我把${red('精灵邀请函')}藏在了各个星球的第一个场景里，细心找找看！拿着它去传送舱找卫兵，就能查看时刻表。`);
    return lines.map(line => '　　' + line).join('\n');
}

async function Arrive(player, visit) {
    const mapId = player.Data.mapID, now = nowSeconds();
    watchClock(player, visit, mapId, now);
    await hideInvitation(player, visit, mapId);
    const season = EnvelopeSeason(now);
    if (season) await giveEnvelopes(player, mapId, season);
    const letter = visit.springMail ? '' : Letter(now);
    if (letter) { // 每次登录一封
        visit.springMail = true;
        await player.SendPacket(new PacketSystemMessage(letter, DOCTOR));
    }
}

module.exports = { INVITATION, VisitSeason, CurrentVisit, LoadCatches, AddVisitors, Caught, InvitationSeason, PickInvitation, ScheduleAccess, ClosedNotice, NewYearDay, EnvelopeSeason, Letter, Arrive };
