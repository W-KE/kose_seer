'use strict';
/**
 * 从官方客户端归档导出服务端要用的精灵、技能、道具、商店数据到 generated/。
 * 技能表在 RobotCoreDLL 里，是 zlib 压缩的 AMF3 数组；精灵表是 XML。
 */
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), { archive, generated } = require('../src/config.cjs');
const { readAmf3 } = require('../src/amf3.cjs');
function binaryAssets(file) {
  const raw = fs.readFileSync(file), b = raw.toString('latin1', 0, 3) === 'CWS' ? zlib.inflateSync(raw.subarray(8)) : raw.toString('latin1', 0, 3) === 'FWS' ? raw.subarray(8) : unwrap(raw), out = [];
  let p = Math.ceil((5 + (b[0] >> 3) * 4) / 8) + 4;
  while (p < b.length - 2) { const h = b.readUInt16LE(p); p += 2; const t = h >> 6; let n = h & 63; if (n === 63) { n = b.readUInt32LE(p); p += 4; } if (t === 87) out.push(b.subarray(p + 6, p + n)); p += n; if (!t) break; }
  return out;
}
/** 官方主程序开头多 7 个字节，解压后才是普通 SWF。 */
function unwrap(raw) {
  const b = zlib.inflateSync(raw.subarray(7)), sig = b.toString('latin1', 0, 3);
  if (sig === 'CWS') return zlib.inflateSync(b.subarray(8)); if (sig === 'FWS') return b.subarray(8); throw new Error('不认识的主程序格式');
}
const numbers = s => String(s ?? '').trim().split(/\s+/).filter(Boolean).map(Number);
/** 主程序里的 AMF3 表：技能、物品、钻石商品。 */
function* tables() { for (const a of binaryAssets(path.join(archive, 'client/dll/RobotCoreDLL.swf'))) { if (a[0] !== 0x78) continue; let v; try { v = readAmf3(zlib.inflateSync(a)); } catch { continue; } if (Array.isArray(v)) yield v; } }
function exportMoves(all) {
  for (const v of all) {
    if (v[0]?.MaxPP === undefined) continue;
    const moves = {}; for (const m of v) { const id = Number(m.ID); if (id >= 1000000) continue;
      moves[id] = { name: m.Name, category: +m.Category, type: +m.Type, power: +(m.Power || 0), pp: +m.MaxPP, accuracy: +(m.Accuracy || 100), mustHit: +m.MustHit === 1, crit: +(m.CritRate || 1), priority: +(m.Priority || 0), effects: numbers(m.SideEffect), args: numbers(m.SideEffectArg) }; }
    return moves;
  }
  throw new Error('主程序里没有找到技能表');
}
function exportPets() {
  const x = fs.readFileSync(path.join(archive, 'data/RobotCoreDLL/PetXMLInfo.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, ''), pets = {};
  const attrs = s => Object.fromEntries([...s.matchAll(/([\w.]+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2]]));
  for (const m of x.matchAll(/<Monster\s([^>]*?)(\/>|>([\s\S]*?)<\/Monster>)/g)) {
    const a = attrs(m[1]), learn = m[3]?.match(/<LearnableMoves>([\s\S]*?)<\/LearnableMoves>/)?.[1] || '';
    pets[a.ID] = { name: a.DefName, type: +a.Type, growth: +a.GrowthType, base: ['HP', 'Atk', 'Def', 'SpAtk', 'SpDef', 'Spd'].map(k => +a[k] || 1), exp: +a.YieldingExp || 0, ev: numbers(a.YieldingEV), catchRate: +a.CatchRate || 0,
      from: +a.EvolvesFrom || 0, to: +a.EvolvesTo || 0, evolveLevel: +a.EvolvingLv || 0, evolveFlag: +a.EvolvFlag || 0, gender: +a.Gender || 0, ...(a.IsFuseMon === '1' && { fused: true }), ...(a.CharacterAttrParam !== undefined && { style: +a.CharacterAttrParam }), moves: [...learn.matchAll(/<Move\s([^>]*)>/g)].map(y => { const z = attrs(y[1]); return [+z.ID, +z.LearningLv]; }) };
  }
  /** 第五技能：[技能, 学会的等级]，第一个是初始的，后面是额外的。客户端认不出（会当成普通技能丢掉）的不收。 */
  const hidden = {}; for (const m of xml('RobotCoreDLL/SkillXMLInfo_hideXmlClass.xml').matchAll(/<item\s([^>]*)>/g)) { const a = attrs(m[1]); (hidden[a.petId] ??= []).push(+a.moveId); }
  for (const m of x.matchAll(/<Monster\s([^>]*?)>([\s\S]*?)<\/Monster>/g)) {
    const id = attrs(m[1]).ID, p = pets[id], list = tag => [...(m[2].match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] || '').matchAll(/<Move\s([^>]*)>/g)].map(y => { const z = attrs(y[1]); return [+z.ID, +z.LearningLv]; });
    const first = list('ExtraMoves').filter(([v]) => hidden[p.to || id]?.includes(v)); if (first.length) p.fifth = [...first, ...list('SpExtraMoves')];
  }
  return pets;
}
/** 技能石：石头本身，以及每块石头两种类别、有无特效的全部技能。编号规则见 src/stones.cjs。 */
function exportStones(moves, items) {
  const out = {};
  for (const m of xml('RobotCoreDLL/SkillXMLInfo_skillStoneClass.xml').matchAll(/<MoveStone\s([^>]*)>([\s\S]*?)<\/MoveStone>/g)) {
    const a = attributes(m[1]), extra = [...m[2].matchAll(/<MoveEffect\s([^>]*)>/g)].map(x => attributes(x[1])), id = +a.ID; out[a.ItemID] = { id, rank: +a.Rank, need: items[a.ItemID], chance: extra.map(e => +e.EffectProb) };
    for (const kind of [1, 2]) for (const e of [{ ID: 0 }, ...extra]) moves[kind * 100000 + e.ID * 1000 + id] = { name: a.Name, category: kind, type: +a.Type, power: +a.Power, pp: +a.MaxPP, accuracy: +a.Accuracy, mustHit: false, crit: 1, priority: 0, effects: numbers(e.SideEffect), args: numbers(e.SideEffectArg) };
  }
  return out;
}
/** 各级技能石要求的精灵等级。 */
function stoneLevels() { const out = {}; for (const m of xml('Login2015/ClothXMLInfo.xml').matchAll(/<Item\s([^>]*MoveStoneID=[^>]*)>/g)) { const a = attributes(m[1]); out[a.ID] = +a.NeedLv || 1; } return out; }
const xml = f => fs.readFileSync(path.join(archive, 'data', f), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const attributes = s => Object.fromEntries([...s.matchAll(/([\w.]+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2]]));
/** 官方属性克制表；双属性按客户端 getRelations 的规则取平均。 */
function exportTypes() {
  const names = {}, chart = {};
  for (const m of xml('RobotCoreDLL/SkillXMLInfo_typeClass.xml').matchAll(/<item\s([^>]*)>/g)) { const a = attributes(m[1]); names[a.id] = { name: a.cn, en: a.en, parts: a.is_dou === '1' ? a.att.split(' ').map(Number) : [+a.id] }; }
  for (const m of xml('RobotCoreDLL/TypeXMLInfo.xml').matchAll(/<Relation\s([^>]*)>([\s\S]*?)<\/Relation>/g)) chart[attributes(m[1]).type] = Object.fromEntries([...m[2].matchAll(/<Opponent\s([^>]*)>/g)].map(x => { const a = attributes(x[1]); return [a.type, +a.multiple]; }));
  return { names, chart };
}
/** 说明表里没登记、只在主程序 Effect_N 里写了参数个数的效果；漏掉会让同一技能后面的参数错位。 */
const EXTRA_EFFECTS = { 21: 3, 31: 2, 41: 2, 42: 2, 174: 5 };
const exportEffects = () => Object.fromEntries([...Object.entries(EXTRA_EFFECTS).map(([id, args]) => [id, { args, info: '' }]), ...[...xml('prexml/effectInfo.xml').matchAll(/<Effect\s([^>]*)>/g)].map(m => { const a = attributes(m[1]); return [a.id, { args: +a.argsNum || 0, info: a.info, ...(a.param && { param: a.param.split('|').map(p => p.split(',').map(Number)) }) }]; })]);
/** 说明里带类型的参数各是什么字：类型 → 按参数值排的文字。 */
const exportKinds = () => { const out = {}; for (const m of xml('prexml/effectInfo.xml').matchAll(/<ParamType\s([^>]*)>/g)) { const a = attributes(m[1]); out[a.id] ??= (a.params || '').split('|'); } return out; };
/** 对战里能用的药剂：回复体力、回复技能次数、解除异常。300705 只对一只特定精灵有效，不收。 */
function exportItems() {
  const items = {}; for (const m of xml('RobotCoreDLL/ItemFilterXMLInfo.xml').matchAll(/<Item\s([^>]*)>/g)) { const a = attributes(m[1]); if (a.ID !== '300705' && (a.HP || a.PP || a.RemoveMonStat !== undefined)) items[a.ID] = { name: a.Name, hp: +a.HP || 0, pp: +a.PP || 0, ...(a.RemoveMonStat !== undefined && { cure: [+a.RemoveMonStat] }) }; }
  return items;
}
/**
 * 商店：赛尔豆价格与持有上限取自物品表，钻石商品取自商品表，只收 300001~300999 的精灵道具、服装和小屋家具。基地商店（房型、家具）有自己的价目表 rooms。
 * 多数钻石商品买到的是“中间物品”，客户端随后再用 45775 换成实物（mid → item）。
 */
function exportShop(all) {
  const items = all.find(v => v[0]?.itemObj), goods = all.find(v => v[0]?.productID); if (!items || !goods) throw new Error('主程序里没有找到物品表或商品表');
  const info = new Map(items.map(v => [+v.id, v.itemObj])), prop = id => id > 300000 && id < 301000 || id > 40000 && id < 50000 || id === 1400352 || id >= 1706826 && id <= 1706928 || id === 1724952 || !!info.get(id)?.type || id > 500000 && id < 600000, coins = {}, max = {}, diamonds = {};
  for (const [id, o] of info) if (prop(id)) { max[id] = +o.Max || (o.type ? 1 : id < 50000 ? 99 : 999); if (+o.Price > 0 && +o.Price < 999999999) coins[id] = +o.Price; }
  for (const g of goods) { if (!(g.price > 0)) continue; const id = +g.itemID, o = info.get(id); if (prop(id)) diamonds[g.productID] = { item: id, price: g.price }; else if (o?.ExchangeType === '1' && prop(+o.ExchangeOutId)) diamonds[g.productID] = { item: +o.ExchangeOutId, mid: id, price: g.price }; else if (+o?.ExchangeId > 0 && prop(+o.TargetId)) diamonds[g.productID] = { item: +o.TargetId, mid: id, price: g.price, exchange: +o.ExchangeId }; }
  // 两件特殊商品：直接开通用刻印孔（折成一颗激活水晶），泰坦之灵套组（官方是礼包，这里直接给十万）
  for (const [product, extra] of [[241142, { item: 300066 }], [242421, { item: 1400352, mid: 1703488, exchange: 4800, count: 100000 }]]) diamonds[product] = { ...extra, price: goods.find(g => +g.productID === product).price };
  const rooms = {}; for (const m of xml('RobotCoreDLL/GreenHouse2021XMLInfo.xml').matchAll(/<Item\s([^>]*)>/g)) { const a = attributes(m[1]); if (a.NeedItem === '1') rooms[a.ID] = +a.NeedCnt; }
  return { coins, diamonds, max, rooms };
}
/** 精灵进化仓的分支：进化编号（精灵表的 EvolvFlag）→ [{ to, item, count }]，不要材料的 item 为 0。 */
const exportEvolutions = () => Object.fromEntries([...xml('RobotCoreDLL/EvolveXMLInfo.xml').matchAll(/<Evolve\s([^>]*)>([\s\S]*?)<\/Evolve>/g)].map(m => [attributes(m[1]).ID, [...m[2].matchAll(/<Branch\s([^>]*)>/g)].map(b => { const a = attributes(b[1]); return { to: +a.MonTo, item: +a.EvolvItem || 0, count: +a.EvolvItemCount || 0 }; })]));
/** 采集点：采集编号 → { map, item, limit 每日次数 }；官方表只写了矿产名字，编号按名字在能源物资里找。 */
function exportMines(all) {
  const ids = {}, mines = {}; for (const { id, itemObj: o } of all.find(v => v[0]?.itemObj)) if (id >= 400001 && id < 400100) ids[o.Name] ??= +id;
  for (const m of xml('RobotCoreDLL/EnergyCollectXMLInfo.xml').matchAll(/<energy\s([^>]*)>/g)) { const a = attributes(m[1]); if (!ids[a.name]) throw new Error('物品表里没有这种矿产：' + a.name); mines[a.type] = { map: +a.mapID, item: ids[a.name], limit: +a.collectCnt }; }
  return mines;
}
/** 升级秘药与能量珠。限定某种精灵的专属道具不收；能力种类以官方说明文字为准，因为最早几种珠子的参数与说明对不上。 */
function exportTonics(all) {
  const STATS = ['', '攻击', '防御', '特攻', '特防', '速度'], KINDS = [26, 30, 47, 203], effects = {}, levels = {}, beads = {};
  for (const m of xml('RobotCoreDLL/PetEffectXMLInfo.xml').matchAll(/<NewSeIdx\s([^>]*)>/g)) { const a = attributes(m[1]); effects[a.Idx] = a; }
  for (const { id, itemObj: o } of all.find(v => v[0]?.itemObj)) {
    if (o.LimitPetClass) continue; if (+o.IncreMonLv > 0) levels[id] = { add: +o.IncreMonLv }; else if (+o.IncreMonLvTo > 0) levels[id] = { to: +o.IncreMonLvTo };
    const e = effects[o.NewSeIdx]; if (!e || e.Stat !== '2' || !KINDS.includes(+e.Eid)) continue;
    const bead = { icon: +e.ItemId, times: +e.Times, eid: +e.Eid, args: e.Args.trim().split(/\s+/).map(Number) };
    if (bead.eid === 26) { bead.stat = STATS.findIndex(n => n && e.Des.includes('精灵' + n)); if (bead.stat < 1) throw new Error('看不懂的能量珠：' + e.Des); } beads[id] = bead;
  }
  return { levels, beads };
}
/** 特性：只收官方表里的常规特性（状态 1）。会心、免爆的说明没有数字，pct 为 0，直接用参数。 */
function exportTraits() {
  const out = {}; for (const m of xml('RobotCoreDLL/PetEffectXMLInfo.xml').matchAll(/<NewSeIdx\s([^>]*)>/g)) { const a = attributes(m[1]); if (a.Stat !== '1' || a.StarLevel === undefined || !a.Desc) continue; out[a.Idx] = { eid: +a.Eid, args: numbers(a.Args), name: a.Desc, star: +a.StarLevel, pct: +(a.Intro?.match(/([\d.]+)%/)?.[1] || 0), ...(a.CanReset === '1' && a.StarLevel === '0' && { pool: true }) }; }
  return out;
}
/** 培养道具：道具 → { do 做什么, ... }，规则见 src/care.cjs。限定某种精灵的专属道具、只对融合精灵有效的不收；星级药剂和两种天赋药剂的效果只写在说明文字里。 */
const STARS = { 300991: 1, 300992: 2, 300993: 3, 300994: 4, 300762: 5, 300772: undefined }, SPECIAL = { 300791: { do: 'dv', to: 31 }, 300790: { do: 'dv', add: 1, either: true }, 300136: { do: 'chooseNature' }, 300649: { do: 'chooseNature' }, 300651: { do: 'chooseInject' }, 300670: { do: 'chooseInject' } };
function exportCare(all) {
  const names = ['体力', '攻击', '防御', '特攻', '特防', '速度'], stat = n => names.findIndex(x => n.startsWith(x)), every = [...Array(25).keys()], out = {};
  for (const { id, itemObj: o } of all.find(v => v[0]?.itemObj)) {
    if (!(id > 300000 && id < 301000) || o.LimitPetClass) continue; const n = o.Name; let op = SPECIAL[id];
    if (id in STARS) op = { do: 'star', to: STARS[id] }; else if (op) ; else if (o.RandomDv) op = { do: 'dv', random: true }; else if (o.AddDv) op = { do: 'dv', add: +o.AddDv };
    else if (o.MaxHPUp) op = { do: 'hpUp', add: +o.MaxHPUp }; else if (o.Nature) op = { do: 'nature', list: [+o.Nature] }; else if (o.NatureSet) op = { do: 'nature', list: numbers(o.NatureSet), odds: numbers(o.NatureProbs) }; else if (o.MonNatureReset) op = { do: 'nature', list: every };
    else if (o.EvRemove) op = { do: 'forget', ...(+o.EvRemove < 7 && { stat: +o.EvRemove - 1 }) }; else if (o.NonFuseAddNewse) op = { do: 'openTrait' }; else if (+o.NonFuseResetNewse > 1000) op = { do: 'setTrait', trait: +o.NonFuseResetNewse }; else if (o.NonFuseResetNewse) op = { do: 'resetTrait' };
    else if (o.MonAttrReset) op = { do: 'reset' }; else if (o.DecreMonLv) op = { do: 'levelDown' }; else if (/^..果实$/.test(n) && stat(n) >= 0) op = { do: 'study', stat: stat(n), add: 30 }; else if (/^..学习力注入剂/.test(n) && stat(n) >= 0) op = { do: 'inject', stat: stat(n) };
    if (op) out[id] = op;
  }
  return out;
}
/** 精元：道具 → { pet 孵出的精灵, level, time 秒 }。 */
const exportEssences = all => Object.fromEntries(all.find(v => v[0]?.itemObj).filter(v => +v.itemObj.BreedMonID).map(({ id, itemObj: o }) => [id, { pet: +o.BreedMonID, level: +o.BreedMonLv || 1, time: +o.BreedTime || 0 }]));
/** 任务名、类型（0 普通，1 每日，2 可重复），以及“任务档案”里写明的奖励。奖励是给人看的文字，按道具名对回编号；对不上的（成就预告之类）忽略。 */
function exportTasks(all) {
  const ids = new Map(), plain = s => s.replace(/[•·\s]/g, ''); for (const { id, itemObj: o } of all.find(v => v[0]?.itemObj)) if (o.Name && !ids.has(plain(o.Name))) ids.set(plain(o.Name), id);
  const alias = { 赛尔豆: 1, 经验值: 3, 积累经验: 3, '1万经验券': 400065 }, find = n => alias[n] ?? ids.get(n), out = {};
  for (const m of xml('RobotCoreDLL/TasksXMLInfo.xml').matchAll(/<task\s([^>]*)>/g)) { const a = attributes(m[1]); if (a.ID) out[a.ID] = { name: a.name, type: +a.type || 0 }; }
  for (const f of ['TasksRecordConfig_xmlClass0223', 'TasksRecordConfig']) for (const m of xml(`RobotAppDLL/${f}.xml`).matchAll(/<task\s([^>]*)>/g)) {
    const a = attributes(m[1]), rewards = []; let level = 0; if (!out[a.id] || !a.outPut) continue;
    for (const part of a.outPut.split('|')) {
      const t = plain(part).replace(/^基地家具[：:]/, ''); if (t === '背包中精灵等级+1') { level = 1; continue; }
      const [, n1, name1] = /^(\d+)(赛尔豆|经验值|积累经验)$/.exec(t) || [], [, name2, n2] = /^(.+?)[xX×*](\d+)$/.exec(t) || [], id = find(name1 || name2 || t); if (id) rewards.push([id, +(n1 || n2 || 1)]);
    }
    if (rewards.length || level) Object.assign(out[a.id], { rewards, ...(level && { level }) });
  }
  return out;
}
/** 奖励写法“种类_编号_数量”，分号隔开：种类 1 道具，2 刻印，8 头像框，10 称号。 */
const prizes = s => (s || '').split(';').map(v => v.trim().split('_').map(Number)).filter(v => v[1]);
const json = f => JSON.parse(fs.readFileSync(path.join(archive, 'client', f), 'utf8').replace(/^\uFEFF/, '')).data;
/** 主线。chapters：旧式章节（全是对话），gift / flag 是客户端读进度用的计数编号；lines：2025 年起的新式章节。每集首通奖励按顺序排，gifts 是看满几集可领的奖励。 */
function exportStory() {
  const chapters = {}, lines = {};
  for (const [, head, body] of xml('RobotCoreDLL/AdventureStoryXMLInfo_chapterXMLClass.xml').matchAll(/<Chapter\s([^>]*)>([\s\S]*?)<\/Chapter>/g)) {
    const a = attributes(head), rows = tag => [...body.matchAll(new RegExp(`<${tag}\\s([^>]*)>`, 'g'))].map(m => attributes(m[1]));
    chapters[a.ID] = { title: a.Title, gift: +a.ChapterRewardFlagID, flag: +a.StoryRewardFlagID, stories: rows('PassStoryReward').filter(r => r.isFuture !== '1').map(r => ({ after: +r.PreUnlockStoryID, prizes: prizes(r.rewardinfo) })), gifts: rows('PassChapterReward').map(r => ({ need: +r.NeedPassStoryNum, prizes: prizes(r.rewardinfo) })) };
  }
  const dir = 'resource/appRes/update/MainStoryLine/Config/'; for (const c of json(dir + 'chapter.json')) lines[c.id] = { title: c.chaptername, after: c.needchapter, stories: [], gifts: [] };
  for (const p of json(dir + 'chapterpoint.json').sort((a, b) => a.order - b.order)) lines[p.chapterid].stories.push({ prizes: prizes(p.item) });
  for (const p of json(dir + 'chapterreward.json').sort((a, b) => a.order - b.order)) if (p.open) lines[p.chapterid].gifts[p.order - 1] = { need: p.param, prizes: prizes(p.item) };
  return { chapters, lines };
}
/** 钻石任务：每日、每周任务（kind 是统计什么，points 活跃度）和活跃度奖励。 */
function exportDaily() {
  const rows = f => [...xml(`RobotCoreDLL/DiamondTask2022XMLInfo_${f}.xml`).matchAll(/<item\s([^>]*)>/g)].map(m => attributes(m[1]));
  return { goals: rows('dailyTaskXMLClass').map(a => ({ id: +a.id, title: a.title, period: +a.time, kind: +a.tasktype, need: +a.value, points: prizes(a.rewardinfo)[0][2] })), gifts: rows('GiftxmlClass').map(a => ({ period: +a.type, need: +a.activity, prizes: prizes(a.rewardinfo), diamonds: +a.diamond })) };
}
const exportNatures = () => [...xml('RobotCoreDLL/NatureXMLInfo.xml').matchAll(/<item\s([^>]*)>/g)].map(m => attributes(m[1])).reduce((o, a) => (o[a.id] = [1, +a.m_attack, +a.m_defence, +a.m_SA, +a.m_SD, +a.m_speed], o), {});
/** 刷新点位和地图入口坐标。 */
function exportMaps() {
  const maps = {}; for (const m of xml('RobotCoreDLL/MapXMLInfo.xml').matchAll(/<map\s([^>]*)>/g)) { const a = attributes(m[1]); maps[a.id] = { name: a.name, x: +a.x || 480, y: +a.y || 300, spots: 0 }; }
  for (const m of xml('RobotCoreDLL/OgreXMLInfo.xml').matchAll(/<item\s([^>]*)>/g)) { const a = attributes(m[1]); if (maps[a.id]) maps[a.id].spots = (a.pList || '').split('|').filter(Boolean).length; }
  return maps;
}
/** 官方限时精灵：由客户端在固定时段自己放到地图上（MapProcess_1293、1567），点击时发挑战命令。权重记 0，不参加随机刷新。 */
const TIMED = { 1293: 3628, 1567: 4409 }, EVENTS = 77, RARE = 10;
/**
 * 每张地图的野生精灵 [精灵, 最低等级, 最高等级, 权重]。早期地图以 data/wild-pets.json 为准，再按官方图鉴补：
 * 图鉴写明所在地图、没有进化前形态、捕捉率大于 0 的算野生；早期地图只补写了“分布”的，其余多是 BOSS 或活动精灵。活动中心（77）是活动精灵的统一去处，不算。
 * 重画过的同名地图没有自己的精灵时沿用原地图。等级和权重是自定的：最高等级为进化等级的前一级，权重取捕捉率。
 */
function exportWild(maps, pets) {
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/wild-pets.json'), 'utf8')).maps, book = {}, wild = {};
  for (const m of xml('RobotCoreDLL/PetBookXMLInfo.xml').matchAll(/<Monster\s([^>]*)>/g)) {
    const a = attributes(m[1]), pet = pets[a.ID]; if (!pet || pet.from || !pet.catchRate) continue;
    for (const map of new Set([+a.mapID, a.Redirect === 'map' ? +a.Go : 0])) if (map && map !== EVENTS && maps[map]?.spots) (book[map] ??= []).push({ id: +a.ID, found: /[^-]/.test(a.Foundin || '') });
  }
  const levels = id => { const top = (pets[id].evolveLevel || 36) - 1; return [Math.max(1, top - 5), Math.max(1, top)]; };
  for (const [id, map] of Object.entries(maps)) {
    if (!map.spots) continue; const list = old[id] ? [...old[id]] : [], named = !old[id] && Object.keys(old).find(k => maps[k]?.name.trim() === map.name.trim()), [, min, max] = old[id]?.[0] || [];
    if (named) list.push(...old[named]);
    for (const p of book[id] || []) if (!list.some(e => e[0] === p.id) && (!old[id] || p.found)) list.push(old[id] ? [p.id, min, max, RARE] : [p.id, ...levels(p.id), TIMED[id] === p.id ? 0 : pets[p.id].catchRate]);
    if (list.length) wild[id] = list;
  }
  return wild;
}
/** 图鉴：收录的精灵、同精灵的不同形态、套装、座驾、等级奖励。 */
function exportBook(all) {
  const wear = all.find(v => v[0]?.itemObj).filter(v => v.itemObj.type), ids = mount => wear.filter(v => v.itemObj.type === 'mount' === mount).map(v => +v.id);
  const pets = [...xml('RobotCoreDLL/PetBookXMLInfo.xml').matchAll(/<Monster\s([^>]*)>/g)].map(m => +attributes(m[1]).ID), forms = {}, rewards = {}, levels = [];
  for (const m of xml('RobotCoreDLL/PetCompositioXmlInfo.xml').matchAll(/<item\s([^>]*)>/g)) { const a = attributes(m[1]); for (const id of numbers(a.allpet)) if (id !== +a.id) forms[id] = +a.id; }
  const suits = [...xml('RobotCoreDLL/SuitXMLInfo.xml').matchAll(/<item\s([^>]*)>/g)].map(m => numbers(attributes(m[1]).cloths)).filter(s => s.length), KIND = { Item: 'item', Monster: 'pet', Mintmark: 2, Skin: 'skin', ach: 'title', Head: 8, HeadFrame: 8 };
  const table = xml('RobotCoreDLL/SeerbookLevelXmlInfo.xml');
  for (const m of table.matchAll(/<Reward\s([^>]*)>([\s\S]*?)<\/Reward>/g)) { const a = attributes(m[1]); rewards[a.ID] = { ...(a.Type === '2' && { choose: true }), list: [...m[2].matchAll(/<(\w+)\s([^>]*)>/g)].map(x => { const y = attributes(x[2]); return [KIND[x[1]], +(y.BranchID || y.ID), +(y.Count || y.RuleID || 1)]; }) }; }
  for (const m of table.matchAll(/<Level\s([^>]*)>/g)) { const a = attributes(m[1]); levels[a.ID - 1] = { need: +a.ExpNeed, reward: +a.RewardID, flag: +a.UseValue, bit: +a.UseBit }; }
  return { pets: [...new Set(pets)], forms, suits, mounts: ids(true), cloths: ids(false), levels, rewards };
}
/** 推荐成就的分组和奖励，写在面板文件里：编号 → { rules: [[分支, 条目]], gifts: [[道具, 数量]] } */
function exportGroups() {
  const text = [...binaryAssets(path.join(archive, 'client/module/com/robot/module/app/AchievePanel_2013.swf'))].map(b => b.toString('utf8')).find(t => t.includes('<achievementGroup>')).replace(/<!--[\s\S]*?-->/g, ''), out = {};
  for (const m of text.matchAll(/<Group\s([^>]*)>([\s\S]*?)<\/Group>/g)) out[attributes(m[1]).Id] = { rules: [...m[2].matchAll(/<Achievement\s([^>]*)>/g)].map(x => attributes(x[1])).map(a => [+a.Branch, +a.Rule]), gifts: [...m[2].matchAll(/<Gift\s([^>]*)>/g)].map(x => attributes(x[1])).map(a => [+a.Id, +a.Count]) };
  return out;
}
/** 成就表：分支 → 大类、是否显示进度、各条目 [目标、点数、称号]；军衔所需点数。 */
function exportAchieve() {
  const branches = {}; let type = 0, c;
  for (const m of xml('RobotCoreDLL/AchieveXMLInfo.xml').matchAll(/<(type|Branch|Rule)\s([^>]*)>/g)) {
    const a = attributes(m[2]); if (m[1] === 'type') type = +a.ID; else if (m[1] === 'Branch') c = branches[a.ID] ??= { type, progress: a.isShowPro === '1', rules: [] };
    else if (!c.rules.some(r => r.id === +a.ID)) c.rules.push({ id: +a.ID, need: /^\d+$/.test(a.Threshold) ? +a.Threshold : a.Threshold, points: +a.AchievementPoint || 0, title: +a.SpeNameBonus || 0 });
  }
  return { branches, groups: exportGroups(), medals: [...xml('RobotCoreDLL/MedalsXMLInfo.xml').matchAll(/<medal\s([^>]*)>/g)].map(m => { const a = attributes(m[1]); return { name: a.title, need: +a.achievepoint }; }) };
}
/** 抗性等级表：hurt 伤害抗性、status 异常抗性，每级 [百分之几, 升到下一级要几颗宝石]。 */
function exportResist() {
  const text = xml('prexml/resistance.xml'), list = tag => [...text.matchAll(new RegExp(`<${tag}\\s([^>]*)>`, 'g'))].map(m => attributes(m[1])).map(a => [+a.present, +a.need || 0]); return { hurt: list('hurt'), status: list('resistance') };
}
/** 刻印与刻印宝石。刻印：type 0 能力、1 技能、3 全能、4 碎片；能力顺序是攻、防、特攻、特防、速、体。 */
function exportMarks() {
  const marks = {}, gems = {};
  for (const m of xml('RobotCoreDLL/CountermarkXMLInfo.xml').matchAll(/<MintMark\s([^>]*)>/g)) {
    const a = attributes(m[1]), o = marks[a.ID] = { name: a.Des, type: +a.Type }; if (+a.Quality) o.quality = +a.Quality; if (a.MonsterID?.trim()) o.pets = numbers(a.MonsterID); if (a.SalePrice) o.price = +a.SalePrice;
    if (o.type === 0) o.arg = numbers(a.Arg); if (o.type === 1) Object.assign(o, { effect: +a.Effect, arg: +a.Arg || 0, moves: numbers(a.MoveID) });
    if (o.type === 3) Object.assign(o, { base: numbers(a.BaseAttriValue), max: numbers(a.MaxAttriValue), grade: +a.Grade || 15, ...(+a.MintmarkClass && { series: +a.MintmarkClass }), ...(a.ExtraAttriValue && { extra: numbers(a.ExtraAttriValue) }), ...(+a.TotalConsume && { cost: +a.TotalConsume }) });
  }
  for (const m of xml('RobotCoreDLL/GemsXMLInfo.xml').matchAll(/<Gem\s([^>]*)>([\s\S]*?)<\/Gem>/g)) { const a = attributes(m[1]); gems[a.ID] = { name: a.Name, kind: +a.Category, lv: +a.Lv, worth: +a.EquitLv1Cnt1 || 0, next: +a.UpgradeGemId || 0, chance: +a.InlayProb / 100, lose: [+a.FailCompensateStart, +a.FailCompensateEnd], effects: [...m[2].matchAll(/<Effect\s([^>]*)>/g)].map(e => attributes(e[1])).map(e => [+e.EffectId, numbers(e.Param)]) }; }
  return { marks, gems };
}
/** 服装的加成。套装：整套穿上才有；单件：自己就有。stats 顺序体、攻、防、特攻、特防、速。只限玩家对战（Occasion 1）的不要。 */
function exportGear() {
  const suits = {}, parts = {}, PERCENT = '630', FIXED = '631', hpFirst = v => [v[5], ...v.slice(0, 5)], NONE = [0, 0, 0, 0, 0, 0];
  for (const m of xml('RobotCoreDLL/ItemSeXMLInfo.xml').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<Equip\s([^>]*)>([\s\S]*?)<\/Equip>/g)) {
    const a = attributes(m[1]); if (a.Occasion === '1') continue; const r = attributes([...m[2].matchAll(/<Rank\s([^>]*)>/g)].at(-1)[1]), stats = numbers(r.Attribute), [acc, dodge] = numbers(r.OtherAttribute);
    if (stats.some(Boolean) || acc || dodge || r.EquipNewseId) parts[a.ItemID] = { name: a.Name, stats, ...(r.AddWay === '1' && { percent: true }), ...(acc && { acc }), ...(dodge && { dodge }) };
    if (!+a.SuitID) continue; if (suits[a.SuitID]) { suits[a.SuitID].cloths.push(+a.ItemID); continue; }
    // 新套装把数值写在 AddArgs（开头 0 固定值、1 百分比），老套装写在 630、631 号效果的参数里
    const add = numbers(a.AddArgs || ''), old = a.SuitEffectID === PERCENT || a.SuitEffectID === FIXED ? numbers(a.SuitEffectArgs) : null, pets = numbers(a.MonID || '').filter(Boolean);
    suits[a.SuitID] = { id: +a.SuitID, cloths: [+a.ItemID], stats: add.length === 7 ? hpFirst(add.slice(1)) : old?.length === 6 ? hpFirst(old) : NONE, ...((add.length === 7 ? add[0] === 1 : a.SuitEffectID === PERCENT) && { percent: true }), ...(pets.length && { pets }) };
  }
  return { suits: Object.values(suits), parts };
}
/**
 * S 级精灵关卡（2021 年 7 月起的那套模板）。每只三档关卡，levels 依次是简单、困难、地狱：out 给几个因子，rules 用哪几条规则，foes 每场的 [对手, 1 单精灵 2 多精灵, 难度档 1～6, 官方说明]。
 * rules：[种类, 参数...]，种类见 src/spet.cjs。progress、times、fails、gain 是面板来读的计数器编号。sweep 是每档扫荡能用的三种道具。
 * factors 是因子背包里的兑换表：因子 → 精灵，要几个，前置形态，一个账号能不能换多只。
 */
function exportSpet(pets, all) {
  const goods = new Map(all.find(v => v[0]?.productID).map(g => [+g.productID, [+g.price, +g.itemID]]));
  const one = (body, tag) => attributes(body.match(new RegExp(`<${tag}\\s([^>]*)>`))?.[1] || ''), ids = s => numbers((s || '').replaceAll('_', ' ')), designs = {}, factors = {};
  for (const m of xml('RobotCoreDLL/NewSuperdesignXmlInfo_xmlClass1.xml').matchAll(/<Design\s([^>]*)>([\s\S]*?)<\/Design>/g)) {
    const a = attributes(m[1]), prize = one(m[2], 'Reward'), c = one(m[2], 'Configure'), rules = {}; if (!pets[prize.MonsterID]) continue;
    for (const x of m[2].matchAll(/<Rule\s([^>]*)>/g)) { const v = attributes(x[1]); rules[v.ID] = [+v.MouldID, ...numbers(v.Args)]; }
    const levels = ['Easy', 'Normal', 'Hard'].map(k => { const [, head, body] = m[2].match(new RegExp(`<${k}Battle\\s([^>]*)>([\\s\\S]*?)</${k}Battle>`)), h = attributes(head); return { out: +h.Out, rules: numbers(h.RuleID), foes: [...body.matchAll(/<Task\s([^>]*)>/g)].map(x => { const t = attributes(x[1]); return [+t.BattleBoss, +t.BattleType, +t.Battlelevel, t.Desc.replace(/^【|】$/g, '')]; }) }; });
    const sweep = one(m[2], 'Sweep'), sold = (ids, ex) => numbers(ids || '').map((id, i) => [id, ...goods.get(id) || [], ex?.[i] || 0]);
    designs[a.ID] = { shop: { exchange: sold(c.ExchangeProductID, numbers(c.ExchangeID || '')), sweep: sold(sweep.ProductID) }, name: a.Desc.replace(/^\d+\s*/, ''), pet: +prize.MonsterID, item: +prize.ItemID, mark: +prize.MintMarkID || 0, gain: +prize.GainValue, limit: +c.Times, progress: +c.ProgressValue, times: +c.TimeValue, fails: +c.FailTimes, price: { mark: +c.Exchange_mintmark || 0, trait: +c.Exchange_newse || 0, fifth: +c.Exchange_moves || 0 }, rules, levels, sweep: (one(m[2], 'Sweep').ItemID || '').trim().split(/\s+/).map(ids) };
  }
  for (const m of xml('RobotCoreDLL/SpiritFragmentXmlInfo.xml').matchAll(/<Fragment\s([^>]*)>/g)) { const a = attributes(m[1]); if (pets[a.MonsterID]) factors[a.ID] = { pet: +a.MonsterID, cost: +a.PetConsume, trait: +a.NewseConsume || 0, traits: ids(a.effectId).filter(Boolean), fifth: +a.MoveID ? +a.MovesConsume || 0 : 0, need: +a.NeedmonID || 0, once: a.PetLimit === '1' }; }
  return { designs, factors };
}
/** 魂印说明：精灵 → { tips, gift 直接加的能力值 }。升级后的版本（intensify、isAdv、from）和要另外激活的不要。 */
function exportSouls() {
  const { gift } = require('../src/soul-gift.cjs'), rows = {}, out = {}, plain = s => s.replace(/&nbsp;?/g, '').replace(/&#x?[0-9A-F]+;/gi, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  for (const m of xml('prexml/effectIcon.xml').matchAll(/<effect\s([^>]*)>/g)) { const a = attributes(m[1]); if (!a.petId || !a.tips || a.intensify || a.limitedType) continue; for (const id of a.petId.split('/')) (rows[id] ??= []).push(a); }
  for (const [id, list] of Object.entries(rows)) {
    const a = list.sort((x, y) => (x.isAdv ? 1 : 0) - (y.isAdv ? 1 : 0) || (x.from ? 1 : 0) - (y.from ? 1 : 0) || x.Id - y.Id)[0], tips = plain(a.tips), stats = [0, 0, 0, 0, 0, 0];
    for (const s of tips.split(/[|；;。]/)) gift(s)?.forEach((n, i) => { stats[i] += n; }); out[id] = { tips, ...(stats.some(Boolean) && { gift: stats }) };
  }
  return out;
}
/** 精灵王的试炼：kings 按序号 1～18，每位三档；swaps 是兑换表里的编号，换精灵的带特性、第五技能、专属刻印。编号 206～222 官方面板不显示，跳过。 */
function exportTrial(pets) {
  const body = xml('RobotCoreDLL/PveElvenKingTrialXmlInfo.xml'), all = (text, tag) => [...text.matchAll(new RegExp(`<${tag}\\s([^>]*)>`, 'g'))].map(m => attributes(m[1])), split = (s, by) => String(s).split(by).map(Number);
  const rewards = Object.fromEntries(all(body, 'reward').map(r => [r.id, [+r.realid, +r.realcnt]])), kings = {}, swaps = {};
  for (const a of all(body, 'item')) {
    const k = kings[a.mon] ??= { pet: +a.bosslist, day: +a.unlimite, levels: [] }, odds = split(a.exrewardpro, '|');
    k.levels[a.difficulty - 1] = { base: rewards[a.bsreward], extra: split(a.exreward, '|').map((id, i) => [...rewards[id], odds[i]]) };
  }
  for (const a of all(xml('RobotCoreDLL/ExchangeCitXMLInfo.xml').replace(/<!--[\s\S]*?-->/g, ''), 'item')) {
    const pet = a.Subtag === '2' && !(a.id >= 206 && a.id <= 222); if (!pet && a.Subtag !== '4') continue; if (pet && !pets[a.realid]) continue;
    swaps[a.id] = { item: +a.coinid, price: +a.price, ...pet ? { pet: +a.realid, mark: split(a.monappend, '_')[2] } : { mark: +a.realid } };
  }
  return { kings, swaps };
}
/** 官方道具说明里“开启后可获得甲*2、乙*3”的那种礼包，按名字对回编号。 */
function boxes(all) {
  const ids = new Map([['赛尔豆', 1], ['经验值', 3]]); for (const { id, itemObj: o } of all.find(v => v[0]?.itemObj)) if (o.Name && !ids.has(o.Name.trim())) ids.set(o.Name.trim(), id);
  const text = Object.fromEntries([...xml('RobotCoreDLL/ItemTipXMLInfo.xml').matchAll(/<item\s([^>]*)>/g)].map(m => attributes(m[1])).map(a => [a.id, a.des]));
  return id => text[id].split('开启后可获得')[1].split('、').map(v => { const [name, n] = v.split('*'), item = ids.get(name); if (!item) throw new Error(`礼包 ${id} 里的“${name}”对不上道具`); return [+item, +n]; });
}
/** 经验训练场、学习力战场、勇者之塔，按客户端命令里的编号。每层：对手，产出 [道具, 数量]，几回合内通关开放扫荡，首领累计打败 need 次送的精灵。box 是每天的礼包。 */
function exportTowers(box) {
  const split = s => s.split('_').map(Number), of = (file, gift) => ({ box: box(gift), floors: [...xml(`RobotCoreDLL/${file}.xml`).matchAll(/<item\s([^>]*)>/g)].map(m => attributes(m[1])).map(a => {
    const n = split(a.rewardnum), pet = parseInt(a.bigbossid); return { foes: split(a.bosslist), out: split(a.rewardid).map((id, i) => [id, n[i]]), rounds: +a.raidunlockarg, ...(pet && { pet, need: +a.bossgetarg }) }; }) });
  return { 115: of('Learningpower_towerXmlInfo', 2300006), 116: of('Exp_towerXmlInfo', 2300005), 117: of('BraveTowerXmlInfo', 2300078) };
}
/** 星愿漂流瓶。signs：每周第几次签到得什么；wishes：连着失败几次时的成功率（千分之几）、奖品 [道具, 数量, 权重]；goods：星愿石兑换，count 是面板读的计数编号，reset 为 2 的每周重置，其余一直有效。 */
function exportWish(box) {
  const rows = [...xml('RobotCoreDLL/WishFloatingBottleXMLInfo.xml').matchAll(/<item\s([^>]*)>/g)].map(m => attributes(m[1])), split = s => s.split('_').map(Number), goods = {};
  for (const a of [...xml('RobotCoreDLL/ExchangeCitXMLInfo.xml').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<item\s([^>]*)>/g)].map(m => attributes(m[1]))) if (a.shopid === '4') goods[a.id] = { ...(a.type === '4' ? { pet: +a.realid } : { item: +a.realid, n: +a.count || 1 }), price: +a.price, count: +a.UserInfoId, limit: +a.LimitCnt, reset: +a.Limittype };
  return { signs: rows.filter(a => a.type === '1').map(a => box(a.signrealid)), wishes: rows.filter(a => a.type === '2').map(a => { const n = split(a.wishoutput), rate = split(a.rate); return { odds: split(a.prob), prizes: split(a.wishrealid).map((id, i) => [id, n[i], rate[i]]) }; }), goods };
}
/**
 * S 级活动模板（SActivity* 面板）。designs 按活动编号：tasks 是各关（mould 关卡种类，args 规则参数，forever、daily 是面板来读的计数编号，bosses 对手），
 * value 是通关进度的编号；power 是拿到精灵后的能力提升（刻印、特性、第五技能用 item 换，gain 是领取情况的编号，times 是今天挑战次数的编号）。
 * tickets 是通行证小关卡（配置里的 NotPassMould，打赢两只给 item 这种通行证），只有部分活动有。
 * probs 是能力提升掉道具的数量和概率：三个对手依次占两个数量（最少、最多）。
 */
function exportSActivity(pets) {
  const body = xml('RobotCoreDLL/SActivityMainAndUpPanelXMLInfo.xml'), designs = {}, probs = {}, tag = (text, name) => attributes(text.match(new RegExp(`<${name}\\s([^>]*)>`))?.[1] || '');
  for (const m of body.matchAll(/<ProbID\s([^>]*)>/g)) { const a = attributes(m[1]); probs[a.ID] = { count: numbers(a.ProbNum), odds: numbers(a.Prob) }; }
  for (const m of body.matchAll(/<Design\s([^>]*)>([\s\S]*?)<\/Design>/g)) {
    const a = attributes(m[1]), head = tag(m[2], 'Tasks'), power = m[2].match(/<Power>([\s\S]*?)<\/Power>/)?.[1] || '', c = tag(power, 'Cehua'), h = tag(power, 'Houtai'), cover = m[2].match(/<Cover>([\s\S]*?)<\/Cover>/)?.[1] || '', front = tag(cover, 'Cehua'), back = tag(cover, 'Houtai');
    const pass = m[2].match(/<NotPassMould>([\s\S]*?)<\/NotPassMould>/)?.[1] || '', pc = tag(pass, 'Cehua'), ph = tag(pass, 'Houtai');
    if (!head.TaskValue || !pets[c.MonsterID]) continue;
    const tasks = [...m[2].matchAll(/<Mould>([\s\S]*?)<\/Mould>/g)].map(x => { const q = tag(x[1], 'Cehua'), s = tag(x[1], 'Houtai'); return { id: +q.TaskId, mould: +q.MouldId || 0, args: numbers(q.Args), forever: numbers(s.Forever), daily: numbers(s.Daily), bosses: numbers(q.BossId), ...(+q.ResType && { res: +q.ResType }) }; }).sort((x, y) => x.id - y.id);
    designs[a.ID] = { name: (a.Desc || '').replace(/^\d+\s*/, ''), style: +head.Style, value: +head.TaskValue, tasks, ...(pass && { tickets: { args: numbers(pc.Args), forever: numbers(ph.Forever), daily: numbers(ph.Daily), bosses: numbers(pc.BossId), item: +pc.Items } }), evolve: +back.SuperEvolveID || 0, origin: +front.OriginMonsterID || +back.OriginMonsterID || 0, power: { pet: +c.MonsterID, mark: +c.MintmarkID || 0, se: +h.NewSeID || 0, item: +c.ItemID, count: numbers(c.ItemCount), prob: +c.ProbID, gain: +h.GainValue, times: +h.TimesValue, normal: +c.NotVipTimes } };
  }
  return { designs, probs };
}
/** 泰坦矿洞。modes 依次是三种难度：guards、leader 对手，guard、miners.out、last 是 [基础奖励, 额外奖励（抽一个）]，map 的 show 是 [出现几格, 奖励]；rewards：奖励编号 → [种类（1 道具，2 刻印）, 编号, 数量]。 */
function exportTitan() {
  const body = xml('RobotCoreDLL/NewTaiTanHoleXmlInfo.xml').replace(/<!--[\s\S]*?-->/g, ''), all = (text, tag) => [...text.matchAll(new RegExp(`<${tag}\\s([^>]*)>`, 'g'))].map(m => attributes(m[1])), split = (s, by) => String(s).trim().split(by).map(Number), steps = all(body, 'titanlode'), modes = [];
  for (const mode of ['1', '2', '3']) {
    const [guard, miners, dig, last] = ['1', '2', '3', '4'].map(n => steps.find(a => a.mode === mode && a.step === n)), out = a => [+a.bsrewardid, split(a.exrewardid, '|')], [rounds, count] = split(miners.passarg, ' '), m = body.match(new RegExp(`<map id="${dig.mapid}"([^>]*)>([\\s\\S]*?)</map>`)), size = attributes(m[1]);
    modes.push({ guards: split(guard.cltboss, ' '), guard: out(guard), miners: { pet: +miners.cltboss, rounds, count, out: out(miners) }, steps: +dig.passarg, map: { size: +size.maxcnt, cols: +size.colcnt, show: all(m[2], 'Show').map(a => [+a.randomcnt, +a.rewardid]) }, leader: +last.cltboss, hold: +last.passarg, last: out(last) });
  }
  return { modes, rewards: Object.fromEntries(all(body, 'reward').map(a => [a.id, [+a.type, +a.realid, +a.realcnt]])) };
}
/** 六界神王殿。levels：每种难度一位三星、全部三星各给几个界神印记；goods：六种兑换，面板上的数量是 count。 */
function exportKings() {
  const list = (file, tag) => [...xml(`RobotCoreDLL/${file}.xml`).replace(/<!--[\s\S]*?-->/g, '').matchAll(new RegExp(`<${tag}\\s([^>]*)>`, 'g'))].map(m => attributes(m[1])), count = [10, 10, 1, 1, 1, 1];
  return { levels: list('SixKingOfGodPalaceXMLInfo', 'Module').filter(a => a.reward).map(a => ({ each: +a.reward, all: +a.extraReward })), goods: list('ExchangeCitXMLInfo', 'item').filter(a => a.coinid === '1721558').map((a, i) => ({ item: +a.realid, n: count[i], price: +a.price * count[i] })) };
}
function run() {
  fs.mkdirSync(generated, { recursive: true }); const all = [...tables()], moves = exportMoves(all), pets = exportPets(), maps = exportMaps();
  let missing = 0; for (const p of Object.values(pets)) for (const [id] of p.moves) if (!moves[id]) missing++;
  const stones = exportStones(moves, stoneLevels());
  for (const [n, v] of Object.entries({ gear: exportGear(), moves, pets, types: exportTypes(), effects: exportEffects(), kinds: exportKinds(), items: exportItems(), shop: exportShop(all), evolutions: exportEvolutions(), tonics: exportTonics(all), mines: exportMines(all), traits: exportTraits(), essences: exportEssences(all), care: exportCare(all), natures: exportNatures(), maps, wild: exportWild(maps, pets), book: exportBook(all), achieve: exportAchieve(), tasks: exportTasks(all), story: exportStory(), daily: exportDaily(), resist: exportResist(), souls: exportSouls(), sactivity: exportSActivity(pets), marks: exportMarks(), stones, spet: exportSpet(pets, all), trial: exportTrial(pets), towers: exportTowers(boxes(all)), wish: exportWish(boxes(all)), titan: exportTitan(), kings: exportKings() })) fs.writeFileSync(path.join(generated, n + '.json'), JSON.stringify(v));
  require('./super-evolution.cjs').run(); require('../src/archive-check.cjs').stamp(generated);
  console.log(`精灵 ${Object.keys(pets).length}，技能 ${Object.keys(moves).length}，可学技能里缺定义的 ${missing}`);
}
module.exports = { run, tables }; if (require.main === module) run();
