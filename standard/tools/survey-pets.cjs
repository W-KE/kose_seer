'use strict';
/**
 * 清点精灵的来源：每只现在能从哪里得到，官方当年从哪里给，补上一只能连带解锁几只。
 * 明细写到 generated/pets-sources.tsv（可用表格软件打开）和 pets-sources.json。用法：npm run pets，加 -- --doc 会同时更新 PETS.md 里的表。
 * “现在能得到”见 obtainable.cjs。官方来源只从客户端的表里推，推不出来的写“不明”，不猜。
 */
const fs = require('node:fs'), path = require('node:path'), { archive, client, generated } = require('../src/config.cjs'), { obtainable } = require('./obtainable.cjs'), { tables: amf } = require('./export-data.cjs');
const KINDS = ['野外', 'BOSS', '活动', '兑换', '付费'], UNKNOWN = '不明', DOC = path.join(__dirname, '../PETS.md');
const attrs = s => Object.fromEntries([...s.matchAll(/([\w.]+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2].trim()])), uniq = a => [...new Set(a)];
/** 归档里一张表的某种标签。past 为真时连注释掉的往期也收。 */
const rows = (dir, file, tag, past) => { const s = fs.readFileSync(path.join(dir, file), 'utf8'); return [...(past ? s : s.replace(/<!--[\s\S]*?-->/g, '')).matchAll(new RegExp(`<${tag}\\s([^>]*)>`, 'g'))].map(m => attrs(m[1])); }, core = (file, tag, past) => rows(path.join(archive, 'data/RobotCoreDLL'), file + '.xml', tag, past);
/** 活动明细用 npm run events 的结果，没有或过时了就先扫一遍；--doc 只管自己的文档，不能让它顺带改写 EVENTS.md。 */
function readEvents() {
  const file = path.join(generated, 'events.json'), time = f => fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0;
  if (time(file) < Math.max(time(path.join(__dirname, 'survey-events.cjs')), time(path.join(generated, 'pets.json')))) { console.log('先清点活动…'); const argv = process.argv; process.argv = argv.filter(a => a !== '--doc'); require('./survey-events.cjs'); process.argv = argv; } return JSON.parse(fs.readFileSync(file, 'utf8')).events;
}
/** 图鉴把这些指到官网下载新版客户端，等于没说怎么得到；功勋商店是拿功勋换。 */
const ELSEWHERE = 'FinalActivityPanel', MALL = 'PveRewardMallMainPanel', EVENTS_MAP = 77, ARENA = /武斗场|武道场|之门|七星殿|宫$/, SOLD = new Set(['sale', 'monthly']);
/** 商品名就是“一键获得某某”的：能花钱直接买到这只。 */
const DIRECT = /^(?:一键|直接|至尊|立即|快速|全价|特惠|优惠)?(?:获得|购买|领取|获取)(?:极品|满级|100级)?(.+?)(?:的精元|精元|精灵)?$/;
/** 官方来源的线索：精灵 → [{ kind, why }]。notes 是图鉴里“已绝版”“仅限微端”之类的原话。 */
function official(R, events) {
  const { P } = R, clues = new Map(), notes = new Map(), add = (id, kind, why) => { if (!P.pets[id]) return; if (!clues.has(+id)) clues.set(+id, []); const l = clues.get(+id); if (!l.some(c => c.kind === kind && c.why === why)) l.push({ kind, why }); };
  const sold = new Set(events.filter(e => SOLD.has(e.kind)).flatMap(e => [e.panel, ...e.members || []]).map(n => n.toLowerCase())), nature = panel => panel === MALL ? '兑换' : sold.has(panel.toLowerCase()) ? '付费' : '活动';
  for (const [map, list] of Object.entries(P.wild)) for (const [id] of list) add(id, '野外', P.maps[map]?.name || map);
  for (const b of R.bosses) add(b.pet, 'BOSS', '赛尔先锋队');
  for (const a of rows(path.join(archive, 'data/RobotAppDLL'), 'PioneerTaskModel.xml', 'spt')) add(a.petID, 'BOSS', '赛尔先锋队');
  for (const a of core('PetBookXMLInfo', 'Monster')) {
    const pet = P.pets[a.ID], where = /[^-]/.test(a.Foundin || '') ? a.Foundin : '', say = a.Go?.split(';').find(v => /[\u4e00-\u9fff]/.test(v)); if (!pet) continue;
    if (where && ARENA.test(where)) add(a.ID, 'BOSS', `图鉴：${where}`); else if (where && pet.catchRate && !pet.from) add(a.ID, '野外', `图鉴：${where}`);
    if (+a.mapID === EVENTS_MAP) add(a.ID, '活动', '图鉴：活动中心');
    if (say) { notes.set(+a.ID, say); if (/SPT/.test(say)) add(a.ID, 'BOSS', `图鉴：${say}`); else if (/活动|签到/.test(say) && !/下架/.test(say)) add(a.ID, '活动', `图鉴：${say}`); } if (a.Go?.includes(ELSEWHERE)) notes.set(+a.ID, '图鉴只指到官网的新版客户端');
  }
  for (const e of events) if (!e.petsGuessed && e.panel !== ELSEWHERE) for (const id of e.pets) add(id, nature(e.panel), `${e.name}（${e.panel}）`);
  // 图鉴和推荐精灵指到的面板。剧情、图鉴奖励这些不在活动明细里，按活动算
  for (const [file, tag, id, go] of [['PetBookXMLInfo', 'Monster', 'ID', 'Go'], ['TuijianJinglingXmlInfo', 'recommend', 'MonsterID', 'mouseClickFunc']]) for (const a of core(file, tag)) { const to = a[go]?.match(/app[/:](\w+)/)?.[1]; if (to && to !== ELSEWHERE) add(a[id], nature(to), `图鉴指向 ${to}`); }
  for (const a of core('ExchangeCitXMLInfo', 'item')) if (a.type === '4') add(a.realid, '兑换', '兑换中心');
  for (const a of core('LightBookXmlInfo', 'item')) add(a.monsterID, '兑换', '光之书');
  for (const f of Object.values(R.Spet.factors)) add(f.pet, '兑换', '精灵因子');
  for (const m of fs.readFileSync(path.join(archive, 'data/RobotCoreDLL/OpenBonusInfo.xml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<Bonus\s([^>]*)>([\s\S]*?)<\/Bonus>/g)) if (/包月/.test(m[1])) for (const x of m[2].matchAll(/<Monster\s([^>]*)>/g)) add(attrs(x[1]).ID, '付费', '包月精灵');
  for (const a of core('VipPetShopXMLInfo', 'Pet', true)) add(a.PetId, '付费', 'VIP 商店');
  for (const a of core('PetJackpotXmlInfo', 'item')) add(a.monsterid, '付费', '抽奖池'); for (const a of core('MidYearElfFestivalPetXMLInfo', 'item')) add(a.petId, '付费', '抽奖池'); for (const a of core('NewYearPetWish2022XmlInfo', 'SpringCustomPetInfo')) add(a.MonsterID, '付费', '抽奖池');
  for (const a of rows(path.join(client, 'resource/xml'), 'shop_config.xml', 'item')) if (a.MonsterID) add(a.MonsterID, '付费', '钻石商城');
  const named = new Map(); for (const id of R.book.pets) named.set(P.pets[id].name, named.has(P.pets[id].name) ? 0 : id); // 重名的分不清，不算
  for (const g of [...amf()].find(v => v[0]?.productID)) { const id = g.price > 0 && named.get(DIRECT.exec(g.name)?.[1]); if (id) add(id, '付费', `商品“${g.name}”`); }
  return { clues, notes };
}
/** 每只一行。kind 取自己的线索里排最前的；自己没有的看同一条普通进化线，再看是不是由别的精灵超进化来的。 */
function survey(events = readEvents()) {
  const O = obtainable(), { R } = O, pets = R.P.pets, listed = new Set(R.book.pets), { clues, notes } = official(R, events), name = id => pets[id].name, eggs = {}; for (const [item, e] of Object.entries(R.essences)) eggs[e.pet] ??= +item;
  const root = id => { while (pets[pets[id].from]) id = pets[id].from; return +id; }, lines = new Map(); for (const id of Object.keys(pets)) { const k = root(id); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(+id); }
  const born = new Map(); for (const s of O.rules) if (s.how === '超进化' || s.how === '融合') { if (!born.has(s.to)) born.set(s.to, new Set()); s.need.flat().forEach(id => born.get(s.to).add(id)); }
  const kindsOf = list => KINDS.filter(k => list.some(c => c.kind === k)), panels = new Map(); for (const e of events) if (!e.petsGuessed) for (const id of e.pets) { const o = panels.get(id); if (!o || e.effort < o.effort) panels.set(id, e); }
  const list = [...listed].sort((a, b) => a - b).map(id => {
    const own = clues.get(id) || [], family = lines.get(root(id)), near = family.flatMap(v => clues.get(v) || []), kinds = kindsOf(own.length ? own : near), got = O.pets.get(id), from = [...born.get(id) || []], more = got ? [] : [...O.unlock(id)].filter(v => v !== id && listed.has(v));
    return { id, name: name(id), root: root(id), now: got ? { how: got.how, note: got.note } : null, kinds, kind: kinds[0] || (from.length ? '超进化' : UNKNOWN), inherited: !own.length && near.length > 0, clues: own.length ? own : near, from, unlocks: more, egg: family.map(v => eggs[v]).find(Boolean) || 0, note: notes.get(id) || '', event: panels.get(id) ? { panel: panels.get(id).panel, effort: panels.get(id).effort, kind: panels.get(id).kind } : null };
  });
  return { list, O, name, foes: Object.keys(pets).filter(id => !listed.has(+id)).map(Number), born, lines, events };
}
/** 得不到的来源：补上它能让哪些进化、超进化走通。同一条进化线只留最初形态（还原药剂能退回去，补哪只都一样）。 */
function sources({ list, O, lines, born }) {
  const seen = new Set(), byId = new Map(list.map(r => [r.id, r])), out = [];
  for (const r of list) {
    if (r.now || !r.unlocks.length || seen.has(r.root)) continue; seen.add(r.root); const first = byId.get(r.root) && !byId.get(r.root).now ? byId.get(r.root) : r, line = lines.get(r.root), family = new Set(line);
    if (line.some(id => born.get(id)?.size && [...born.get(id)].some(v => !family.has(v)))) continue; // 它自己要从别的精灵变来，算在那只头上
    const all = O.unlock(first.id), inBook = [...all].filter(id => byId.has(id)); out.push({ ...first, total: inBook.length, supers: inBook.filter(id => !family.has(id) || born.has(id)) });
  }
  return out.sort((a, b) => b.supers.length - a.supers.length || b.total - a.total || a.id - b.id);
}
const HEAD = ['编号', '精灵', '现在能得到', '途径', '官方来源', '其他官方来源', '依据', '图鉴的说明', '由谁进化来', '补上后连带解锁', '连带解锁哪些', '精元道具', '活动面板', '活动工作量'];
function write(s) {
  const lines = s.list.map(r => [r.id, r.name, r.now ? '能' : '不能', r.now ? [r.now.how, r.now.note].filter(Boolean).join('：') : '', r.kind, r.kinds.slice(1).join('、'), `${r.inherited ? '同一进化线：' : ''}${uniq(r.clues.map(c => `${c.kind} ${c.why}`)).slice(0, 4).join('；')}`, r.note, r.from.map(s.name).join('、'), r.unlocks.length || '', r.unlocks.map(s.name).join('、'), r.egg || '', r.event?.panel || '', r.event?.effort ?? '']);
  fs.writeFileSync(path.join(generated, 'pets-sources.tsv'), '\ufeff' + [HEAD, ...lines].map(l => l.map(c => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n')); fs.writeFileSync(path.join(generated, 'pets-sources.json'), JSON.stringify({ pets: s.list, foes: s.foes, sources: sources(s) }));
}
const count = (list, f) => list.reduce((o, r) => { const k = f(r); o[k] = (o[k] || 0) + 1; return o; }, {});
/** PETS.md 里由脚本维护的三张表：标记名 → 内容。 */
function tables(s) {
  const cell = v => String(v).replace(/[|\r\n]+/g, ' ').trim(), gone = s.list.filter(r => !r.now), order = [...KINDS, '超进化', UNKNOWN], how = count(s.list.filter(r => r.now), r => r.now.how);
  const all = count(s.list, r => r.kind), miss = count(gone, r => r.kind), egg = count(gone.filter(r => r.egg), r => r.kind), src = sources(s), top = src.filter(r => r.supers.length);
  return {
    总数: `| | 只数 |\n|---|---:|\n| 精灵表里的编号 | ${s.list.length + s.foes.length} |\n| 其中图鉴收录的，算真精灵 | ${s.list.length} |\n| 图鉴没有的，只当对手、座驾或测试用 | ${s.foes.length} |\n| **现在能得到** | **${s.list.length - gone.length}** |\n| **还没有途径** | **${gone.length}** |\n\n现在能得到的途径：${Object.entries(how).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join('、')}。`,
    来源: `| 官方来源 | 图鉴里共有 | 还得不到 | 得不到的里有现成精元的 |\n|---|---:|---:|---:|\n${order.map(k => `| ${k} | ${all[k] || 0} | ${miss[k] || 0} | ${egg[k] || 0} |`).join('\n')}`,
    来源精灵: `共 ${src.length} 条进化线得不到、补上能连带解锁别的，其中 ${top.length} 条能走通超进化。下面是能走通超进化的。\n\n| 编号 | 补哪只 | 连它一共多几只 | 走通的超进化 | 官方来源 | 精元 | 活动面板（工作量） |\n|---:|---|---:|---|---|---|---|\n${top.map(r => `| ${r.id} | ${cell(r.name)} | ${r.total} | ${cell(r.supers.map(s.name).join('、'))} | ${[r.kind, ...r.kinds.slice(1)].join('、')} | ${r.egg || ''} | ${r.event ? `\`${r.event.panel}\`（${r.event.effort}）` : ''} |`).join('\n')}`,
  };
}
/** 把每张表填进文档里自己的标记之间。 */
function fill(text, parts) {
  for (const [k, v] of Object.entries(parts)) { const [a, b] = [`<!-- ${k}开始 -->`, `<!-- ${k}结束 -->`], i = text.indexOf(a), j = text.indexOf(b); if (i < 0 || j < i) throw new Error(`PETS.md 里没有“${k}”的标记`); text = `${text.slice(0, i + a.length)}\n${v}\n${text.slice(j)}`; } return text;
}
function run() {
  const s = survey(); write(s); const t = tables(s); console.log(t.总数.replace(/\*\*/g, '') + '\n\n' + t.来源);
  if (process.argv.includes('--doc')) { fs.writeFileSync(DOC, fill(fs.readFileSync(DOC, 'utf8'), t)); console.log('PETS.md 已更新'); }
}
module.exports = { KINDS, UNKNOWN, official, survey, sources, tables, fill }; if (require.main === module) run();
