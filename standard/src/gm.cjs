'use strict';
/** 管理后台的接口，路径和返回格式照怀旧版的 GMServer，前端在 admin/。都要管理员登录。 */
const fs = require('node:fs'), path = require('node:path'), P = require('./pets.cjs'), Traits = require('./traits.cjs'), Tasks = require('./tasks.cjs'), Marks = require('./marks.cjs'), L = require('./layouts.cjs'), config = require('./config.cjs'), { Refused, checkNick, BAN_NAMES, now } = require('./accounts.cjs');
const COINS = { coins: ['赛尔豆', 2000000000], diamonds: ['钻石', 10000000], allocatableExp: ['积累经验', 2000000000] }, FIELD = { coins: 'coins', diamonds: 'diamonds', allocatableExp: 'expPool' };
const EV = ['evHp', 'evAtk', 'evDef', 'evSpAtk', 'evSpDef', 'evSpeed'], ITEM_MAX = 999999, PAGE_MAX = 1000;
const whole = (v, lo, hi, what) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new Refused(`${what}要在 ${lo} 到 ${hi} 之间`); return v; };
/** 名字表，用到时才读。物品和性格的名字服务端别处用不到，直接取官方表。 */
const lazy = make => { let v; return () => v ??= make(); }, names = o => Object.fromEntries(Object.entries(o).map(([id, v]) => [id, v.name]));
const official = file => fs.readFileSync(path.join(config.archive, 'data', file), 'utf8'), plain = s => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[n]);
const petNames = lazy(() => names(P.pets)), skillNames = lazy(() => names(P.moves)), taskNames = lazy(() => names(Tasks.table));
const itemNames = lazy(() => Object.fromEntries([...official('Login2015/ClothXMLInfo.xml').matchAll(/<Item\s+ID="(\d+)"\s+Name="([^"]*)"/g)].map(m => [m[1], plain(m[2])])));
const natures = lazy(() => [...official('RobotCoreDLL/NatureXMLInfo.xml').matchAll(/<item id="(\d+)" name="([^"]*)"[^>]*des2="([^"]*)"/g)].map(m => ({ id: +m[1], name: m[2], category: m[3] })));
const traitNames = lazy(() => Object.fromEntries(Object.entries(Traits.traits).map(([id, t]) => [id, t.name + (t.star ? ` ${t.star}星` : '')])));
/** 前端的分页选择器：按编号或名字找。 */
function pick(table, { query = '', page = 1, pageSize = 50 }) {
  const q = String(query).toLowerCase(), all = Object.entries(table).filter(([id, name]) => !q || id.includes(q) || String(name).toLowerCase().includes(q)), size = Math.min(PAGE_MAX, Math.max(1, +pageSize || 50)), from = (Math.max(1, +page || 1) - 1) * size;
  return { total: all.length, items: all.slice(from, from + size).map(([id, name]) => ({ value: +id, label: `${id} - ${name}` })) };
}
class Gm {
  /** online：正在玩的会话，uid → { session, close }。 */
  constructor({ accounts, store, online }) { Object.assign(this, { accounts, store, online, file: path.join(store.dir, 'gm-log.jsonl') }); }
  player(uid) { if (!this.accounts.get(uid)) throw new Refused('玩家不存在', 404); return this.store.get(+uid); }
  everyone(p) { return [...p.bag, ...p.reserve, ...p.storage]; }
  /** 列表用的一行。 */
  row(user) {
    const p = this.store.get(user.uid), pets = this.everyone(p);
    return { userID: user.uid, email: user.email, nick: p.nick, coins: p.coins, diamonds: p.diamonds, allocatableExp: p.expPool, petMaxLev: Math.max(0, ...pets.map(x => x.level)), petAllNum: pets.length, loginCnt: user.logins, regTime: user.created, lastLogin: user.last || 0, mapID: p.map, isOnline: this.online.has(user.uid), isAdmin: !!user.admin, ban: user.ban && (!user.ban.until || user.ban.until > now()) ? { ...user.ban, name: BAN_NAMES[user.ban.type] } : null };
  }
  list({ page = 1, limit = 20, search = '', onlineOnly }) {
    const q = String(search).toLowerCase(), size = Math.min(PAGE_MAX, Math.max(1, +limit || 20)), from = (Math.max(1, +page || 1) - 1) * size;
    const all = this.accounts.users().filter(u => onlineOnly === 'true' ? this.online.has(u.uid) : true).filter(u => !q || String(u.uid).includes(q) || u.email.includes(q) || this.store.get(u.uid).nick.toLowerCase().includes(q));
    return { total: all.length, page: +page, limit: size, players: all.reverse().slice(from, from + size).map(u => this.row(u)) };
  }
  pet(uid, x, place) {
    const s = P.statsOf(x); return { userID: uid, catchTime: x.catchTime, id: x.id, level: x.level, exp: x.exp, nature: x.nature, hp: x.hp, maxHp: s[0], atk: s[1], def: s[2], spAtk: s[3], spDef: s[4], speed: s[5], dv: x.dv, ...Object.fromEntries(EV.map((k, i) => [k, x.ev[i]])), trait: x.trait || 0, traitName: x.trait ? traitNames()[x.trait] : '', place, skillArray: P.movesOf(x).map(m => ({ id: m.id, pp: m.pp, maxPp: P.maxPp(x, m.id), fifth: m === x.fifth })) };
  }
  detail(uid) {
    const p = this.player(uid), row = this.row(this.accounts.get(uid)), pets = [['出战', p.bag], ['待命', p.reserve], ['仓库', p.storage]].flatMap(([place, list]) => list.map(x => this.pet(+uid, x, place))), items = Object.entries(p.items).filter(([, n]) => n > 0).map(([id, n]) => ({ itemId: +id, count: n })), tasks = Object.entries(p.tasks).filter(([, v]) => v).map(([id, v]) => ({ taskId: +id, status: v }));
    return { ...row, uid: row.userID, nickname: row.nick, registerTime: row.regTime, loginCount: row.loginCnt, mapId: p.map, posX: p.x, posY: p.y, color: p.color, petCount: pets.length, pets, itemCount: items.length, items, taskCount: tasks.length, tasks };
  }
  save(p) { this.store.save(p); }
  update(uid, field, value) {
    const p = this.player(uid); if (field === 'nick') { p.nick = checkNick(value); this.save(p); return `昵称改为 ${p.nick}`; } if (!Object.hasOwn(COINS, field)) throw new Refused(`不支持的字段：${field}`);
    const [name, max] = COINS[field], old = p[FIELD[field]]; p[FIELD[field]] = whole(value, 0, max, name); this.save(p); this.online.get(+uid)?.session.balance(); return `${name} ${old} → ${value}`;
  }
  give(uid, itemId, count = 1) {
    const p = this.player(uid), name = itemNames()[itemId]; if (!name) throw new Refused(`没有这个物品：${itemId}`); whole(count, 1, ITEM_MAX, '数量');
    if (itemId === 1) p.coins += count; else if (itemId === 3) p.expPool += count; else if (itemId === 5) p.diamonds += count; else if (Marks.isMark(itemId)) Marks.add(p, itemId, whole(count, 1, 99, '刻印数量')); else p.items[itemId] = Math.min(ITEM_MAX, (p.items[itemId] || 0) + count);
    this.save(p); const s = this.online.get(+uid)?.session; if (s) { s.reply(8004, L.award([[itemId, count]])); s.balance(); } return `${name}（${itemId}）× ${count}`;
  }
  /** 正在玩的放进仓库，客户端打开仓库时会重新取；不在线的背包有空位就放背包。 */
  givePet(uid, { petId, level = 1, customStats: c }) {
    const p = this.player(uid); if (!P.pets[petId]) throw new Refused(`没有这只精灵：${petId}`); whole(level, 1, P.MAX_LEVEL, '等级'); const x = P.create(petId, level, 0); if (c) this.shape(x, c); P.learnFifth(x); P.heal(x); x.catchTime = this.store.nextCatchTime(p);
    const bag = !this.online.has(+uid) && p.bag.length < 6; (bag ? p.bag : p.storage).push(x); this.save(p); return `${P.pets[petId].name}（${petId}）${level} 级，放入${bag ? '背包' : '仓库'}`;
  }
  /** 按后台填的内容改一只精灵；先全部检查完再动手。 */
  shape(x, c) {
    const ev = EV.map((k, i) => c[k] === undefined ? x.ev[i] : whole(c[k], 0, P.MAX_EV, '学习力')); if (ev.reduce((a, b) => a + b, 0) > P.MAX_EV_SUM) throw new Refused(`学习力总和不能超过 ${P.MAX_EV_SUM}`);
    const level = c.level === undefined ? x.level : whole(c.level, 1, P.MAX_LEVEL, '等级'), dv = c.dv === undefined ? x.dv : whole(c.dv, 0, 31, '天赋'), nature = c.nature === undefined ? x.nature : whole(c.nature, 0, 24, '性格'); if (c.trait && !Traits.traits[c.trait]) throw new Refused(`没有这个特性：${c.trait}`);
    const skills = c.skills?.length ? [...new Set(c.skills)] : null; if (skills && (skills.length > 4 || skills.some(id => !P.moves[id]))) throw new Refused('技能最多 4 个，而且要存在');
    if (level !== x.level) { x.level = level; x.exp = P.expAt(level); } Object.assign(x, { ev, dv, nature }); if (c.trait) x.trait = c.trait; else if (c.trait === 0) delete x.trait;
    if (skills) x.moves = skills.filter(id => id !== x.fifth?.id).map(id => x.moves.find(m => m.id === id) || { id, pp: P.moves[id].pp });
  }
  find(p, catchTime) { const x = this.everyone(p).find(v => v.catchTime === catchTime); if (!x) throw new Refused('精灵不存在', 404); return x; }
  updatePet(uid, body) { const p = this.player(uid), x = this.find(p, body.catchTime); this.shape(x, body); P.learnFifth(x); P.heal(x); this.save(p); return `修改 ${P.pets[x.id].name}（${x.id}）`; }
  removePet(uid, catchTime) {
    const p = this.player(uid), x = this.find(p, catchTime); if (this.everyone(p).length === 1) throw new Refused('至少要留一只精灵'); if (this.online.has(+uid)) throw new Refused('玩家正在玩，请先踢出再删');
    for (const k of ['bag', 'reserve', 'storage']) p[k] = p[k].filter(v => v !== x); if (!p.bag.length) p.bag.push((p.reserve.length ? p.reserve : p.storage).shift()); for (const m of Marks.list(p)) if (m.pet === x.catchTime) m.pet = 0; this.save(p); return `删除 ${P.pets[x.id].name}（${x.id}）${x.level} 级`;
  }
  kick(uid) { const on = this.online.get(+uid); if (!on) throw new Refused('玩家不在线'); on.close(); }
  /* —— 操作日志 —— */
  log(operator, type, uid, action, details = '') { fs.mkdirSync(this.store.dir, { recursive: true }); fs.appendFileSync(this.file, JSON.stringify({ timestamp: Date.now(), operator: operator.email, type, uid: +uid || 0, action, details }) + '\n'); }
  logs({ page = 1, limit = 50, type = '', uid }) {
    const all = (fs.existsSync(this.file) ? fs.readFileSync(this.file, 'utf8').split('\n').filter(Boolean) : []).map((l, i) => ({ id: i + 1, ...JSON.parse(l) })).filter(l => (!type || l.type === type) && (!uid || l.uid === +uid)).reverse(), size = Math.min(PAGE_MAX, Math.max(1, +limit || 50)), from = (Math.max(1, +page || 1) - 1) * size;
    return { total: all.length, page: +page, limit: size, logs: all.slice(from, from + size) };
  }
  status() { return { uptime: process.uptime(), memory: process.memoryUsage(), onlinePlayers: this.online.size, totalPlayers: this.accounts.users().length, timestamp: Date.now() }; }
}
/** 路由：方法、路径、处理函数(gm, 路径里的参数, 请求体, 查询, 操作者)。返回的内容放进 data。 */
const names2 = { 'pet-names': petNames, 'item-names': itemNames, 'task-names': taskNames, 'skill-names': skillNames }, searches = { pets: petNames, items: itemNames, skills: skillNames, abilities: traitNames };
const ROUTES = [
  ['GET', /^auth\/current$/, (g, m, b, q, me) => ({ userId: me.uid, email: me.email, isLocal: false, permissions: ['*'] })], ['POST', /^auth\/logout$/, () => null],
  ['GET', /^auth\/whitelist$/, g => g.accounts.users().filter(u => u.admin).map(u => ({ userId: u.uid, email: u.email, permissions: ['*'] }))],
  ['POST', /^auth\/whitelist$/, (g, m, b, q, me) => { g.accounts.setAdmin(b.userId, true); g.log(me, 'account', b.userId, '设为管理员'); }], ['DELETE', /^auth\/whitelist$/, (g, m, b, q, me) => { g.accounts.setAdmin(b.userId, false); g.log(me, 'account', b.userId, '撤销管理员'); }],
  ['GET', /^invites$/, g => g.accounts.invites().map(i => ({ ...i, usedBy: i.used ? g.accounts.get(i.used)?.email : '' }))],
  ['POST', /^invites$/, (g, m, b, q, me) => { const code = g.accounts.invite({ by: me.uid, note: b.note, days: b.days ?? 7 }); g.log(me, 'account', 0, '生成邀请码', b.note); return { code }; }], ['DELETE', /^invites\/(\d+)$/, (g, [id], b, q, me) => { g.accounts.revoke(id); g.log(me, 'account', 0, '作废邀请码', `编号 ${id}`); }],
  ['GET', /^players$/, (g, m, b, q) => g.list(q)], ['GET', /^players\/(\d+)$/, (g, [uid]) => g.detail(uid)],
  ['PATCH', /^players\/(\d+)$/, (g, [uid], b, q, me) => g.log(me, 'player', uid, '修改数据', g.update(uid, b.field, b.value))],
  ['PATCH', /^players\/(\d+)\/account$/, async (g, [uid], b, q, me) => { await g.accounts.change(uid, b); g.log(me, 'account', uid, '修改账号', [b.email && '邮箱', b.password && '密码'].filter(Boolean).join('、')); }],
  ['POST', /^players\/(\d+)\/ban$/, (g, [uid], b, q, me) => { g.accounts.ban(uid, b.banType, b.reason); if (b.banType) g.online.get(+uid)?.close(); g.log(me, 'ban', uid, BAN_NAMES[b.banType], b.reason); }], ['POST', /^players\/(\d+)\/kick$/, (g, [uid], b, q, me) => { g.kick(uid); g.log(me, 'ban', uid, '踢出', b.reason); }],
  ['POST', /^items\/(\d+)$/, (g, [uid], b, q, me) => g.log(me, 'item', uid, '发送物品', g.give(uid, b.itemId, b.count))],
  ['POST', /^pets\/(\d+)$/, (g, [uid], b, q, me) => g.log(me, 'pet', uid, '发送精灵', g.givePet(uid, b))], ['PATCH', /^pets\/(\d+)$/, (g, [uid], b, q, me) => g.log(me, 'pet', uid, '修改精灵', g.updatePet(uid, b))], ['DELETE', /^pets\/(\d+)$/, (g, [uid], b, q, me) => g.log(me, 'pet', uid, '删除精灵', g.removePet(uid, b.catchTime))],
  ['GET', /^server\/status$/, g => g.status()], ['GET', /^logs$/, (g, m, b, q) => g.logs(q)],
  ['GET', /^config\/(pet-names|item-names|task-names|skill-names)$/, (g, [n]) => names2[n]()], ['GET', /^config\/natures$/, () => natures()], ['GET', /^config\/search\/(pets|items|skills|abilities)$/, (g, [n], b, q) => pick(searches[n](), q)],
  ['GET', /^config\/search\/pet-skills\/(\d+)$/, (g, [id], b, q) => pick(Object.fromEntries((P.pets[id]?.moves || []).map(([m]) => [m, P.moves[m]?.name])), q)],
];
/** 处理 /api/ 下的请求，返回 [状态码, 内容]。 */
async function handle(gm, { method, path: p, query, body, token, from }) {
  try {
    if (method === 'POST' && p === 'auth/login') { const user = await gm.accounts.verify(body.email, body.password, from); if (!user.admin) throw new Refused('这个账号不是管理员', 403); gm.log(user, 'account', user.uid, '登录后台'); return [200, { success: true, data: { token: gm.accounts.token('gm', user) } }]; }
    const me = gm.accounts.check('gm', token); if (!me) return [401, { success: false, error: '需要登录' }]; if (!me.admin) return [403, { success: false, error: '权限不足' }];
    for (const [verb, at, run] of ROUTES) { const m = verb === method && p.match(at); if (m) return [200, { success: true, data: await run(gm, m.slice(1), body, query, me) ?? null }]; }
    return [404, { success: false, error: '接口不存在' }];
  } catch (e) { if (!(e instanceof Refused)) console.error(e); return [e instanceof Refused ? e.code : 500, { success: false, error: e instanceof Refused ? e.message : '服务器内部错误' }]; }
}
module.exports = { Gm, handle };
