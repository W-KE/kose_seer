'use strict';
/**
 * 让实验室的精灵进化仓显示超进化。进化仓只列出 EvolvFlag 不为 0 的精灵，再按这个编号到进化表里取分支；
 * 这两张表都嵌在 RobotCoreDLL 里，发送时给能超进化的精灵写上新编号，并在进化表末尾补上分支。归档里的原文件不动。
 */
const Abc = require('./abc.cjs'), P = require('./pets.cjs'), { branches } = require('./super-evolution.cjs');
const FILE = '/dll/RobotCoreDLL.swf', BINARY = 87, HEAD = 6, FLAG = 100000, END = '</CondEvolves>';
const flagOf = id => FLAG + +id;
const evolveXml = () => Object.entries(branches).map(([id, list]) => `<Evolve ID="${flagOf(id)}">${[...(P.evolutions[P.pets[id].evolveFlag] || []), ...list].map(b => `<Branch MonTo="${b.to}"${b.item ? ` EvolvItem="${b.item}" EvolvItemCount="${b.count}"` : ''} />`).join('')}</Evolve>\r\n`).join('');
function petXml(text) {
  let left = Object.keys(branches).length;
  const out = text.replace(/<Monster ID="(\d+)"[^>]*>/g, (tag, id) => { if (!branches[id]) return tag; left--; return tag.replace(/\sEvolvFlag="\d*"/, '').replace(/\s*(\/?>)$/, ` EvolvFlag="${flagOf(id)}"$1`); });
  if (left) throw new Error('精灵表与预期不同'); return out;
}
/** raw 为官方 DLL 原文，返回改好的 DLL。 */
function fix(raw) {
  const swf = Abc.open(raw), edits = [], put = (t, text) => edits.push(Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, HEAD), Buffer.from(text)])));
  for (const t of Abc.tags(swf.body)) {
    if (t.code !== BINARY) continue; const d = t.data;
    if (d.includes(END)) { const s = d.toString('utf8', HEAD), at = s.lastIndexOf(END); put(t, s.slice(0, at) + evolveXml() + s.slice(at)); } else if (d.includes('<Monster ID="1" DefName=')) put(t, petXml(d.toString('utf8', HEAD)));
  }
  if (edits.length !== 2) throw new Error('没有找到精灵表和进化表'); return swf.close(Abc.splice(swf.body, edits));
}
module.exports = { FILE, flagOf, fix };
