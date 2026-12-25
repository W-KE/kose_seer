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
      from: +a.EvolvesFrom || 0, to: +a.EvolvesTo || 0, evolveLevel: +a.EvolvingLv || 0, evolveFlag: +a.EvolvFlag || 0, gender: +a.Gender || 0, moves: [...learn.matchAll(/<Move\s([^>]*)>/g)].map(y => { const z = attrs(y[1]); return [+z.ID, +z.LearningLv]; }) };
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
  for (const g of goods) { const id = +g.itemID, o = info.get(id); if (prop(id)) diamonds[g.productID] = { item: id, price: g.price }; else if (o?.ExchangeType === '1' && prop(+o.ExchangeOutId)) diamonds[g.productID] = { item: +o.ExchangeOutId, mid: id, price: g.price }; }
  return { coins, diamonds, max };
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
  for (const [n, v] of Object.entries({ moves, pets, types: exportTypes(), effects: exportEffects(), items: exportItems(), shop: exportShop(all), natures: exportNatures(), maps: exportMaps() })) fs.writeFileSync(path.join(generated, n + '.json'), JSON.stringify(v));
  console.log(`精灵 ${Object.keys(pets).length}，技能 ${Object.keys(moves).length}，可学技能里缺定义的 ${missing}`);
}
module.exports = { run }; if (require.main === module) run();
