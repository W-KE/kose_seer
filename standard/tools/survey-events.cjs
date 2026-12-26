'use strict';
/**
 * 清点官方客户端里的历年活动：每个活动有哪些面板、发什么命令、缺哪些文件、给什么奖励、能不能单人玩。
 * 只读归档，结果写到 generated/events.json（全部明细）和 generated/events.tsv（可用表格软件打开）。用法：npm run events，加 -- --doc 会同时更新 EVENTS.md 里的清单表
 * 判断都是从字节码和官方配置表推出来的，没有逐个打开面板；要做某个活动之前，先在客户端里点一遍。
 */
const fs = require('node:fs'), path = require('node:path'), { archive, client, generated } = require('../src/config.cjs'), { swfBody, programs, events, parse } = require('./panel-code.cjs'), { handlers } = require('../src/game.cjs'), { tables } = require('./export-data.cjs');
const APP = path.join(client, 'module/com/robot/module/app'), text = (...p) => fs.readFileSync(path.join(...p), 'utf8').replace(/<!--[\s\S]*?-->/g, ''), attrs = s => Object.fromEntries([...s.matchAll(/([\w.]+)\s*=\s*"([^"]*)"/g)].map(m => [m[1], m[2].trim()]));
const uniq = a => [...new Set(a)], core = n => path.join(archive, 'data/RobotCoreDLL', n), known = n => fs.existsSync(path.join(generated, n)) ? JSON.parse(fs.readFileSync(path.join(generated, n), 'utf8')) : (() => { throw new Error(`先运行 npm run data（缺 ${n}）`); })();
const pets = known('pets.json'), itemNames = Object.fromEntries([...tables()].find(t => t[0]?.itemObj).map(i => [i.id, i.itemObj.Name]));

/* —— 归档里的文件，不分大小写 —— */
const files = new Set(); (function walk(dir, rel) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) e.isDirectory() ? walk(path.join(dir, e.name), `${rel}${e.name}/`) : files.add((rel + e.name).toLowerCase()); })(client, '');
const has = f => files.has(f.toLowerCase());
/** 官方清单只有文件名的哈希：清单里有、归档没有的，是没找到下载名字的；两边都没有的，官方早就删了。 */
const manifest = (() => { try { return require(path.join(archive, '_archive/lib.cjs')); } catch { return null; } })(), listed = f => !!manifest?.manifest.has(manifest.hash(f));

/* —— 命令名 → 编号 —— */
const COMMANDS = {}; for (const data of programs(swfBody(fs.readFileSync(path.join(client, 'dll/RobotCoreDLL.swf'))))) for (const c of parse(data).classes) if (c.name === 'CommandID') Object.assign(COMMANDS, c.consts);
const number = v => typeof v === 'number' ? v : v?.path?.startsWith('CommandID.') ? COMMANDS[v.path.slice(10).replace('COMMAND_', '')] ?? COMMANDS[v.path.slice(10)] ?? (+v.path.match(/COMMAND_(\d+)$/)?.[1] || null) : null;
const SENDS = /^(send|sendByQueue|sendWithCallback2?|sendWithPromise|socketSendCallBack|sendCmd|sendCmdWithPromise|sendCmdOfS|sendPB\w*)$/;
/** 公共函数背后发的命令，都是照客户端代码查的。 */
const HELPERS = { __proto__: null, doExchange: COMMANDS.EXCHANGE_CLOTH_COMPLETE, doMultiExchange: COMMANDS.DO_MULIT_EXCHANGE, superEvolution: COMMANDS.PET_SUPER_EVOLUTION, fightNoMapBoss: COMMANDS.CHALLENGE_BOSS, fightNoMapBossWithPromise: COMMANDS.CHALLENGE_BOSS, tryFight: COMMANDS.FIGHT_TRY_USE_PET };
/** 要有别的真人玩家才行的，和只是显示排名、全服进度的。 */
const VERSUS = /fightWithPlayer|FightInvite|PeakJihad|TopFight|TOPFIGHT|ARENA|Arena|PVP|Pvp|PeakWar|GroupFight|GROUP_FIGHT|MatchingPanel|JOIN_MATCH|FightMatch/, TEAM = /TeamPK|TEAM_|WarTeam|TeamBoss|TeamInfoManager|INVITE_|InviteFriend|TeamController/, RANK = /RangeRank|RankList|getGlobalValues|getGlobalSubkeyValues|RANK_LIST/;

/* —— 一个面板 —— */
const CN = /[\u4e00-\u9fff]/, listOf = v => Array.isArray(v) ? v : v === undefined ? [] : [v];
const blank = () => ({ res: [], config: [], panels: [], sends: [], fights: [], exchanges: [], products: [], movies: [], stats: [], actions: [], pets: [], items: [], versus: [], team: [], rank: [], controllers: [], bases: [], supers: [], times: [], dynamic: 0 });
/** 把几个类里的调用归到 out。编号常写在面板自己的常量里（BOSS_IDS、EIDS 等），先收一遍再回填。 */
function scan(out, abc, data, classes) {
  const all = []; for (const c of classes) for (const m of uniq([c.staticInit, c.init, ...Object.values(c.statics), ...Object.values(c.methods)])) all.push(...events(abc, data, m));
  const fields = new Map(), keep = (k, v) => { if (!fields.has(k)) fields.set(k, []); fields.get(k).push(v); }; for (const c of classes) for (const [k, v] of Object.entries(c.consts)) keep(k, v); for (const e of all) if (e.kind === 'set' && e.name && (typeof e.value === 'number' || Array.isArray(e.value))) keep(e.name, e.value);
  /** 一个参数可能的编号；说不准时是 [null]。太小的数多半是下标或状态。 */
  const numbers = v => { const n = number(v); if (n !== null) return [n]; const from = v?.path && fields.get(v.path.split('.')[0]), got = from ? uniq(from.flat(3).filter(x => typeof x === 'number' && x > 99)) : []; return got.length ? got : [null]; };
  for (const e of all) {
    const [a, b, c2] = e.args || [], v = e.value;
    if (e.kind === 'set') { if (typeof v !== 'string' || !v) continue; if (e.name === 'resUrl') out.res.push(v); else if (/^_?configUrl$/.test(e.name)) out.config.push(v); continue; }
    if (e.name === 'super') { if (e.args.length) out.supers.push(e.args); continue; }
    const id = `${e.on ?? ''}.${e.name}`; for (const [re, k] of [[VERSUS, 'versus'], [TEAM, 'team'], [RANK, 'rank']]) if (re.test(id) || SENDS.test(e.name || '') && re.test(a?.path || '')) out[k].push(id);
    if (e.on === 'ActivityTimeControl' && /^get/.test(e.name) && typeof a === 'number') out.times.push(a);
    if (/^\w+Controller$/.test(e.on || '')) out.controllers.push(e.on);
    if (/^(showAppModule|getAppModule)$/.test(e.name)) { if (typeof a === 'string') out.panels.push(a); else if (a?.text) out.panels.push(a.text); }
    else if (SENDS.test(e.name)) { const later = /Callback2?$|CallBack$/.test(e.name), rest = later ? c2 : b, first = Array.isArray(rest) ? rest[0] : rest; for (const cmd of numbers(a)) if (cmd > 1000) out.sends.push([cmd, typeof first === 'number' ? first : null]); else out.dynamic++; }
    else if (e.name in HELPERS) { const [first] = /^fightNoMap/.test(e.name) ? [b] : [a]; if (/^fight|^tryFight/.test(e.name)) out.fights.push(...numbers(first)); else if (e.name === 'doExchange') out.exchanges.push(...numbers(first)); else for (const n of numbers(first)) out.sends.push([HELPERS[e.name], n]); }
    else if (/^buy(Product|MoneyProduct|OneClick)/.test(e.name)) { out.products.push(...numbers(a)); if (e.name === 'buyProductWithExchange') out.exchanges.push(...numbers(b)); }
    else if (e.name === 'getFullMovie') { if (typeof a === 'string') out.movies.push(a); }
    else if (e.name === 'sendStat2014' || e.name === 'sendStat') { if (typeof a === 'string') out.stats.push([a, typeof c2 === 'string' ? c2 : c2?.path?.match(/20\d\d/)?.[0] ?? '']); }
    else if (e.name === 'showPetInfoPanel' || e.name === 'showPetInfo') { if (typeof a === 'number' && pets[a]) out.pets.push(a); }
    else if (/updateItems|updateAndGetItemsNum|getNumByID/.test(e.name)) for (const i of listOf(a)) out.items.push(...numbers(i).filter(Boolean));
  }
}
function readPanel(file) {
  const out = blank(), name = path.basename(file, '.swf'), body = swfBody(fs.readFileSync(file)); if (!body) return { ...out, broken: true };
  for (const data of programs(body)) {
    let abc; try { abc = parse(data); } catch { out.broken = true; continue; } const own = abc.classes.filter(c => /^com\.robot\.module/.test(c.space || '')), use = own.length ? own : abc.classes; if (!own.length && abc.classes.length > 60) { out.broken = true; continue; }
    scan(out, abc, data, use); out.bases.push(...own.map(c => c.name).filter(n => n !== name));
  }
  return out;
}
/** 有的活动在地图里进行，逻辑写在主程序的 XxxController 或 MapProcess_地图号 里。 */
const controllers = new Map(); for (const dll of ['RobotAppDLL', 'RobotApp_2DLL']) for (const data of programs(swfBody(fs.readFileSync(path.join(client, `dll/${dll}.swf`))))) { const abc = parse(data); for (const c of abc.classes) if (/Controller$|^MapProcess_\d+$/.test(c.name || '') && !controllers.has(c.name)) controllers.set(c.name, () => { const o = blank(); scan(o, abc, data, [c]); return o; }); }
/** 新式面板的 JSON 配置：命令、对战、购买都写在 actions 里。官方有的带注释和多余逗号。 */
const configs = new Map();
function readConfig(url) {
  if (configs.has(url)) return configs.get(url); const f = path.join(client, 'resource/appRes', url + '.json'); let j = null;
  if (fs.existsSync(f)) try { j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\ufeff/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/[\r\n\t]+/g, ' ').replace(/,(\s*[}\]])/g, '$1')); } catch { j = { broken: true }; }
  configs.set(url, j); return j;
}
const listing = fs.readdirSync(APP).filter(f => f.endsWith('.swf')), panels = new Map(), lower = new Map(); let bad = 0;
for (const f of listing) { let p; try { p = readPanel(path.join(APP, f)); } catch (e) { p = { ...blank(), broken: true, error: e.message }; } if (p.broken) bad++; const name = f.slice(0, -4); panels.set(name, p); lower.set(name.toLowerCase(), name); }

/* —— 官方的几张表 —— */
const catalogue = new Map(), elsewhere = [];
for (const m of text(client, 'resource/xml/activities.xml').matchAll(/<Activity\s([^>]*?)\/?>\s*(?:<Details\s([^>]*?)\/?>)?/g)) {
  const a = attrs(m[1]), d = attrs(m[2] || ''), name = a.Go?.match(/app\/([\w/]+)/)?.[1], row = { name: a.Name || a.Title, title: a.Title, start: a.Start, type: +a.Type, classic: a.IsClassic === '1', map: +a.Map || +a.Go?.match(/^\d+/)?.[0] || 0, prize: d.Prize || '', about: d.Des || '', pet: +d.monID || 0 };
  if (!name) { elsewhere.push({ ...row, go: a.Go }); continue; } const key = lower.get(name.toLowerCase()) ?? name; if (!catalogue.has(key)) catalogue.set(key, []); catalogue.get(key).push(row);
}
/** 图鉴里“前往获得”指向的面板。 */
const book = new Map(), petLink = (id, go) => { const n = lower.get(go?.match(/(?:app[/:]|^)([\w]+)/)?.[1]?.toLowerCase()); if (n && pets[id]) { if (!book.has(n)) book.set(n, new Set()); book.get(n).add(+id); } };
for (const m of text(core('PetBookXMLInfo.xml')).matchAll(/<Monster\s([^>]*)>/g)) { const a = attrs(m[1]); petLink(a.ID, a.Go || a.GO); } for (const m of text(core('TuijianJinglingXmlInfo.xml')).matchAll(/<recommend\s([^>]*)>/g)) { const a = attrs(m[1]); petLink(a.MonsterID, a.mouseClickFunc); }
/** 客户端有两道拦截，都只弹一句“活动已结束”。一是这张名单（两份，按版本选用，取并集），二是按编号查活动时间表。复原时要先放行。 */
const blocked = new Set(); for (const f of ['', '_xmlClass1']) for (const m of text(core(`ModulesToRemoveXMLInfo${f}.xml`)).matchAll(/moduleName\s*=\s*"app\/([^"]*)"/g)) blocked.add(m[1].trim().toLowerCase());
const ended = new Set(); for (const m of text(client, 'resource/xml/activityTimeControl.xml').matchAll(/<item\s([^>]*)>/g)) { const a = attrs(m[1]); if (/^\d{8}/.test(a.endTime) && a.endTime.slice(0, 8) < '20261201') ended.add(+a.id); }
/** 2019 到 2022 年的“S 级”活动：关卡、次数、奖励编号都在这张表里，共用一套命令和面板。 */
const designs = new Map(); for (const m of text(core('SActivityMainAndUpPanelXMLInfo.xml')).matchAll(/<Design\s([^>]*)>([\s\S]*?)<\/Design>/g)) { const a = attrs(m[1]); designs.set(+a.ID, { id: +a.ID, desc: a.Desc, pets: uniq([...m[2].matchAll(/\bMonsterID="([^"]*)"/g)].flatMap(x => x[1].split(/\s+/)).map(Number)).filter(id => pets[id]), moulds: [...m[2].matchAll(/\bMouldId="(\d+)"/gi)].map(x => +x[1]) }); }
/** 2021 年 7 月起的 S 级精灵：三档关卡的对手、规则、每日次数、产出全在这张表里，共用 SpetBase* 面板。 */
const spets = new Map(); for (const m of text(core('NewSuperdesignXmlInfo_xmlClass1.xml')).matchAll(/<Design\s([^>]*)>([\s\S]*?)<\/Design>/g)) { const a = attrs(m[1]), prize = attrs(m[2].match(/<Reward\s([^>]*)>/)?.[1] || ''); spets.set(+a.ID, { id: +a.ID, desc: a.Desc, pet: +prize.MonsterID, item: +prize.ItemID }); }
const designPets = new Map(); for (const d of designs.values()) for (const v of d.pets) designPets.set(v, d.id);
/** VIP 包月精灵：奖励整张表在客户端里。 */
const MONTHLY = 42318;

/* —— 按活动归类 —— */
const statKey = s => s[0].replace(/^\d{4,8}|\s/g, ''), prefix = (a, b) => { let i = 0; while (i < a.length && a[i].toLowerCase() === b[i]?.toLowerCase()) i++; return i; }, dates = p => p.res.map(r => r.match(/^(\d{4}\/\d{4})/)?.[1]).filter(Boolean);
const expand = ref => { const name = ref.replace(/^app\//, ''); if (!name.includes('*')) { const hit = lower.get(name.toLowerCase()); return hit ? [hit] : []; } const head = name.split('*')[0]; if (head.length < 5) return []; const re = new RegExp(`^${name.split('*').map(s => s.replace(/[^\w]/g, '\\$&')).join('.{0,6}')}$`, 'i'); return [...panels.keys()].filter(n => re.test(n)); };
/** 从入口面板出发，只收同一个活动的子面板：统计名相同、素材日期相同，或名字开头大部分一样。商城、背包这类公共面板不算。 */
function family(root) {
  const base = panels.get(root), names = new Set(base.stats.map(statKey)), days = new Set(dates(base)), stem = root.replace(/(Main|Mian)?_?(Panel|UI)?\d*$/i, ''), out = new Set([root]), missing = new Set(), queue = [root];
  while (queue.length && out.size < 80) for (const ref of panels.get(queue.shift()).panels) {
    const hits = expand(ref); if (!hits.length && !ref.includes('*') && /^[\w/]+$/.test(ref)) { if (prefix(ref, root) >= Math.min(8, stem.length)) missing.add(ref); continue; }
    for (const n of hits) { if (out.has(n)) continue; const p = panels.get(n); if (p.stats.some(s => names.has(statKey(s))) || dates(p).some(d => days.has(d)) && prefix(n, root) >= 4 || prefix(n, root) >= Math.max(6, stem.length * .7)) { out.add(n); queue.push(n); } }
  }
  // 名字在运行时才拼出来的子面板跟不到，按“入口名去掉 MainPanel 开头、统计名或素材日期相同”补上
  if (stem.length >= 8) for (const [n, p] of panels) if (out.size < 80 && !out.has(n) && prefix(n, stem) === stem.length && (p.stats.some(s => names.has(statKey(s))) || dates(p).some(d => days.has(d)))) out.add(n);
  return { members: [...out], missing: [...missing] };
}
/** 主线剧情的几百个面板互相引用，而且早就做完了，整个跳过。 */
const STORY = /^(MainLine|Mainline|A15th|AMultiStory)/, claimed = new Map(), roots = [...catalogue.keys()].filter(k => panels.has(k) && !STORY.test(k)), list = [];
const build = (root, rows) => { const f = family(root); for (const n of f.members) if (!claimed.has(n)) claimed.set(n, root); list.push({ root, rows, ...f }); };
for (const r of roots) build(r, catalogue.get(r));
/** 目录从 2018 年才开始，更早的用面板里的统计名归类：同名的算一个活动，入口取名字带 Main 的。 */
const older = new Map(); for (const [n, p] of panels) if (!claimed.has(n) && !STORY.test(n) && p.stats.length) { const [s] = p.stats, key = statKey(s); if (!key) continue; if (!older.has(key)) older.set(key, []); older.get(key).push(n); }
for (const [key, names] of older) { const free = names.filter(n => !claimed.has(n)); if (!free.length) continue; const root = free.find(n => /Main/i.test(n)) ?? free.sort((a, b) => a.length - b.length)[0], s = panels.get(root).stats.find(x => statKey(x) === key) || panels.get(root).stats[0]; build(root, []); const e = list.at(-1); e.stat = s; for (const n of free) if (!e.members.includes(n)) { e.members.push(n); claimed.set(n, root); } }

/* —— 汇总、判断 —— */
const owned = (() => { const s = new Set(); const add = id => { if (!id || s.has(+id)) return; s.add(+id); const p = pets[id]; if (p?.to) add(p.to); }; for (const l of Object.values(known('wild.json'))) for (const [id] of l) add(id); for (const b of require('../data/bosses.json').bosses) if (b.essence) { let id = b.pet; while (pets[id]?.from) id = pets[id].from; add(id); } [1, 4, 7, 71, 275, 669, 969, 1195, 164].forEach(add); for (const g of Object.values(require('../src/collect.cjs').GROUPS)) g.reward.forEach(add); for (let n = -1; n !== s.size;) { n = s.size; for (const e of known('super-evolution.json').entries) if (e.from.some(f => s.has(f))) add(e.to); } return s; })();
const superTo = new Map(); for (const m of text(core('SuperEvoXMLInfo.xml')).matchAll(/<SuperEvolve\s([^>]*)>/g)) { const a = attrs(m[1]); if (pets[a.Target]) superTo.set(+a.ID, +a.Target); }
const implemented = c => !!handlers[c];
function summarise(e) {
  const own = e.members.map(n => panels.get(n)), stemOf = e.root.replace(/(Main|Mian)?_?(Panel|UI)?\d*$/i, ''), acts = uniq(own.flatMap(p => p.controllers)).filter(c => controllers.has(c) && prefix(c, e.root) >= Math.max(6, stemOf.length * .6)), inMap = /GoToMap|GotoMap/i.test(e.root), place = `MapProcess_${e.rows.at(-1)?.map}`; if (inMap && controllers.has(place)) acts.push(place); const m = [...own, ...acts.map(c => { const v = controllers.get(c); if (typeof v === 'function') controllers.set(c, v()); return controllers.get(c); })], all = k => m.flatMap(p => p[k]), configUrls = uniq(all('config')), res = uniq(all('res')), sends = all('sends'), fights = all('fights'), exchanges = all('exchanges'), products = all('products'), movies = all('movies'), itemIds = all('items'), petIds = all('pets'), evolve = [];
  const missing = e.missing.map(n => `module/com/robot/module/app/${n}.swf`), need = f => { if (!has(f)) missing.push(f); };
  for (const r of res) need(/^https?:/.test(r) ? r : `resource/appRes/${r}.swf`);
  for (const u of configUrls) {
    const j = readConfig(u); if (!j) { need(`resource/appRes/${u}.json`); continue; } if (j.broken) { (e.oddConfig ??= []).push(u); continue; } itemIds.push(...listOf(j.dataSource?.item));
    for (const a of j.actions || []) { const cmd = +a.cmdId || 0, first = /^\d+$/.test(a.args?.[0]) ? +a.args[0] : null; switch (a.type) {
      case 'send': case 'cmd': if (cmd) sends.push([cmd, first]); break; case 'sendfight': if (cmd) sends.push([cmd, first]); fights.push(null); break;
      case 'fight': case 'tryFight': for (const v of String(a.value ?? '').split(/[|,]/)) { const [x, y] = v.split(/[-~]/).map(Number); if (y > x && y - x < 40) for (let i = x; i <= y; i++) fights.push(i); else fights.push(x || null); } break;
      case 'exchange': exchanges.push(cmd || null); break; case 'buy': products.push(+a.productID || null); break; case 'fullMv': if (a.mvName) movies.push(a.mvName); break; case 'superEvo': evolve.push(+a.value); break; default: } }
  }
  for (const v of uniq(movies)) need(`resource/bounsMovie/${v}.swf`);
  for (const [c, a] of sends) if (c === COMMANDS.PET_SUPER_EVOLUTION && a) evolve.push(a);
  const rows = e.rows, petSet = new Set([...rows.map(r => r.pet).filter(id => pets[id]), ...e.members.flatMap(n => [...book.get(n) || []]), ...evolve.map(id => superTo.get(id)).filter(Boolean)]); let guessed = false; if (!petSet.size) { uniq(petIds).slice(0, 6).forEach(id => petSet.add(id)); guessed = petSet.size > 0; }
  /** 共用一套服务端逻辑的模板。 */
  const bases = new Set(all('bases')), super1 = panels.get(e.root).supers.flat().find(x => typeof x === 'number' && spets.has(x)); let template = null;
  if (bases.has('SpetBaseMainPanel') || e.root === 'SpetBaseMainPanel') { template = { kind: 'spet', id: super1 ?? null }; const d = spets.get(super1); if (pets[d?.pet]) { petSet.clear(); petSet.add(d.pet); guessed = false; } }
  else if ([...bases].some(b => /^SActivity/.test(b)) && designs.has(+e.root.match(/^S(\d+)(?=[A-Z])/)?.[1])) { const id = +e.root.match(/^S(\d+)/)[1]; template = { kind: 'sactivity', id, moulds: designs.get(id).moulds }; designs.get(id).pets.forEach(v => petSet.add(v)); }
  else if ((sends.some(([c]) => c === 45759) || configUrls.some(c => c.startsWith('s_panel/'))) && [...petSet].some(id => designPets.has(id))) { const id = designPets.get([...petSet].find(v => designPets.has(v))); template = { kind: 'sactivity', id, moulds: designs.get(id).moulds }; }
  else if (sends.some(([c]) => c === MONTHLY)) template = { kind: 'monthly', id: sends.find(([c, a]) => c === MONTHLY && a)?.[1] ?? null };
  const pairs = uniq(sends.filter(([c]) => !implemented(c)).map(([c, a]) => a === null ? `${c}` : `${c}:${a}`)), commands = uniq(sends.map(s => s[0])), uses = uniq([...pairs.map(s => +s.split(':')[0])]);
  const versus = uniq(all('versus')), team = uniq(all('team')), rank = uniq(all('rank')), years = uniq([...rows.map(r => r.start?.slice(0, 4)), ...(e.stat ? [e.stat[1].match(/20\d\d/)?.[0]] : []), ...res.map(r => r.match(/^(20\d\d)\//)?.[1])].filter(Boolean)).sort();
  const names = uniq([...rows.map(r => r.name), ...(e.stat ? [e.stat[0].replace(/^\d{4,8}/, '')] : []), ...(rows.length ? [] : [])]).filter(Boolean);
  return { panel: e.root, name: names[0] || e.root, aliases: names.slice(1, 8), years, runs: rows.length, type: rows.length ? Math.round(rows.reduce((a, r) => a + (r.type === 1), 0) / rows.length * 100) / 100 : null, classic: rows.some(r => r.classic), map: rows.at(-1)?.map || 0, gates: [...(blocked.has(e.root.toLowerCase()) ? ['名单'] : []), ...uniq(panels.get(e.root).times).filter(t => ended.has(t)).map(t => `时间 ${t}`)], prize: uniq(rows.map(r => r.prize).filter(Boolean)).slice(0, 3), about: rows.at(-1)?.about || '',
    pets: [...petSet], petsGuessed: guessed, newPets: [...petSet].filter(id => !owned.has(id)), items: uniq(itemIds).filter(i => itemNames[i]).slice(0, 40), members: e.members, configs: configUrls, commands, missingCommands: pairs, missingIds: uses, fights: uniq(fights.filter(Boolean)), openFights: fights.filter(f => f === null).length > 0, exchanges: uniq(exchanges.filter(Boolean)), openExchanges: exchanges.includes(null), products: uniq(products.filter(Boolean)).length, dynamicSends: all('dynamic').reduce((a, b) => a + b, 0),
    missingFiles: uniq(missing).map(f => ({ file: f, listed: listed(f) })), versus, team, rank, template, controllers: acts, inMap: inMap || undefined, broken: m.some(p => p.broken) || undefined, oddConfig: e.oddConfig };
}

/* —— 分类与打分 —— */
const source = fs.readdirSync(path.join(__dirname, '../src')).filter(f => f.endsWith('.cjs')).map(f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8')).join('\n');
const SALE = /售卖|折扣|特惠|礼包|优惠|抽奖|奖池|招募|钻石|兑钻|摇摇乐|商城|商店|皮肤|套装|年费|月卡|VIP|超级会员|返利|充值|至尊|一键|按条|付费|百元|扭蛋|座驾|坐骑|战令|通行证|福袋|直购|限时购|售/i, SYSTEM = /更新|优化|改版|重做|图鉴|背包|公告|调整|上线|面板|规则|汇总|合集|集合|预告|测试|指引/;
/** 每个活动归一类：solo 是能单人玩、值得复原的；其余说明为什么不排进清单。 */
function classify(e) {
  if (new RegExp(`\\b${e.panel}\\b`).test(source)) return 'done'; if (e.template) return e.template.kind; if (e.versus.length) return 'versus'; if (e.team.length || /战队/.test(e.name)) return 'team';
  const acts = e.missingCommands.length + e.fights.length + e.exchanges.length + (e.openFights || e.openExchanges || e.dynamicSends ? 1 : 0); if (!acts) return e.products ? 'sale' : 'notice';
  const names = [e.name, ...e.aliases].join(' '), sold = e.type !== null && e.type > .5 || SALE.test(names); if (sold && !e.fights.length && !e.openFights || !e.missingCommands.length && !e.fights.length && !e.openFights && !e.dynamicSends && e.products) return 'sale'; if (SYSTEM.test(names) && !e.newPets.length && !e.fights.length) return 'system'; return 'solo';
}
const superNeeds = new Map(); for (const x of known('super-evolution.json').entries) for (const [i] of x.items) superNeeds.set(i, x.to);
/** 价值：现在拿不到的精灵最重要，其次是超进化材料、免费活动、官方列为经典的、反复开过的。 */
const worth = e => (e.newPets.length ? (e.petsGuessed ? 2 : 4 + Math.min(e.newPets.length - 1, 3)) : 0) + (e.items.some(i => superNeeds.has(i)) ? 2 : 0) + (/刻印|特性|第五|技能石|精元|因子|胶囊/.test(e.prize.join()) ? 1 : 0) + (e.classic ? 2 : 0) + (e.runs >= 3 ? 1 : 0) + (e.type !== null && e.type < .5 || e.type === null && !SALE.test(e.name) ? 1 : 0);
/** 工作量：要新写的命令、关卡、兑换，参数读不出来的、文件缺的、客户端拦着的另加。对手的数值官方都没有留下，要自定。 */
const effort = e => Math.round((e.missingCommands.length + Math.min(e.fights.length, 20) * .3 + Math.min(e.exchanges.length, 20) * .3 + (e.openFights ? 1 : 0) + (e.openExchanges ? 1 : 0) + (e.dynamicSends ? 2 : 0) + (e.inMap ? 5 : 0) + e.missingFiles.length * 3 + (e.gates.length ? .5 : 0) + e.members.length * .3) * 10) / 10;
const report = list.map(summarise).map(e => ({ kind: classify(e), worth: worth(e), effort: effort(e), ...e })).map(e => ({ ...e, level: e.effort <= 5 ? '易' : e.effort <= 12 ? '中' : '难' })).sort((a, b) => b.worth - a.worth || a.effort - b.effort);
const KINDS = { solo: '可单人复原', spet: '模板：S 级精灵', sactivity: '模板：S 级活动', monthly: '模板：包月精灵', done: '已经做了', versus: '要和真人对战', team: '要战队', sale: '付费或抽奖', system: '系统更新', notice: '没有服务端动作' }, petName = id => pets[id].name;
const reward = e => [e.pets.length && `${e.petsGuessed ? '可能有' : ''}${e.pets.slice(0, 4).map(petName).join('、')}${e.pets.length > 4 ? ` 等 ${e.pets.length} 只` : ''}`, ...e.prize.slice(0, 1)].filter(Boolean).join('；') || e.items.slice(0, 4).map(i => itemNames[i]).join('、');
const rows = report.map(e => [KINDS[e.kind], e.worth, e.level, e.effort, e.name, e.years[0] || '', e.runs, reward(e), e.newPets.map(petName).join('、'), e.versus.length || e.team.length ? '否' : e.rank.length ? '能，排名或全服进度要模拟' : '能', e.panel, e.members.length, e.missingCommands.join(' '), e.fights.length + (e.openFights ? '+' : ''), e.exchanges.length + (e.openExchanges ? '+' : ''), e.gates.join('、'), e.missingFiles.map(f => f.file).join(' ')]);
const HEAD = ['分类', '价值', '难度', '工作量', '活动', '首次年份', '目录里出现次数', '奖励', '现在拿不到的精灵', '单人', '入口面板', '面板数', '没实现的命令', '关卡', '兑换', '客户端拦截', '缺的文件'];
fs.writeFileSync(path.join(generated, 'events.tsv'), '\ufeff' + [HEAD, ...rows].map(r => r.map(c => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n'));
fs.writeFileSync(path.join(generated, 'events.json'), JSON.stringify({ panels: panels.size, unreadable: bad, elsewhere, events: report }));
console.log(`面板 ${panels.size}（读不了的 ${bad}），活动 ${report.length}，只能在微端或别处玩的 ${elsewhere.filter(e => CN.test(e.go)).length}`); for (const [k, n] of Object.entries(KINDS)) console.log(`  ${n} ${report.filter(e => e.kind === k).length}`);
/** EVENTS.md 里的清单：可单人复原、能确定给一只现在拿不到的精灵的，按价值再按工作量排。 */
if (process.argv.includes('--doc')) {
  const cell = v => String(v).replace(/[|\r\n]+/g, ' ').trim(), picks = report.filter(e => e.kind === 'solo' && e.newPets.length && !e.petsGuessed), doc = path.join(__dirname, '../EVENTS.md'), old = fs.readFileSync(doc, 'utf8'), [BEGIN, END] = ['<!-- 清单开始 -->', '<!-- 清单结束 -->'], at = old.indexOf(BEGIN), to = old.indexOf(END); if (at < 0 || to < at) throw new Error('EVENTS.md 里没有清单标记');
  const line = (e, i) => `| ${i + 1} | ${cell(e.name)} | ${e.years[0] || ''} | ${e.newPets.slice(0, 4).map(petName).join('、')}${e.newPets.length > 4 ? ` 等 ${e.newPets.length} 只` : ''} | ${e.worth} | ${e.level} ${e.effort} | ${cell([e.gates.map(g => g.replace(/ \d+/, '')).join('、') && `拦截：${e.gates.join('、')}`, e.missingFiles.length && `缺 ${e.missingFiles.length} 个文件`, e.runs > 1 && '复用过', e.inMap && '在地图里', e.rank.length && '有排名'].filter(Boolean).join('；'))} | \`${e.panel}\` |`;
  fs.writeFileSync(doc, `${old.slice(0, at + BEGIN.length)}\n共 ${picks.length} 个。\n\n| # | 活动 | 年份 | 现在拿不到的精灵 | 价值 | 难度 | 备注 | 入口面板 |\n|---:|---|---|---|---:|---|---|---|\n${picks.map(line).join('\n')}\n${old.slice(to)}`); console.log(`EVENTS.md 已更新，${picks.length} 个`);
}
module.exports = { report, elsewhere, KINDS, reward, petName };
