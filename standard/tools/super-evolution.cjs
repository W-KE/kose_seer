'use strict';
/** 导出官方超进化表。单独成一个文件：旧的 generated 目录里没有这份数据时，src/super-evolution.cjs 会自己补导。 */
const fs = require('node:fs'), path = require('node:path'), { archive, client, generated } = require('../src/config.cjs');
const FILE = path.join(generated, 'super-evolution.json');
const read = f => fs.readFileSync(path.join(archive, 'data', f), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const attributes = s => Object.fromEntries([...s.matchAll(/([\w.]+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2].trim()]));
/** entries：[{ id, from, to, bit, items: [[道具, 数量]] }]；paid：物品表标了 IsMidle 的（“一键”“直接”“优惠”这类付费道具）；noIcon：归档里没有图标的材料。 */
function superEvolution() {
  const entries = [...read('RobotCoreDLL/SuperEvoXMLInfo.xml').matchAll(/<SuperEvolve\s([^>]*?)(?:\/>|>([\s\S]*?)<\/SuperEvolve>)/g)].map(m => {
    const a = attributes(m[1]); return { id: +a.ID, from: a.Origin.split(/\s+/).map(Number), to: +a.Target, bit: +a.BitSetId || 0, items: [...(m[2] || '').matchAll(/<Item\s([^>]*)>/g)].map(x => attributes(x[1])).map(x => [+x.ID, +x.Count]) };
  });
  const used = new Set(entries.flatMap(e => e.items.map(i => i[0]))), paid = [], icons = ['doodle', 'petItem'].map(d => path.join(client, 'resource/item', d, 'icon'));
  for (const m of read('Login2015/ClothXMLInfo.xml').matchAll(/<Item\s([^>]*)>/g)) { const a = attributes(m[1]); if (a.IsMidle === '1' && used.has(+a.ID)) paid.push(+a.ID); }
  return { entries, paid, noIcon: [...used].filter(id => !icons.some(d => fs.existsSync(path.join(d, id + '.swf')))) };
}
function run() { fs.mkdirSync(generated, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(superEvolution())); }
module.exports = { FILE, run }; if (require.main === module) run();
