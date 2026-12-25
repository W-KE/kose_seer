'use strict';
const { randomInt } = require('node:crypto'), { Writer, Reader } = require('./bytes.cjs'), L = require('./layouts.cjs'), P = require('./pets.cjs'), { Battle } = require('./battle.cjs'), Shop = require('./shop.cjs'), Tonics = require('./tonics.cjs'), Forms = require('./forms.cjs'), Care = require('./care.cjs'), Bosses = require('./bosses.cjs'), Hatch = require('./hatch.cjs'), Clothes = require('./clothes.cjs'), Materials = require('./materials.cjs'), { now } = require('./store.cjs'), config = require('./config.cjs');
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
  /** 头部射击：道具，类型，落点。原样发回，客户端据此播放并判断打中了什么。 */
  2104(s, r) { const item = r.u32(), type = r.u32(), x = r.u32(), y = r.u32(); return u32(s.player.id, item, type, x, y); },
  /** 换装：件数，每件编号。 */
  2604(s, r) { const n = r.u32(), ids = r.rest().slice(0, n); Clothes.wear(s.player, ids); s.changed(); return new Writer().u32(s.player.id).list(s.player.clothes, (w, id) => w.u32(id, 1)).done(); },
  /** 捡整套服装：件数，每件编号。 */
  2606(s, r) { const n = r.u32(), code = Clothes.pick(s.player, r.rest().slice(0, n)); if (code) return s.error(2606, code); s.changed(); return u32(s.player.coins); },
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
  /** 通用兑换：兑换编号（2904 再加数量）。目前只有商城的 100 级升级秘药用到，其余仍按未实现处理。 */
  2901: (s, r) => s.exchange(2901, r.u32(), 1),
  2904: (s, r) => s.exchange(2904, r.u32(), r.u32()),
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
  /** 升级秘药：道具，捕捉时间。客户端随后自己重新读取精灵资料。 */
  2377(s, r) { const id = r.u32(), code = s.useTonic(id, r.u32(), Tonics.levelUp); return code ? s.error(2377, code) : zero(4); },
  /** 能量珠：捕捉时间，道具。 */
  2610(s, r) { const t = r.u32(), id = r.u32(), code = s.useTonic(id, t, Tonics.feed); if (code) return s.error(2610, code); const b = Tonics.beads[id]; return new Writer().u32(t).u16(b.eid).u8(b.times).done(); },
  /** 培养道具与背包里的药剂：捕捉时间，道具。带回最新资料。 */
  2326(s, r) { const t = r.u32(), code = s.useTonic(r.u32(), t, (p, item) => Care.use(p, item)); return code ? s.error(2326, code) : L.cared(s.ownPet(t)); },
  /** 指定性格：捕捉时间，性格，道具。 */
  2343(s, r) { const t = r.u32(), nature = r.u32(), code = s.useTonic(r.u32(), t, (p, item) => Care.setNature(p, item, nature)); return code ? s.error(2343, code) : zero(4); },
  /** 学习力果实、指定特性与特性升星：捕捉时间，道具。 */
  2197: (s, r) => s.care(2197, r.u32(), r.u32()), 43603: (s, r) => s.care(43603, r.u32(), r.u32()),
  /** 学习力注入：捕捉时间，哪一项，0，是否全能注入剂。 */
  9278(s, r) { const t = r.u32(), stat = r.u32(); r.u32(); const code = s.useTonic(Care.injector(s.player.items, stat, r.u32() === 1), t, p => Care.inject(p, stat)); return code ? s.error(9278, code) : zero(4); },
  /** 已提升的体力上限，满 20。 */
  4525: (s, r) => u32(s.ownPet(r.u32())?.hpUp || 0),
  /** 精灵进化仓：捕捉时间，第几个分支。客户端等到属性更新包才播放进化动画。 */
  2314(s, r) { const pet = s.ownPet(r.u32()), code = s.battle || !pet ? P.EVOLVE.CANNOT : P.evolve(pet, r.u32(), s.player.items); if (code) return s.error(2314, code); s.changed(); s.reply(2314, zero(4)); s.reply(2508, L.updateProp([pet])); },
  /** 固定了形态的精灵：捕捉时间，形态。 */
  9112: s => new Writer().list(s.allPets().filter(p => p.form), (w, p) => w.u32(p.catchTime, p.form)).done(),
  /** 固定形态（形态编号）或还原（0）。 */
  9113(s, r) { const pet = s.ownPet(r.u32()), form = r.u32(), code = s.battle || !pet ? Tonics.CANNOT : Forms.set(pet, form, s.player.items); if (code) return s.error(9113, code); s.changed(); return u32(pet.catchTime, form, form ? 1 : 0); },
  /* —— 精元孵化仓，四个位置，规则见 hatch.cjs —— */
  42400: s => L.hatchery(Hatch.view(s.player)),
  2315(s, r) { const item = r.u32(), code = Hatch.put(s.player, item, r.u32()); if (code) return s.error(2315, code); s.changed(); return zero(4); },
  2316(s, r) { r.u32(); const { code, pet } = Hatch.take(s.player, r.u32(), () => s.store.nextCatchTime(s.player)); if (code) return s.error(2316, code); s.changed(); s.reply(2316, zero(4)); s.reply(8004, L.award([], pet)); },
  /** 取出还没孵好的：种类（1 精元，另外两种没做），道具，位置。 */
  42403(s, r) { const kind = r.u32(); r.u32(); if (kind !== 1) return s.unknown(42403, kind); const code = Hatch.cancel(s.player, r.u32()); if (code) return s.error(42403, code); s.changed(); return zero(4); },
  2344: s => s.error(2344, Hatch.NO_BOOST),
  /* —— 采集：只认官方采集表里的编号，其他每日领取仍按未实现处理 —— */
  2701(s, r) { const type = r.u32(); return Materials.mines[type] ? u32(Materials.mined(s.player, type)) : s.unknown(2701, type); },
  2702(s, r) { const type = r.u32(), m = Materials.mines[type]; if (!m) return s.unknown(2702, type); const code = Materials.mine(s.player, type); if (code) return s.error(2702, code); s.changed(); return u32(0, 1, m.item, 1); },
  /* —— 对战 —— */
  2408(s, r) { const w = s.wild[r.u32()]; if (!w || s.battle || !s.player.bag.some(p => p.hp > 0)) return s.error(2408, 11001); s.wildIndex = s.wild.indexOf(w); s.beginBattle(P.create(w.id, w.level, 0), 3); return null; },
  /** 挑战 BOSS：编号，随机数。2421 是场景里直接点盖亚。 */
  2411: (s, r) => s.challenge(2411, r.u32()), 2421: s => s.challenge(2421, 'special'),
  2404(s) { if (s.battle) s.reply(2504, L.start(s.battle)); },
  2405(s, r) { if (!s.battle) return null; const acts = s.battle.turn(r.u32()); s.reply(2405, zero(0)); if (acts) s.settle(acts); },
  2407(s, r) { const b = s.battle; if (!b) return null; const dead = b.me.pet.hp <= 0; if (!b.switchTo(r.u32())) return s.error(2407, 11002); s.reply(2407, L.change(b.me)); if (!dead) s.settle(b.turn(0)); },
  /** 对战道具：捕捉时间，道具，0。用掉自己这一回合。 */
  2406(s, r) {
    r.u32(); const b = s.battle, id = r.u32(), item = P.items[id]; if (!b) return null; if (!item || !s.player.items[id]) return s.error(2406, 11003);
    const healed = b.useItem(item); if (healed === null) return s.error(2406, 11002);
    s.player.items[id]--; s.reply(2406, L.usedItem(b, id, healed)); s.settle(b.turn(0));
  },
  /** 捕捉。BOSS 捉不到：按捕捉失败处理，但不扣胶囊；不能回错误码，客户端会一直停在“等待对方”。 */
  2409(s, r) {
    const b = s.battle, item = r.u32(); if (!b) return null; const ball = Shop.BALLS[item]; if (!ball || !s.player.items[item]) return s.error(2409, 11003); if (!b.boss) s.player.items[item]--;
    if (b.boss || !b.tryCatch(ball)) { s.reply(2409, u32(0, 0)); s.settle(b.turn(0)); return; }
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
  allPets() { return [...this.player.bag, ...this.player.reserve, ...this.player.storage]; }
  ownPet(t) { return this.allPets().find(p => p.catchTime === t); }
  /** 命令实现了，但这个编号没有：记日志，回空包。 */
  unknown(cmd, id) { this.log('未实现', cmd, `编号 ${id}`); return EMPTY; }
  healAll() { [...this.player.bag, ...this.player.reserve].forEach(P.heal); this.changed(); return zero(0); }
  /** 对一只精灵使用道具，成功才扣；返回 0 或结果码。 */
  useTonic(item, catchTime, effect) {
    const pet = this.ownPet(catchTime); if (this.battle || !pet || !this.player.items[item]) return Tonics.CANNOT;
    const code = effect(pet, item); if (code) return code; this.player.items[item]--; this.changed(); return 0;
  }
  care(cmd, catchTime, item) { const code = this.useTonic(item, catchTime, (p, i) => Care.use(p, i)); return code ? this.error(cmd, code) : zero(4); }
  exchange(cmd, id, n) {
    const mid = Shop.EXCHANGES[id]; if (!mid) return this.unknown(cmd, id);
    const item = Shop.exchange(this.player, mid, n); if (!item) return this.error(cmd, Shop.GONE); this.changed(); return u32(0, 0, 0, 0, 0, 1, item, n, 0);
  }
  itemList() { return Object.entries(this.player.items).filter(([, n]) => n > 0).map(([id, n]) => [+id, n]); }
  /** 客户端自己管理的开关（看过引导等），只存 1。 */
  setBit(id, v) { if (v) this.player.bits[id] = 1; else delete this.player.bits[id]; this.changed(); }
  newWild() {
    const table = wild[this.player.map], spots = P.maps[this.player.map]?.spots || 0; this.wild = Array(SPOTS).fill(null); if (!table || !spots) return;
    const total = table.reduce((n, e) => n + e[3], 0), free = [...Array(Math.min(SPOTS, spots)).keys()];
    for (let n = 0; n < 4 && free.length; n++) { let v = Math.random() * total; const e = table.find(x => (v -= x[3]) < 0) || table[0]; this.wild[free.splice(randomInt(free.length), 1)[0]] = { id: e[0], level: randomInt(e[1], e[2] + 1) }; }
  }
  showWild() { this.reply(2004, u32(...Array.from({ length: SPOTS }, (_, i) => this.wild[i]?.id || 0))); }
  challenge(cmd, region) {
    const boss = Bosses.find(this.player.map, region); if (!boss) this.log('未实现', cmd, `地图 ${this.player.map} 的 BOSS 编号 ${region}`); if (!boss) return this.error(cmd, Bosses.NONE);
    if (this.battle || !this.player.bag.some(p => p.hp > 0)) return this.error(cmd, 11001); this.beginBattle(Bosses.create(boss), 3, boss); return null;
  }
  beginBattle(enemy, mode, boss) { this.battle = new Battle({ userId: this.player.id, bag: this.player.bag, enemy, boss }); this.reply(2503, L.ready(this.battle, this.player, mode)); }
  settle(acts) {
    const b = this.battle; if (!acts) return; this.reply(2505, L.useSkill(acts));
    if (b.over) this.endBattle(b.over === 'win' ? this.player.id : 0, 0, b.over === 'win'); else this.changed();
  }
  /** 先发经验和升级，再发结束包；客户端结算界面依赖这个顺序。 */
  endBattle(winner, reason, reward) {
    const b = this.battle, p = this.player; this.battle = null; b.me.used.forEach(Tonics.spend); if (b.missing.size) this.log('未生效的技能效果', [...b.missing].join(','), '');
    if (reward) { const p = b.me.pet; P.gainEv(p, b.foe.pet.id); const r = P.gainExp(p, b.reward()); this.reply(2508, L.updateProp([p])); if (r.learned.length) this.reply(2507, L.updateSkill([{ pet: p, learned: r.learned }])); }
    if (winner && this.wildIndex >= 0) this.wild[this.wildIndex] = null; this.wildIndex = -1; const loot = [];
    if (reward && b.boss) { p.coins += b.boss.coins; const first = Bosses.beaten(p, b.boss); if (first) this.reply(41048, u32(b.boss.task, Bosses.COMPLETE)); if (first && b.boss.essence) loot.push([b.boss.essence, 1]); }
    else if (reward) { const item = Materials.drop(p, b.foe.pet.id); if (item) loot.push([item, 1]); Shop.reward(p, b.foe.pet.level); }
    this.changed(); this.reply(2506, L.fightOver(b, winner, reason)); if (reward) { this.reply(CHANGE_COINS, u32(p.coins)); if (loot.length) this.reply(8004, L.award(loot)); }
  }
}
module.exports = { Session, handlers: H };
