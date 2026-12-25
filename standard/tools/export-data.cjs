'use strict';
/**
 * 从官方客户端归档导出服务端要用的精灵、技能、道具、商店数据到 generated/。
 * 技能表在 RobotCoreDLL 里，是 zlib 压缩的 AMF3 数组；精灵表是 XML。
 */
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), { archive, generated } = require('../src/config.cjs');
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
function readAmf3(b) {
  let p = 0; const strings = [], objects = [], traits = [];
  const u29 = () => { let v = 0; for (let i = 0; i < 3; i++) { const c = b[p++]; v = v << 7 | c & 127; if (c < 128) return v; } return v << 8 | b[p++]; };
  const str = () => { const n = u29(); if (!(n & 1)) return strings[n >> 1]; const s = b.toString('utf8', p, p += n >> 1); if (s) strings.push(s); return s; };
  const value = () => {
    const t = b[p++];
    switch (t) {
      case 0: case 1: return null; case 2: return false; case 3: return true;
      case 4: { const v = u29(); return v & 0x10000000 ? v - 0x20000000 : v; }
      case 5: p += 8; return b.readDoubleBE(p - 8);
      case 6: return str();
      case 9: { const n = u29(); if (!(n & 1)) return objects[n >> 1]; const a = []; objects.push(a); for (let k; (k = str());) a[k] = value(); for (let i = 0; i < n >> 1; i++) a.push(value()); return a; }
      case 10: {
        const n = u29(); if (!(n & 1)) return objects[n >> 1]; let tr;
        if (!(n & 2)) tr = traits[n >> 2]; else { tr = { dynamic: !!(n & 8), name: str(), keys: [] }; for (let i = 0; i < n >> 4; i++) tr.keys.push(str()); traits.push(tr); }
        const o = {}; objects.push(o); for (const k of tr.keys) o[k] = value(); if (tr.dynamic) for (let k; (k = str());) o[k] = value(); return o;
      }
      default: throw new Error(`AMF3 类型 ${t} 不支持`);
    }
  };
  return value();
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
      from: +a.EvolvesFrom || 0, to: +a.EvolvesTo || 0, evolveLevel: +a.EvolvingLv || 0, evolveFlag: +a.EvolvFlag || 0, gender: +a.Gender || 0, ...(a.IsFuseMon === '1' && { fused: true }), moves: [...learn.matchAll(/<Move\s([^>]*)>/g)].map(y => { const z = attrs(y[1]); return [+z.ID, +z.LearningLv]; }) };
  }
  return pets;
}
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
const exportEffects = () => Object.fromEntries([...Object.entries(EXTRA_EFFECTS).map(([id, args]) => [id, { args, info: '' }]), ...[...xml('prexml/effectInfo.xml').matchAll(/<Effect\s([^>]*)>/g)].map(m => { const a = attributes(m[1]); return [a.id, { args: +a.argsNum || 0, info: a.info }]; })]);
/** 对战里能用的药剂：回复体力、回复技能次数、解除异常。300705 只对一只特定精灵有效，不收。 */
function exportItems() {
  const items = {}; for (const m of xml('RobotCoreDLL/ItemFilterXMLInfo.xml').matchAll(/<Item\s([^>]*)>/g)) { const a = attributes(m[1]); if (a.ID !== '300705' && (a.HP || a.PP || a.RemoveMonStat !== undefined)) items[a.ID] = { name: a.Name, hp: +a.HP || 0, pp: +a.PP || 0, ...(a.RemoveMonStat !== undefined && { cure: [+a.RemoveMonStat] }) }; }
  return items;
}
/**
 * 商店：赛尔豆价格与持有上限取自物品表，钻石商品取自商品表，只收 300001~300999 的精灵道具。
 * 多数钻石商品买到的是“中间物品”，客户端随后再用 45775 换成实物（mid → item）。
 */
function exportShop(all) {
  const items = all.find(v => v[0]?.itemObj), goods = all.find(v => v[0]?.productID); if (!items || !goods) throw new Error('主程序里没有找到物品表或商品表');
  const info = new Map(items.map(v => [+v.id, v.itemObj])), prop = id => id > 300000 && id < 301000, coins = {}, max = {}, diamonds = {};
  for (const [id, o] of info) if (prop(id)) { max[id] = +o.Max || 999; if (+o.Price > 0 && +o.Price < 999999999) coins[id] = +o.Price; }
  for (const g of goods) { if (!(g.price > 0)) continue; const id = +g.itemID, o = info.get(id); if (prop(id)) diamonds[g.productID] = { item: id, price: g.price }; else if (o?.ExchangeType === '1' && prop(+o.ExchangeOutId)) diamonds[g.productID] = { item: +o.ExchangeOutId, mid: id, price: g.price }; else if (+o?.ExchangeId > 0 && prop(+o.TargetId)) diamonds[g.productID] = { item: +o.TargetId, mid: id, price: g.price, exchange: +o.ExchangeId }; }
  return { coins, diamonds, max };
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
/** 只有刷新点位和地图入口坐标；哪张图出什么精灵官方只存在服务端。 */
function exportMaps() {
  const maps = {}; for (const m of xml('RobotCoreDLL/MapXMLInfo.xml').matchAll(/<map\s([^>]*)>/g)) { const a = attributes(m[1]); maps[a.id] = { name: a.name, x: +a.x || 480, y: +a.y || 300, spots: 0 }; }
  for (const m of xml('RobotCoreDLL/OgreXMLInfo.xml').matchAll(/<item\s([^>]*)>/g)) { const a = attributes(m[1]); if (maps[a.id]) maps[a.id].spots = (a.pList || '').split('|').filter(Boolean).length; }
  return maps;
}
function run() {
  fs.mkdirSync(generated, { recursive: true }); const all = [...tables()], moves = exportMoves(all), pets = exportPets();
  let missing = 0; for (const p of Object.values(pets)) for (const [id] of p.moves) if (!moves[id]) missing++;
  for (const [n, v] of Object.entries({ moves, pets, types: exportTypes(), effects: exportEffects(), items: exportItems(), shop: exportShop(all), evolutions: exportEvolutions(), tonics: exportTonics(all), mines: exportMines(all), traits: exportTraits(), essences: exportEssences(all), care: exportCare(all), natures: exportNatures(), maps: exportMaps(), tasks: exportTasks(all), story: exportStory(), daily: exportDaily() })) fs.writeFileSync(path.join(generated, n + '.json'), JSON.stringify(v));
  console.log(`精灵 ${Object.keys(pets).length}，技能 ${Object.keys(moves).length}，可学技能里缺定义的 ${missing}`);
}
module.exports = { run }; if (require.main === module) run();
