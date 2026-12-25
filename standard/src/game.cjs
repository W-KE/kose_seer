'use strict';
const { randomInt } = require('node:crypto'), { Writer, Reader } = require('./bytes.cjs'), L = require('./layouts.cjs'), P = require('./pets.cjs'), { Battle } = require('./battle.cjs'), Shop = require('./shop.cjs'), { now } = require('./store.cjs'), config = require('./config.cjs');
const { sessionKey } = require('./cipher.cjs'), wild = require('../data/wild-pets.json').maps;
/** 告知最新赛尔豆数，客户端自己弹“获得多少” */
const CHANGE_COINS = 11187;
const EMPTY = Buffer.alloc(4096), SPOTS = 9, zero = n => Buffer.alloc(n), u32 = (...v) => new Writer().u32(...v).done();
/**
 * 每个处理函数收到 (会话, 读取器)，返回 Buffer 作为同号回包，返回 undefined 表示已自行回复或不需要回复。
 * 没有实现的命令回一段全 0 的包体，客户端会读成“数量 0 / 空”，同时记到日志里。
 */
const H = {
  /* —— 登录程序（明文）—— */
  105: () => L.servers(config.gameHost, config.gamePort),
  106: () => new Writer().list([1], (w, id) => w.u32(id, 1).text(config.gameHost, 16).u16(config.gamePort).u32(0)).done(),
  109: () => u32(0), 111: () => u32(0),
  /* —— 进入游戏 —— */
  1001(s) { s.newWild(); const seed = randomInt(1, 0x7fffffff); s.player.lastLogin = now(); s.reply(1001, L.login(s.player, seed)); s.key = sessionKey(seed, s.player.id); },
  1002: () => u32(now(), 0),
  2051: s => L.simple(s.player), 2052: s => L.more(s.player),
  1020: () => null, 1022: () => null, 2441: (s, r) => u32(s.player.id, r.u32()),
  2001(s, r) {
    const type = r.u32(), map = r.u32(), x = r.u32(), y = r.u32(), p = s.player; if (type === 0 && P.maps[map]) { p.map = map; s.newWild(); }
    p.x = x || P.maps[map]?.x || 480; p.y = y || P.maps[map]?.y || 300; s.changed();
    return L.person(new Writer(), p, map, p.x, p.y).done();
  },
  2002: s => u32(s.player.id),
  2003(s) { s.reply(2003, L.person(new Writer().u32(1), s.player, s.player.map, s.player.x, s.player.y).done()); s.showWild(); },
  2101(s, r) { const kind = r.u32(), x = r.u32(), y = r.u32(); s.player.x = x; s.player.y = y; return new Writer().u32(kind, s.player.id, x, y, 0, 0).done(); },
  /* —— 道具 —— */
  4475: (s, r) => { const from = r.u32(), to = r.u32(); return L.items(s.itemList().filter(([id]) => id >= from && id <= to)); },
  /** 对战里的捕捉、道具面板 */
  45792: s => L.items(s.itemList()),
  42399: (s, r) => { r.u32(); const ids = r.rest(); return L.items(s.itemList().filter(([id]) => ids.includes(id))); },
  /* —— 商店，规则见 shop.cjs —— */
  /** 米币（真实充值）余额：恒为 0。 */
  1103: () => u32(0),
  /** 是否已绑定手机：答“已绑定”，不然买米币商品时客户端会要手机号。 */
  42386: () => u32(1),
  2601(s, r) { const id = r.u32(), n = r.u32(), code = Shop.buyWithCoins(s.player, id, n); if (code) return s.error(2601, code); s.changed(); return u32(s.player.coins, id, n, 0); },
  /** 钻石余额，单位是百分之一颗；后两个数是锁定标记和欠款。 */
  1105: s => u32(s.player.diamonds * 100, 0, 0),
  1104(s, r) {
    const id = r.u32(), n = r.u16(), code = Shop.buyWithDiamonds(s.player, id, n); if (code) return s.error(1104, code); s.changed();
    s.reply(1104, u32(0, Shop.diamonds[id].price * n * 100, s.player.diamonds * 100)); if (!Shop.diamonds[id].mid) s.reply(8004, L.award([[Shop.diamonds[id].item, n]]));
  },
  /** 把钻石商品的中间物品换成实物：中间物品，数量。 */
  45775(s, r) { const mid = r.u32(), n = r.u32(), item = Shop.exchange(s.player, mid, n); if (!item) return s.error(45775, Shop.GONE); s.changed(); s.reply(45775, zero(4)); s.reply(8004, L.award([[item, n]])); },
  /** 购物车：查看 / 放入（数量，每件：商品、数量）/ 改数量（方式 1 移除、2 改为，商品，数量）/ 结账。 */
  45115: s => new Writer().list(Object.entries(s.player.cart), (w, [id, n]) => w.u32(+id, n)).done(),
  45113(s, r) { const n = r.u32(); if (n > 20) return s.error(45113, Shop.BAD_COUNT); const list = Array.from({ length: n }, () => [r.u32(), r.u32()]), code = Shop.addToCart(s.player, list); if (code) return s.error(45113, code); s.changed(); return zero(4); },
  45114(s, r) { r.u32(); const code = Shop.setCart(s.player, r.u32(), r.u32()); if (code) return s.error(45114, code); s.changed(); return zero(4); },
  1110(s) { const { code, cost, got } = Shop.buyCart(s.player); if (code) return s.error(1110, code); s.changed(); s.reply(1110, u32(0, cost * 100, s.player.diamonds * 100)); if (got.length) s.reply(8004, L.award(got)); },
  /* —— 精灵 —— */
  2301(s, r) { const t = r.u32(), p = s.ownPet(t); return p ? L.pet(new Writer(), p).done() : null; },
  43706: s => new Writer().list(s.player.bag, L.pet).list(s.player.reserve, L.pet).done(),
  2303(s, r) { const from = r.u32(), to = r.u32(), list = s.player.storage.filter(p => p.id >= from && p.id < to || from === to); return new Writer().list(list, (w, p) => w.u32(p.id, 0, p.catchTime, p.level)).done(); },
  /** 精灵仓库面板：全部精灵按序号分段取，附所在位置（0 仓库，1 出战背包，2 首发，7 待命背包）。 */
  45543(s, r) {
    const from = r.u32(), to = r.u32(), { bag, reserve, storage } = s.player, all = [...bag.map((p, i) => [p, i ? 1 : 2]), ...reserve.map(p => [p, 7]), ...storage.map(p => [p, 0])];
    return new Writer().list(all.slice(from, to + 1), (w, [p, at]) => w.u32(p.id, p.catchTime, at, p.level)).done();
  },
  /** 移动精灵：0 入库，1 出战背包，2 待命背包。出战背包至少留一只。 */
  2304(s, r) {
    const t = r.u32(), to = r.u32(), all = [s.player.storage, s.player.bag, s.player.reserve], from = all.findIndex(l => l.some(p => p.catchTime === t)), p = all[from]?.find(x => x.catchTime === t);
    if (!p || !all[to] || s.battle) return s.error(2304, 11004);
    if (from !== to) {
      if (to && all[to].length >= 6 || from === 1 && s.player.bag.length === 1) return s.error(2304, 11005);
      all[from].splice(all[from].indexOf(p), 1); all[to].push(p); s.changed();
    }
    return L.placed(s.player, p, to);
  },
  /** 换技能：捕捉时间，1，1，旧技能，新技能。新技能必须是当前等级已能学会的。 */
  2312(s, r) {
    const t = r.u32(); r.u32(); r.u32(); const old = r.u32(), id = r.u32(), p = s.ownPet(t), i = p ? p.moves.findIndex(m => m.id === old) : -1;
    if (s.battle || i < 0 || p.moves.some(m => m.id === id) || !P.pets[p.id].moves.some(([m, l]) => m === id && l <= p.level)) return s.error(2312, 11006);
    p.moves[i] = { id, pp: P.moves[id].pp }; s.changed(); return u32(t);
  },
  /** 调整技能顺序：捕捉时间 + 4 个技能（空位为 0）。 */
  2328(s, r) {
    const t = r.u32(), ids = r.rest().filter(Boolean), p = s.ownPet(t);
    if (s.battle || !p || ids.length !== p.moves.length || !p.moves.every(m => ids.includes(m.id))) return s.error(2328, 11006);
    p.moves.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); s.changed(); return u32(t);
  },
  2306: s => s.healAll(),
  /** 新版背包的“全体恢复”。 */
  47136: s => s.healAll(),
  2308(s, r) { const t = r.u32(), i = s.player.bag.findIndex(p => p.catchTime === t); if (i > 0) { s.player.bag.unshift(...s.player.bag.splice(i, 1)); s.changed(); } return u32(t); },
  2310(s, r) { const t = r.u32(), p = s.player.bag.find(x => x.catchTime === t); if (p) { P.heal(p); s.changed(); } return u32(t); },
  /* —— 对战 —— */
  2408(s, r) { const w = s.wild[r.u32()]; if (!w || s.battle || !s.player.bag.some(p => p.hp > 0)) return s.error(2408, 11001); s.wildIndex = s.wild.indexOf(w); s.beginBattle(P.create(w.id, w.level, 0), 3); return null; },
  2404(s) { if (s.battle) s.reply(2504, L.start(s.battle)); },
  2405(s, r) { if (!s.battle) return null; const acts = s.battle.turn(r.u32()); s.reply(2405, zero(0)); if (acts) s.settle(acts); },
  2407(s, r) { const b = s.battle; if (!b) return null; const dead = b.me.pet.hp <= 0; if (!b.switchTo(r.u32())) return s.error(2407, 11002); s.reply(2407, L.change(b.me)); if (!dead) s.settle(b.turn(0)); },
  /** 对战道具：捕捉时间，道具，0。用掉自己这一回合。 */
  2406(s, r) {
    r.u32(); const b = s.battle, id = r.u32(), item = P.items[id]; if (!b) return null; if (!item || !s.player.items[id]) return s.error(2406, 11003);
    const healed = b.useItem(item); if (healed === null) return s.error(2406, 11002);
    s.player.items[id]--; s.reply(2406, L.usedItem(b, id, healed)); s.settle(b.turn(0));
  },
  2409(s, r) {
    const b = s.battle, item = r.u32(); if (!b) return null; const ball = Shop.BALLS[item]; if (!ball || !s.player.items[item]) return s.error(2409, 11003); s.player.items[item]--;
    if (!b.tryCatch(ball)) { s.reply(2409, u32(0, 0)); s.settle(b.turn(0)); return; }
    const p = b.foe.pet; p.catchTime = s.store.nextCatchTime(s.player); p.map = s.player.map; (s.player.bag.length < 6 ? s.player.bag : s.player.storage).push(p);
    s.reply(2409, u32(p.catchTime, p.id)); s.endBattle(s.player.id, 0, false);
  },
  2410(s) { if (!s.battle) return null; s.reply(2410, zero(0)); s.endBattle(0, 1, false); },
  /* —— 批量开关、计数：没有记录的都是 0 —— */
  42023: (s, r) => { const n = Math.min(r.u32(), 20000), w = new Writer().u32(n); for (let i = 0; i < n; i++) w.u8(s.player.bits[r.u32()] ? 1 : 0); return w.done(); },
  42019: (s, r) => { s.setBit(r.u32(), r.u32()); return zero(0); },
  42036: (s, r) => { for (let n = r.u32(); n-- && r.left >= 3;) s.setBit(r.u16(), r.u8()); return zero(0); },
  46046: (s, r) => { const n = Math.min(r.u32(), 5000), w = new Writer().u32(n); for (let i = 0; i < n; i++) w.u32(s.player.forever[r.u32()] || 0); return w.done(); },
  9003: s => u32(s.player.id, 0),
  /** 未读邮件数；第二个数不是 1 时客户端会立刻重新询问，形成死循环。 */
  41253: () => u32(0, 1),
  /** 是否已实名：本地单人服没有实名系统，也不收集身份信息，直接回“是”，否则客户端会挡住整个画面。 */
  45773: () => u32(1, 0),
  /** 登记年龄，同上：回成年，避免客户端按 0 岁限制在线时间。 */
  45777: () => u32(18),
};
class Session {
  constructor({ store, send, log }) { Object.assign(this, { store, sendRaw: send, log, key: null, player: store.get(), wild: [], battle: null, wildIndex: -1, counts: new Map() }); }
  handle({ cmd, body }) {
    const fn = H[cmd], known = !!fn; this.log(known ? '收' : '未实现', cmd, body.length <= 40 ? new Reader(body).rest().join(',') : `${body.length} 字节`);
    if (!fn) { this.counts.set(cmd, (this.counts.get(cmd) || 0) + 1); return this.reply(cmd, EMPTY); }
    const out = fn(this, new Reader(body)); if (out === null) this.reply(cmd, zero(0)); else if (out) this.reply(cmd, out);
  }
  reply(cmd, body, result = 0) { this.sendRaw(cmd, this.player.id, result, body); }
  /** 大于 1000 的结果码会让客户端弹出对应的官方提示。 */
  error(cmd, code) { this.reply(cmd, zero(0), code); }
  changed() { this.store.save(this.player); }
  ownPet(t) { return [...this.player.bag, ...this.player.reserve, ...this.player.storage].find(p => p.catchTime === t); }
  healAll() { [...this.player.bag, ...this.player.reserve].forEach(P.heal); this.changed(); return zero(0); }
  itemList() { return Object.entries(this.player.items).filter(([, n]) => n > 0).map(([id, n]) => [+id, n]); }
  /** 客户端自己管理的开关（看过引导等），只存 1。 */
  setBit(id, v) { if (v) this.player.bits[id] = 1; else delete this.player.bits[id]; this.changed(); }
  newWild() {
    const table = wild[this.player.map], spots = P.maps[this.player.map]?.spots || 0; this.wild = Array(SPOTS).fill(null); if (!table || !spots) return;
    const total = table.reduce((n, e) => n + e[3], 0), free = [...Array(Math.min(SPOTS, spots)).keys()];
    for (let n = 0; n < 4 && free.length; n++) { let v = Math.random() * total; const e = table.find(x => (v -= x[3]) < 0) || table[0]; this.wild[free.splice(randomInt(free.length), 1)[0]] = { id: e[0], level: randomInt(e[1], e[2] + 1) }; }
  }
  showWild() { this.reply(2004, u32(...Array.from({ length: SPOTS }, (_, i) => this.wild[i]?.id || 0))); }
  beginBattle(enemy, mode) { this.battle = new Battle({ userId: this.player.id, bag: this.player.bag, enemy }); this.reply(2503, L.ready(this.battle, this.player, mode)); }
  settle(acts) {
    const b = this.battle; if (!acts) return; this.reply(2505, L.useSkill(acts));
    if (b.over) this.endBattle(b.over === 'win' ? this.player.id : 0, 0, b.over === 'win'); else this.changed();
  }
  /** 先发经验和升级，再发结束包；客户端结算界面依赖这个顺序。 */
  endBattle(winner, reason, reward) {
    const b = this.battle, p = this.player; this.battle = null; if (b.missing.size) this.log('未生效的技能效果', [...b.missing].join(','), '');
    if (reward) { const p = b.me.pet, r = P.gainExp(p, b.reward()); this.reply(2508, L.updateProp([p])); if (r.learned.length) this.reply(2507, L.updateSkill([{ pet: p, learned: r.learned }])); }
    if (winner && this.wildIndex >= 0) this.wild[this.wildIndex] = null; this.wildIndex = -1; if (reward) Shop.reward(p, b.foe.pet.level); this.changed(); this.reply(2506, L.fightOver(b, winner, reason));
    if (reward) this.reply(CHANGE_COINS, u32(p.coins));
  }
}
module.exports = { Session, handlers: H };
