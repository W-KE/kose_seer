'use strict';
const { randomInt } = require('node:crypto'), { Writer, Reader } = require('./bytes.cjs'), L = require('./layouts.cjs'), P = require('./pets.cjs'), { Battle } = require('./battle.cjs'), Shop = require('./shop.cjs'), Tonics = require('./tonics.cjs'), Forms = require('./forms.cjs'), Care = require('./care.cjs'), OneKey = require('./one-key.cjs'), Bosses = require('./bosses.cjs'), Hatch = require('./hatch.cjs'), Clothes = require('./clothes.cjs'), Rewards = require('./rewards.cjs'), Tasks = require('./tasks.cjs'), Story = require('./story.cjs'), Daily = require('./daily.cjs'), Home = require('./home.cjs'), Materials = require('./materials.cjs'), { now } = require('./store.cjs'), config = require('./config.cjs');
const Muse = require('./muse.cjs');
const { sessionKey } = require('./cipher.cjs'), wild = P.wild, Dex = require('./dex.cjs'), Achieve = require('./achieve.cjs'), Marks = require('./marks.cjs'), Spet = require('./spet.cjs'), Trial = require('./trial.cjs'), SActivity = require('./sactivity.cjs'), NewYear = require('./new-year.cjs'), Akexiya = require('./akexiya.cjs'), Puni = require('./puni.cjs'), HolyPuni = require('./holy-puni.cjs'), Shengting = require('./shengting.cjs'), Towers = require('./towers.cjs'), Wish = require('./wish.cjs'), Titan = require('./titan.cjs'), Kings = require('./kings.cjs'), Resist = require('./resist.cjs'), Stones = require('./stones.cjs'), Super = require('./super-evolution.cjs'), MainPets = require('./main-pets.cjs'), Fusion = require('./fusion.cjs'), Newcomer = require('./newcomer.cjs'), Gear = require('./gear.cjs'), Dark = require('./dark.cjs'), Anniversary = require('./anniversary.cjs'), Career = require('./career.cjs'), GearSources = require('./gear-sources.cjs'), TrainDoor = require('./train-door.cjs');
/** 告知最新赛尔豆数，客户端自己弹“获得多少” */
const CHANGE_COINS = 11187;
/** 部分主线看完后的抽奖面板：奖品只在官方服务端，这里报 4 次机会都用完，免得点了没反应。 */
const DRAWS = 4, NO_DRAWS = new Set([881, 883, 887, 6097]);
const { KIND } = Daily, EMPTY = Buffer.alloc(4096), SPOTS = 9, zero = n => Buffer.alloc(n), u32 = (...v) => new Writer().u32(...v).done();
/**
 * 每个处理函数收到 (会话, 读取器)，返回 Buffer 作为同号回包，返回 undefined 表示已自行回复或不需要回复。
 * 没有实现的命令回一段全 0 的包体，客户端会读成“数量 0 / 空”，同时记到日志里。
 */
const Collect = require('./collect.cjs');
const H = {
  /* —— 登录程序（明文）—— */
  105: () => L.servers(config.gameHost, config.gamePort),
  106: () => new Writer().list([1], (w, id) => w.u32(id, 1).text(config.gameHost, 16).u16(config.gamePort).u32(0)).done(),
  109: () => u32(0), 111: () => u32(0),
  /* —— 进入游戏 —— */
  1001(s) { s.entered?.(); s.newWild(); const seed = randomInt(1, 0x7fffffff); s.player.lastLogin = now(); Wish.enter(s.player, s); Daily.record(s.player, KIND.LOGIN); s.changed(); s.news = []; s.reply(1001, L.login(s.player, seed)); s.key = sessionKey(seed, s.player.id); },
  1002: () => u32(now(), 0),
  2051: s => L.simple(s.player), 2052: s => L.more(s.player),
  1020: () => null, 1022: () => null, 2441: (s, r) => u32(s.player.id, r.u32()),
  2001(s, r) {
    const type = r.u32(), map = r.u32(), x = r.u32(), y = r.u32(), p = s.player; s.home = false; if (type === 0 && P.maps[map]) { p.map = map; s.newWild(); } if (map !== TrainDoor.MAP) s.trainDoor = null;
    p.x = x || P.maps[map]?.x || 480; p.y = y || P.maps[map]?.y || 300; s.changed();
    s.reply(2001, L.person(new Writer(), p, map, p.x, p.y).done()); if (s.recruit && !Newcomer.active(p)) { s.recruit = false; s.coins(); } // 剧情里得的赛尔豆结业后再告诉客户端，免得提示框挡住指引
  },
  2002: s => u32(s.player.id),
  2003(s) { s.reply(2003, L.person(new Writer().u32(1), s.player, s.home ? s.player.id : s.player.map, s.player.x, s.player.y).done()); s.showWild(); },
  /** 进自己的小屋（“基地”按钮）：出战精灵，类型，屋主，坐标。客户端等的是“进地图”回包，地图号就是屋主的米米号。存档仍记着外面的地图；出门（10003）后客户端会自己再发 2001。 */
  10001(s, r) {
    r.u32(); r.u32(); const owner = r.u32(), x = r.u32(), y = r.u32(), p = s.player; if (owner !== p.id) return EMPTY;
    s.home = true; s.reply(10001, EMPTY); s.reply(2001, L.person(new Writer(), p, owner, x || 480, y || 300).done());
  },
  10003: () => EMPTY,
  /** 小屋里摆的家具：屋主，房间，家具 */
  10006: s => new Writer().u32(s.player.id, 0).list(Home.placed(s.player), (w, v) => w.u32(...v)).done(),
  10007: s => new Writer().list(Home.owned(s.player), (w, v) => w.u32(...v)).done(),
  /** 保存摆放：房间，件数，每件 5 个数 */
  10008(s, r) { r.u32(); const n = r.u32(), v = r.rest(), list = []; for (let i = 0; i < n && (i + 1) * 5 <= v.length; i++) list.push(v.slice(i * 5, i * 5 + 5)); Home.arrange(s.player, list); s.changed(); return EMPTY; },
  2101(s, r) { const kind = r.u32(), x = r.u32(), y = r.u32(); s.player.x = x; s.player.y = y; return new Writer().u32(kind, s.player.id, x, y, 0, 0).done(); },
  /** 头部射击：道具，类型，落点。原样发回，客户端据此播放并判断打中了什么。 */
  2104(s, r) { const item = r.u32(), type = r.u32(), x = r.u32(), y = r.u32(); return u32(s.player.id, item, type, x, y); },
  /** 换装：件数，每件编号。 */
  2604(s, r) { const n = r.u32(), ids = r.rest().slice(0, n); Clothes.wear(s.player, ids); s.changed(); return new Writer().u32(s.player.id).list(s.player.clothes, (w, id) => w.u32(id, 1)).done(); },
  /** 捡整套服装：件数，每件编号。 */
  2606(s, r) { const n = r.u32(), code = Shop.buyClothes(s.player, r.rest().slice(0, n)); if (code) return s.error(2606, code); s.changed(); return u32(s.player.coins); },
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
    const id = r.u32(), n = r.u16(), own = Shengting.buy(s.player, id, n) ?? MainPets.buy(s.player, id, n) ?? Akexiya.buy(s.player, id, n) ?? Kings.buy(s.player, id, n) ?? HolyPuni.buy(s.player, id, n) ?? NewYear.purchase(s.player, id, n) ?? Spet.buy(s.player, id, n); // 活动里买次数、一键
    if (own) { if (own.code) return s.error(1104, own.code); s.changed(); return s.reply(1104, u32(0, own.price * 100, s.player.diamonds * 100)); }
    const bundle = Shop.diamonds[id]?.bundle, fresh = bundle?.filter(i => !s.player.items[i]), code = Shop.buyWithDiamonds(s.player, id, n); if (code) return s.error(1104, code); s.changed();
    s.reply(1104, u32(0, Shop.diamonds[id].price * n * 100, s.player.diamonds * 100)); if (bundle) s.reply(8004, L.award(fresh.map(i => [i, 1]))); else if (!Shop.diamonds[id].mid) s.reply(8004, L.award([[Shop.diamonds[id].item, n]]));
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
    if (s.battle || i < 0 || p.moves.some(m => m.id === id) || p.stone !== id && !P.pets[p.id].moves.some(([m, l]) => m === id && l <= p.level)) return s.error(2312, 11006);
    p.moves[i] = { id, pp: P.moves[id].pp }; s.changed(); return u32(t);
  },
  /** 除了按等级能学的，还有哪些技能可以换上（编号，1）：装过的技能石。 */
  2336(s, r) { const p = s.ownPet(r.u32()); return new Writer().list(p?.stone ? [p.stone] : [], (w, id) => w.u32(id, 1)).done(); },
  /** 第五技能：已学会的额外第五技能（初始的由客户端自己补上）；换第五技能：捕捉时间，旧，新。 */
  41832(s, r) { const p = s.ownPet(r.u32()); return new Writer().list(p ? P.fifths(p).slice(1) : [], (w, id) => w.u32(id)).done(); },
  41831(s, r) { const p = s.ownPet(r.u32()); r.u32(); const id = r.u32(); if (s.battle || !p || !P.fifths(p).includes(id)) return s.error(41831, 11006); if (p.fifth.id !== id) p.fifth = { id, pp: P.maxPp(p, id) }; s.changed(); return zero(4); },
  /* —— 技能石，规则见 stones.cjs —— */
  /** 使用：捕捉时间，石头，替换哪个技能，类别。回是否完美和技能编号。 */
  2632(s, r) { const p = s.ownPet(r.u32()), id = s.battle ? 0 : Stones.use(s.player, p, r.u32(), r.u32(), r.u32()); return s.done(2632, id ? 0 : Marks.CANNOT, u32(id % 100000 > 999 ? 1 : 0, id)); },
  2634(s, r) { const got = s.battle ? null : Stones.open(s.player, r.u32(), r.u32()); return s.done(2634, got ? 0 : Marks.CANNOT, got && u32(got.length, ...got)); },
  /** 合成：四块石头。回是否成功、得到什么、损毁了几块、各是第几块。 */
  2633(s, r) { const out = s.battle ? null : Stones.compose(s.player, r.rest()); if (!out) return s.done(2633, Marks.CANNOT); s.changed(); s.reply(2633, new Writer().u32(out.id ? 1 : 0, out.id).list(out.lost, (w, i) => w.u32(i)).done()); s.reply(CHANGE_COINS, u32(s.player.coins)); },
  /** 调整技能顺序：捕捉时间 + 4 个技能（空位为 0）。 */
  2328(s, r) {
    const t = r.u32(), ids = r.rest().filter(Boolean), p = s.ownPet(t);
    if (s.battle || !p || ids.length !== p.moves.length || !p.moves.every(m => ids.includes(m.id))) return s.error(2328, 11006);
    p.moves.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); s.changed(); return u32(t);
  },
  2306: s => s.healAll(),
  /** 新版背包的“全体恢复”。 */
  47136: s => s.healAll(),
  /** 背包满时用仓库里的换掉一只：第几格，背包里的，仓库里的。两边原地对换。 */
  41467(s, r) {
    r.u32(); const a = r.u32(), b = r.u32(), p = s.player, bag = [p.bag, p.reserve].find(l => l.some(x => x.catchTime === a)), i = bag?.findIndex(x => x.catchTime === a), j = p.storage.findIndex(x => x.catchTime === b); if (s.battle || !bag || j < 0) return s.error(41467, 11004);
    [bag[i], p.storage[j]] = [p.storage[j], bag[i]]; s.changed(); return zero(4);
  },
  /** 两只精灵换位置：各为序号、捕捉时间。序号是客户端自己排的，只认捕捉时间。 */
  41462(s, r) {
    const [, a, , b] = r.rest(), all = [s.player.bag, s.player.reserve], spot = t => { for (const l of all) { const i = l.findIndex(p => p.catchTime === t); if (i >= 0) return [l, i]; } }, x = spot(a), y = spot(b); if (s.battle || !x || !y) return s.error(41462, 11004);
    [x[0][x[1]], y[0][y[1]]] = [y[0][y[1]], x[0][x[1]]]; s.changed(); return zero(4);
  },
  2308(s, r) { const t = r.u32(), i = s.player.bag.findIndex(p => p.catchTime === t); if (i > 0) s.player.bag.unshift(...s.player.bag.splice(i, 1)); if (s.lastLesson) Newcomer.graduate(s.player); if (i >= 0) s.changed(); return u32(t); },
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
  /** 一键超级极品：捕捉时间，勾选项，性格，六项学习力。面板的学习力顺序是攻击、防御、特攻、特防、速度、体力，存档里体力在最前。 */
  43138(s, r) { const pet = s.ownPet(r.u32()), bits = r.u32(), nature = r.u32(), ev = Array.from({ length: 6 }, () => r.u32()); ev.unshift(ev.pop()); const code = s.battle ? Care.CANNOT : OneKey.apply(s.player, pet, bits, nature, ev); if (code) return s.error(43138, code); Daily.record(s.player, KIND.CARE); s.changed(); return zero(4); },
  /** 已提升的体力上限，满 20。 */
  4525: (s, r) => u32(s.ownPet(r.u32())?.hpUp || 0),
  /** 精灵进化仓：捕捉时间，第几个分支。客户端等到属性更新包才播放进化动画。 */
  2314(s, r) { const pet = s.ownPet(r.u32()), code = s.battle || !pet ? P.EVOLVE.CANNOT : Super.machine(s.player, pet, r.u32()); if (code) return s.error(2314, code); Daily.record(s.player, KIND.CARE); s.changed(); s.reply(2314, zero(4)); s.reply(2508, L.updateProp([pet])); },
  /** 官方活动面板的超进化：捕捉时间，超进化编号。客户端收到后自己重取精灵资料。 */
  43076(s, r) { const t = r.u32(), id = r.u32(), pet = s.ownPet(t), code = s.battle || !pet ? P.EVOLVE.CANNOT : MainPets.evolve(s.player, pet, id) ?? NewYear.evolve(s.player, pet, id) ?? HolyPuni.evolve(s.player, pet, id) ?? MainPets.whole(s.player, pet, id) ?? Super.byId(s.player, pet, id); if (code) return s.error(43076, code); Daily.record(s.player, KIND.CARE); s.changed(); return u32(t, id); },
  /** 某个超进化做过没有：按编号查；按记录位查（1 字节）。 */
  43078: (s, r) => u32(Super.done(s.player, r.u32()) ? 1 : 0),
  46075: (s, r) => Buffer.from([s.player.bits[r.u32()] ? 1 : 0]),
  /** 固定了形态的精灵：捕捉时间，形态。 */
  9112: s => new Writer().list(s.allPets().filter(p => p.form), (w, p) => w.u32(p.catchTime, p.form)).done(),
  /** 固定形态（形态编号）或还原（0）。 */
  9113(s, r) { const pet = s.ownPet(r.u32()), form = r.u32(), code = s.battle || !pet ? Tonics.CANNOT : Forms.set(pet, form, s.player.items); if (code) return s.error(9113, code); s.changed(); return u32(pet.catchTime, form, form ? 1 : 0); },
  /* —— 抗性，规则见 resist.cjs —— */
  41690(s, r) { const pet = s.ownPet(r.u32()); return s.done(41690, !pet || s.battle ? Marks.CANNOT : Resist.open(pet, s.player.items)); },
  /** 强化：捕捉时间，1，三项伤害抗性各升几级（每 8 位一项）；或 捕捉时间，2，控制类，弱化类。 */
  41695(s, r) { const pet = s.ownPet(r.u32()), kind = r.u32(), a = r.u32(), b = r.u32(), three = v => [v & 255, v >> 8 & 255, v >> 16 & 255]; return s.done(41695, !pet || s.battle || kind > 2 ? Marks.CANNOT : Resist.upgrade(pet, s.player.items, kind, kind === 1 ? three(a) : [...three(a), ...three(b)])); },
  41691(s, r) { const pet = s.ownPet(r.u32()); return s.done(41691, !pet || s.battle ? Marks.CANNOT : Resist.reset(pet, s.player.items, 1)); },
  41692(s, r) { const pet = s.ownPet(r.u32()); return s.done(41692, !pet || s.battle ? Marks.CANNOT : Resist.reset(pet, s.player.items, 2)); },
  /** 更换异常抗性：捕捉时间，道具，锁定位，六格各指定什么（100 不变）。 */
  41450(s, r) { const pet = s.ownPet(r.u32()), item = r.u32(), locks = r.u32(); return s.done(41450, !pet || s.battle ? Marks.CANNOT : Resist.swap(pet, s.player.items, item, locks, r.rest())); },
  /* —— 刻印，规则见 marks.cjs —— */
  /** 分页列表：位置，种类，从第几个起，一页几个。开头的数是后面有多少个 32 位数。 */
  46160(s, r) { const at = r.u32(), kind = r.u32(), from = r.u32(), list = Marks.query(s.player, at, kind).slice(from, from + r.u32()), w = new Writer().u32(list.length * 14); for (const m of list) Marks.write(w, m); return w.done(); },
  46166: s => u32(...[Marks.BAG, Marks.FORGE, Marks.STORE].map(at => Marks.query(s.player, at, 0).length)),
  41185(s, r) { const from = r.u32(), to = r.u32(); return new Writer().list(Marks.list(s.player).filter(m => m.at !== Marks.FORGE && m.id >= from && m.id <= to), (w, m) => w.u32(m.t, m.id, m.mon, m.move, ...m.adj, m.gem, m.pet)).done(); },
  2360(s, r) { return new Writer().list(Marks.counts(s.player, r.u32(), r.u32()), (w, v) => w.u32(...v)).done(); },
  /** 绑定：刻印，捕捉时间，精灵编号，技能。第二个编号是远征面板给不在背包里的精灵用的，下同。 */
  41190(s, r, cmd = 41190) { const m = Marks.find(s.player, r.u32()), pet = s.ownPet(r.u32()); r.u32(); return s.done(cmd, s.battle ? Marks.CANNOT : Marks.bind(s.player, m, pet, r.u32())); },
  45549: (s, r) => H[41190](s, r, 45549),
  /** 装上（刻印编号，全能刻印再加获得时间）或卸下（编号 0）：捕捉时间，哪个孔。 */
  2359(s, r, cmd = 2359) { const t = r.u32(), pet = s.ownPet(t), hole = r.u32(), id = r.u32(), stamp = r.u32(); return s.done(cmd, s.battle ? Marks.CANNOT : id ? Marks.wear(s.player, pet, hole, id, stamp) : Marks.off(s.player, pet, hole), u32(t, hole, id)); },
  45548: (s, r) => H[2359](s, r, 45548),
  2122(s, r, cmd = 2122) { return s.done(cmd, s.battle ? Marks.CANNOT : Marks.openCommon(s.player, s.ownPet(r.u32()))); },
  42101: (s, r) => H[2122](s, r, 42101),
  /** 下一级要多少泰坦之灵。 */
  42314(s, r) { r.u32(); const m = Marks.find(s.player, r.u32()); return u32(m ? Marks.upgradeCost(m) : 0); },
  /** 强化；官方分“强化”“保存”两步，这里第一步就生效。 */
  41186: (s, r) => s.done(41186, s.battle ? Marks.CANNOT : Marks.strengthen(s.player, Marks.find(s.player, r.u32()))), 41188: () => zero(4),
  /** 镶宝石：刻印，宝石。回是否成功和失败时退回的宝石。 */
  41189(s, r) { const out = s.battle ? null : Marks.inlay(s.player, Marks.find(s.player, r.u32()), r.u32()); return s.done(41189, out ? 0 : Marks.CANNOT, out && u32(out.ok ? 1 : 0, ...out.back)); },
  41191(s, r) { const out = s.battle ? null : Marks.resolve(s.player, Marks.find(s.player, r.u32())); return s.done(41191, out ? 0 : Marks.CANNOT, out && u32(...out.back, ...out.extra)); },
  41192(s, r) { const out = s.battle ? null : Marks.resolve(s.player, Marks.free(s.player, r.u32())); return s.done(41192, out ? 0 : Marks.CANNOT); },
  /** 宝石：合成（种数，宝石，投入几颗；回 0 为成功）、二代升级、粉碎、熔炼原核、原核重铸。 */
  47084(s, r) { r.u32(); return s.done(47084, Marks.merge(s.player, r.u32(), r.u32()), u32(0)); },
  45790: (s, r) => s.done(45790, Marks.refine(s.player, r.u32(), r.u32())), 45779: (s, r) => s.done(45779, Marks.smash(s.player, r.u32(), r.u32())),
  45791: (s, r) => s.done(45791, Marks.smelt(s.player, r.u32())), 45780: (s, r) => s.done(45780, Marks.recast(s.player, r.u32())),
  /** 合成全效刻印：能力刻印，技能刻印，魂石数。 */
  46199(s, r) { const out = Marks.synthesize(s.player, r.u32(), r.u32(), r.u32()); return s.done(46199, out ? 0 : Marks.CANNOT, out && u32(out.ok ? 1 : 0)); },
  /** 铸造间：用第几台机器铸、全部拾取、卖掉碎片。 */
  46162(s, r) { const code = Marks.forge(s.player, r.u32()); if (code || s.battle) return s.done(46162, code || Marks.CANNOT); s.changed(); s.reply(46162, zero(4)); s.reply(CHANGE_COINS, u32(s.player.coins)); },
  46164(s) { Marks.pick(s.player); return s.done(46164, 0); },
  46163(s) { Marks.sell(s.player); s.changed(); s.reply(46163, zero(4)); s.reply(CHANGE_COINS, u32(s.player.coins)); },
  /* —— 精元孵化仓，四个位置，规则见 hatch.cjs —— */
  42400: s => L.hatchery(Hatch.view(s.player)),
  2315(s, r) { const item = r.u32(), code = Hatch.put(s.player, item, r.u32()); if (code) return s.error(2315, code); s.changed(); return zero(4); },
  2316(s, r) { r.u32(); const { code, pet } = Hatch.take(s.player, r.u32(), () => s.store.nextCatchTime(s.player)); if (code) return s.error(2316, code); Daily.record(s.player, KIND.PET); s.changed(); s.reply(2316, zero(4)); s.reply(8004, L.award([], pet)); },
  /** 取出还没孵好的：种类（1 精元，2 元神珠，晶核没做），道具，位置。 */
  42403(s, r) { const kind = r.u32(); r.u32(); if (kind > 2) return s.unknown(42403, kind); const code = (kind === 2 ? Fusion : Hatch).cancel(s.player, r.u32()); if (code) return s.error(42403, code); s.changed(); return zero(4); },
  2344: s => s.error(2344, Hatch.NO_BOOST),
  /* —— 经典任务，规则见 tasks.cjs；后一组编号是每日任务，用法相同 —— */
  2201: (s, r) => s.task(2201, Tasks.accept, r.u32()), 2231: (s, r) => s.task(2231, Tasks.accept, r.u32()),
  2204: (s, r) => s.task(2204, Tasks.progress, r.u32(), r.bytes()), 2235: (s, r) => s.task(2235, Tasks.progress, r.u32(), r.bytes()),
  2205: (s, r) => s.task(2205, Tasks.quit, r.u32()), 2232: (s, r) => s.task(2232, Tasks.quit, r.u32()),
  2203: (s, r) => s.taskSteps(r.u32()), 2234: (s, r) => s.taskSteps(r.u32()),
  2202: (s, r) => s.finishTask(2202, r.u32()), 2233: (s, r) => s.finishTask(2233, r.u32()),
  /* —— 主线剧情，规则见 story.cjs —— */
  /** 旧式章节：领集数奖励 / 看完一集，都是章节、第几个。 */
  41430: (s, r) => s.prize(41430, Story.gift(s.player, r.u32(), r.u32())), 41431: (s, r) => s.prize(41431, Story.watch(s.player, r.u32(), r.u32())),
  /** 新式章节：全部进度 / 看完一集 / 领集数奖励。 */
  45844: s => new Writer().list(Story.progress(s.player), (w, v) => w.u32(...v)).done(),
  45845: (s, r) => s.prize(45845, Story.advance(s.player, r.u32(), r.u32())), 45846: (s, r) => s.prize(45846, Story.lineGift(s.player, r.u32(), r.u32())),
  /* —— 钻石任务，规则见 daily.cjs。种类 1 每日，2 每周，3 找回昨天的奖励（没做，回“都已领取”） —— */
  41410(s, r) { const kind = r.u32(); Daily.record(s.player, KIND.LOGIN); return kind === 3 ? u32(0, 63, 0, 0) : L.goals(Daily.view(s.player, kind)); },
  41411(s, r) { const kind = r.u32(), code = Daily.finish(s.player, kind, r.u32()); if (code) return s.error(41411, code); s.changed(); return zero(4); },
  /** 每周奖励的编号从 101 起。 */
  41412(s, r) { const kind = r.u32(), i = r.u32(); return s.prize(41412, Daily.gift(s.player, kind, i > 100 ? i - 100 : i)); },
  /* —— 经验分配器 —— */
  2319: s => u32(s.player.expPool),
  9274(s, r) { const p = s.ownPet(r.u32()); return p ? u32(...Rewards.steps(p)) : zero(16); },
  /** 兑换经验券：券，张数。客户端提示“X 点积累经验已存入” */
  2338(s, r) { const id = r.u32(), n = r.u32(), exp = Rewards.exchange(s.player, id, n); if (!exp) return s.error(2338, Story.LOCKED); s.changed(); return u32(exp); },
  /** 分配：捕捉时间，经验。回剩余的积累经验。 */
  2318(s, r) { const p = s.ownPet(r.u32()), n = r.u32(); if (!p || s.battle) return s.error(2318, 11004); const got = Rewards.feed(s.player, p, n); s.changed(); s.grown([[p, got]]); return u32(s.player.expPool); },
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
    const p = b.foe.pet; p.catchTime = s.store.nextCatchTime(s.player); p.map = s.player.map; (s.player.bag.length < 6 ? s.player.bag : s.player.storage).push(p); Daily.record(s.player, KIND.PET);
    s.reply(2409, u32(p.catchTime, p.id)); s.endBattle(s.player.id, 0, false);
  },
  2410(s) { if (!s.battle) return null; s.reply(2410, zero(0)); s.endBattle(0, 1, false); },
  /** 温室与基地商店共用的命令，第一个数是操作。温室的种子表在客户端里已经清空，只做 2：购买（2，2，物品，数量）。 */
  43324(s, r) {
    const [op, , id, n] = r.rest(); if (op !== 2) return s.unknown(43324, op); const code = Shop.buyRoom(s.player, id, n); if (code) return s.error(43324, code);
    s.changed(); s.reply(43324, zero(4)); s.reply(CHANGE_COINS, u32(s.player.coins));
  },
  /* —— 图鉴，规则见 dex.cjs —— */
  /** 拥有的精灵，客户端分 3 页取，全放第一页。 */
  41292: (s, r) => new Writer().list(r.u32() === 1 ? Dex.owned(s.player) : [], (w, id) => w.u32(id)).done(),
  /** 逐个询问：编号，是否遇到过，是否拥有，0 */
  43321(s, r) { const n = Math.min(r.u32(), 5000), w = new Writer().u32(n), dex = s.player.dex || {}; for (let i = 0; i < n; i++) { const id = r.u32(), v = dex[id] ? 1 : 0; w.u32(id, v, v, 0); } return w.done(); },
  /** 收集进度超过了百分之几的玩家（单位 0.01%）。单人服没有别人，恒为 100%。 */
  41279: () => u32(10000),
  /** 拥有的刻印 */
  41280: (s, r, from = r.u32(), to = r.u32()) => new Writer().list([...new Set(Marks.list(s.player).map(m => m.id))].filter(id => id >= from && id <= to), (w, id) => w.u32(id)).done(),
  /** 领等级奖励：等级，三选一的第几个；都是 0 为一键领取。 */
  41278(s, r) {
    const level = r.u32(), pick = r.u32(), next = () => s.store.nextCatchTime(s.player), got = level ? Dex.claim(s.player, level, pick, next) : Dex.claimAll(s.player, next); if (got.code) return s.error(41278, got.code);
    if (got.pets.length) Daily.record(s.player, KIND.PET); s.changed(); s.reply(41278, zero(4)); if (got.items.length) s.reply(8004, L.award(got.items)); for (const pet of got.pets) s.reply(8004, L.award([], pet));
  },
  /* —— 成就与称号，规则见 achieve.cjs —— */
  3401: () => new Writer().list(Object.keys(Achieve.branches), (w, id) => w.u32(+id)).done(),
  3402(s, r) { const a = Achieve.info(s.player, r.u32()); return new Writer().u32(a.id, a.points, a.value, a.mask).list(a.titles, (w, t) => w.u32(t)).u32(a.state).done(); },
  3403: s => new Writer().list(Achieve.titles(s.player), (w, t) => w.u32(t)).done(),
  3404(s, r) { const id = r.u32(); if (!Achieve.setTitle(s.player, id)) return s.error(3404, Dex.LOCKED); s.changed(); return u32(id); },
  /** 激活成就：不用激活，条件达到自动登记。 */
  3405: () => zero(4),
  /** 推荐成就的分组进度；领整组奖励（提示由客户端弹）。 */
  9528: s => new Writer().list(Achieve.groupStates(s.player), (w, v) => w.u32(...v)).done(),
  9529(s, r) { if (!Achieve.groupGift(s.player, r.u32())) return s.error(9529, Dex.LOCKED); s.changed(); s.reply(9529, zero(4)); s.reply(CHANGE_COINS, u32(s.player.coins)); },
  /** 个人信息：获得过的精灵种类数。 */
  41040: s => u32(Dex.kinds(s.player).size),
  /** 授勋，回新的军衔（按位）。 */
  3406(s) { if (!Achieve.promote(s.player)) return s.error(3406, Dex.LOCKED); s.changed(); return u32(Achieve.rankMask(s.player)); },
  /** 总览：最近达成的两条，各大类和合计的完成数。 */
  3454(s) { const [a = [0, 0], b = [0, 0]] = s.player.recent || []; return u32(...a, ...b, ...Achieve.summary(s.player).flat()); },
  /* —— 批量开关、计数：没有记录的都是 0 —— */
  42023: (s, r) => { const n = Math.min(r.u32(), 20000), w = new Writer().u32(n); for (let i = 0; i < n; i++) { const id = r.u32(); w.u8(MainPets.flag(s.player, id) ?? Trial.flag(s.player, id) ?? Towers.flag(s.player, id) ?? Titan.flag(s.player, id) ?? HolyPuni.flag(s.player, id) ?? s.player.bits[id] ? 1 : 0); } return w.done(); },
  /** 这几种精灵有没有：几个，每个的种类；背包、仓库都算。 */
  42033(s, r) { const n = Math.min(r.u32(), 5000), own = new Set(s.allPets().map(p => p.id)), w = new Writer().u32(n); for (let i = 0; i < n; i++) w.u8(own.has(r.u32()) ? 1 : 0); return w.done(); },
  /** 客户端记“看过这段引导了”，登录时带回去，不然每次登录都重播：几条，每条编号、是否。 */
  1013(s, r) { const on = new Set(s.player.seen); for (let n = r.u32(); n-- && r.left >= 8;) { const i = r.u32(); if (r.u32() && i < 1600) on.add(i); else on.delete(i); } s.player.seen = [...on]; s.changed(); return zero(0); },
  42019: (s, r) => { s.setBit(r.u32(), r.u32()); return zero(0); },
  42036: (s, r) => { for (let n = r.u32(); n-- && r.left >= 3;) s.setBit(r.u16(), r.u8()); return zero(0); },
  46046: (s, r) => { const n = Math.min(r.u32(), 5000), w = new Writer().u32(n); for (let i = 0; i < n; i++) { const id = r.u32(); if (id === Newcomer.FLAG) s.lastLesson = Newcomer.lastLesson(s.player); w.u32(Anniversary.value(s.player, id) ?? MainPets.value(s.player, id) ?? Shengting.value(s.player, id) ?? Spet.value(s.player, id) ?? Trial.value(s.player, id) ?? Akexiya.value(s.player, id) ?? NewYear.value(s.player, id) ?? Towers.value(s.player, id) ?? Wish.value(s.player, id) ?? Titan.value(s.player, id) ?? Kings.value(s.player, id) ?? HolyPuni.value(s.player, id) ?? SActivity.value(s.player, id) ?? Career.value(s.player, id) ?? s.player.forever[id] ?? (NO_DRAWS.has(id) ? DRAWS : 0)); } return w.done(); },
  /** 与上一条相同，另一个入口。 */
  46057: (s, r) => H[46046](s, r),
  9003: s => u32(s.player.id, 0),
  /** 未读邮件数；第二个数不是 1 时客户端会立刻重新询问，形成死循环。 */
  41253: () => u32(0, 1),
  /** 是否已实名：本地单人服没有实名系统，也不收集身份信息，直接回“是”，否则客户端会挡住整个画面。 */
  45773: () => u32(1, 0),
  /** 登记年龄，同上：回成年，避免客户端按 0 岁限制在线时间。 */
  45777: () => u32(18),
  /** 精灵收集计划：第几组领过没有；领奖（第几组，要哪只）。 */
  2313(s, r) { const g = r.u32(); return u32(g, +Collect.taken(s.player, g)); },
  2311(s, r) { const { code, pet } = Collect.claim(s.player, r.u32(), r.u32(), () => s.store.nextCatchTime(s.player)); if (code) return s.error(2311, code); Daily.record(s.player, KIND.PET); s.changed(); return u32(pet.id, pet.catchTime); },
  /* —— 新手剧情，规则见 newcomer.cjs —— */
  /** 领这一步的奖励：1，第几步。回：弹哪个面板，道具。 */
  41392(s, r) {
    r.u32(); const g = s.battle ? { code: 11001 } : Newcomer.gift(s.player, r.u32(), () => s.store.nextCatchTime(s.player)); if (g.code) return s.error(41392, g.code);
    s.changed(); return new Writer().u32(g.panel).list(g.items, (w, [id, n]) => w.u32(id, n)).done();
  },
  /** 借用精灵的对战：编号，后面几个数是指定用哪几只，剧情里都是 0。 */
  4517(s, r) { const id = r.u32(); if (Shengting.lend(s, id) || HolyPuni.lend(s, id)) return null; const t = !s.battle && (Akexiya.lent(s.player, id) || Newcomer.trial(s.player, id)); if (!t) return s.unknown(4517, id); if (t.code) return s.error(4517, t.code); s.changed(); s.reply(4517, zero(4)); s.beginBattle(t.pet || require('./bosses.cjs').create(t.boss), L.LENT, t.boss, t.bag); },
  /** 分配学习力点数：捕捉时间，体、攻、防、特攻、特防、速各加多少。 */
  45720(s, r) { const pet = s.ownPet(r.u32()), code = s.battle ? Newcomer.LOCKED : Newcomer.train(s.player, pet, r.rest()); if (code) return s.error(45720, code); s.changed(); return zero(4); },
  /* —— 三主宠与融合，规则见 main-pets.cjs、fusion.cjs —— */
  ...MainPets.commands, ...Fusion.commands, ...Spet.commands, ...Trial.commands, ...NewYear.commands, ...Muse.commands, ...Akexiya.commands, ...Shengting.commands, ...Dark.commands, ...Towers.commands, ...Wish.commands, ...Kings.commands, ...HolyPuni.commands, ...SActivity.commands, ...Career.commands, ...Anniversary.commands, ...TrainDoor.commands,
  /** 好几个玩法共用的两个命令，第一个数是哪个玩法；没列出的归精灵王的试炼。 */
  42395(s, r) { const [kind, a, b] = new Reader(r.b).rest(); if (Towers.has(kind)) return Towers.act(s, kind, a, b); if (kind === Titan.KIND) return Titan.act(s, kind, a, b); if (kind === 109 && Wish.goods[a]) return Wish.buy(s, a); return Trial.commands[42395](s, r); },
  42396(s, r) { const [kind, floor, step] = new Reader(r.b).rest(); return kind === Titan.KIND ? Titan.start(s, floor, step) : Towers.has(kind) ? Towers.start(s, kind, floor) : Trial.commands[42396](s, r); },
  /** 玩家资料里的几个数，按编号问。没人管的是 0。 */
  41206(s, r) { const n = Math.min(r.u32(), 500); return new Writer().list(r.rest().slice(0, n), (w, id) => w.u32(Anniversary.value(s.player, id) ?? SActivity.info(s.player, id) ?? Spet.info(s.player, id) ?? 0)).done(); },
};
class Session {
  constructor({ store, uid, entered, send, log }) { Object.assign(this, { store, entered, sendRaw: send, log, key: null, player: store.get(uid), wild: [], battle: null, wildIndex: -1, counts: new Map(), news: [], recruit: Newcomer.active(store.get(uid)) }); Achieve.migrate(this.player); Marks.settle(this.player); Super.catchUp(this.player); Super.gift(this.player); Gear.refresh(this.player); this.record(); this.news = []; }
  handle({ cmd, body }) {
    const fn = H[cmd], known = !!fn; this.log(known ? '收' : '未实现', cmd, body.length <= 40 ? new Reader(body).rest().join(',') : `${body.length} 字节`);
    if (!fn) { this.counts.set(cmd, (this.counts.get(cmd) || 0) + 1); return this.reply(cmd, EMPTY); }
    const out = fn(this, new Reader(body)); if (out === null) this.reply(cmd, zero(0)); else if (out) this.reply(cmd, out);
    for (const [c, b] of this.news.splice(0)) this.reply(c, b);
  }
  reply(cmd, body, result = 0) { this.sendRaw(cmd, this.player.id, result, body); }
  /** 大于 1000 的结果码会让客户端弹出对应的官方提示。 */
  error(cmd, code) { this.reply(cmd, zero(0), code); }
  /** 登记新的图鉴和成就；提示等当前命令处理完再发。 */
  record() {
    for (const id of Dex.sync(this.player)) this.news.push([2394, u32(id)]);
    for (const a of Achieve.sync(this.player)) this.news.push([3451, u32(...Achieve.notice(this.player, a))]);
    const gear = GearSources.achieved(this.player); if (gear.length) this.news.push([8004, L.award(gear)]);
  }
  /** 改动一枚刻印或一只精灵的命令：结果码不为 0 就报错，否则存档。 */
  done(cmd, code, body = zero(4)) { if (this.battle) code ||= Marks.CANNOT; if (code) return this.error(cmd, code); this.changed(); return body; }
  changed() { for (const pet of [...this.player.bag, ...this.player.reserve, ...this.player.storage]) P.learnFifth(pet); Marks.settle(this.player); const marks = Super.gift(this.player); if (marks.length) this.news.push([8004, L.award(marks)]); if (!this.battle) Gear.refresh(this.player); Newcomer.check(this.player); this.record(); this.store.save(this.player); }
  allPets() { return [...this.player.bag, ...this.player.reserve, ...this.player.storage]; }
  ownPet(t) { return this.allPets().find(p => p.catchTime === t); }
  /** 命令实现了，但这个编号没有：记日志，回空包。 */
  unknown(cmd, id) { this.log('未实现', cmd, `编号 ${id}`); return EMPTY; }
  healAll() { [...this.player.bag, ...this.player.reserve].forEach(P.heal); this.changed(); return zero(0); }
  /** 对一只精灵使用道具，成功才扣；返回 0 或结果码。 */
  useTonic(item, catchTime, effect) {
    const pet = this.ownPet(catchTime); if (this.battle || !pet || !this.player.items[item]) return Tonics.CANNOT;
    const code = effect(pet, item); if (code) return code; this.player.items[item]--; Daily.record(this.player, KIND.CARE); this.changed(); return 0;
  }
  care(cmd, catchTime, item) { const code = this.useTonic(item, catchTime, (p, i) => Care.use(p, i)); return code ? this.error(cmd, code) : zero(4); }
  task(cmd, act, id, ...more) { const code = act(this.player, id, ...more); if (code) return this.error(cmd, code); this.changed(); return u32(id); }
  taskSteps(id) { return Buffer.concat([u32(id, 0), Tasks.steps(this.player, id)]); }
  /** 客户端按回包逐个弹出奖励；精灵先进仓库，客户端会自己移进背包。 */
  finishTask(cmd, id) {
    const t = Tasks.complete(this.player, id); if (t.code) return this.error(cmd, t.code); const list = Rewards.give(this.player, [...t.rewards, ...Super.story(this.player, id)]); let pet;
    if (t.pet) { pet = P.create(t.pet, t.petLevel, this.store.nextCatchTime(this.player)); this.player.storage.push(pet); Daily.record(this.player, KIND.PET); }
    const up = t.level ? this.player.bag.filter(p => p.level < P.MAX_LEVEL).map(p => [p, P.gainExp(p, P.expOf(p, p.level + 1) - p.exp)]) : [];
    this.changed(); if (up.length) this.grown(up); return L.taskDone(id, list, pet);
  }
  /** 发配置表里的奖励并弹提示。 */
  prize(cmd, { code, prizes }) { if (code) return this.error(cmd, code); const list = Rewards.givePrizes(this.player, prizes); this.changed(); this.reply(cmd, zero(4)); if (list.length) this.reply(8004, L.award(list)); }
  /** 通知客户端精灵升级了、学会了什么。 */
  grown(list) { this.reply(2508, L.updateProp(list.map(v => v[0]))); const learned = list.filter(v => v[1].learned.length).map(([pet, r]) => ({ pet, learned: r.learned })); if (learned.length) this.reply(2507, L.updateSkill(learned)); }
  exchange(cmd, id, n) {
    const career = this.battle ? null : Career.swap(this.player, id, n); if (career) { if (career.code) return this.error(cmd, career.code); this.changed(); if (career.items.some(([i]) => i === 1)) this.coins(); return u32(0, 0, 0, 0, 0, career.items.length, ...career.items.flat(), 0); }
    const own = this.battle ? null : Kings.exchange(this.player, id) ?? HolyPuni.exchange(this.player, id) ?? NewYear.redeem(this.player, id) ?? Spet.exchange(this.player, id, () => this.store.nextCatchTime(this.player)) ?? Shengting.exchange(this.player, id) ?? MainPets.exchange(this.player, id) ?? Akexiya.exchange(this.player, id, () => this.store.nextCatchTime(this.player)); if (own?.code) return this.error(cmd, own.code);
    // 带上精灵，客户端会重取它的资料；背包满时它会改放进待命背包，所以不带，等玩家打开背包再刷新
    if (own) { this.changed(); const pet = this.player.bag.length < 6 && own.pet; return u32(0, 0, 0, pet ? pet.id : 0, pet ? pet.catchTime : 0, own.items?.length || 0, ...(own.items || []).flat(), 0); }
    const mid = Shop.EXCHANGES[id]; if (!mid) return this.unknown(cmd, id);
    const item = Shop.exchange(this.player, mid, n); if (!item) return this.error(cmd, Shop.GONE); this.changed(); return u32(0, 0, 0, 0, 0, 1, item, n * (Shop.PACKS[mid] || 1), 0);
  }
  /** 告知最新赛尔豆数。钻石不用：客户端每次开背包、点购买都会重新问。 */
  coins() { this.reply(CHANGE_COINS, u32(this.player.coins)); }
  itemList() { return Object.entries(this.player.items).filter(([, n]) => n > 0).map(([id, n]) => [+id, n]); }
  /** 客户端自己管理的开关（看过引导等），只存 1。 */
  setBit(id, v) { if (v) this.player.bits[id] = 1; else delete this.player.bits[id]; this.changed(); }
  newWild() {
    const table = [...wild[this.player.map] || [], ...Career.rare(this.player, this.player.map)], spots = P.maps[this.player.map]?.spots || 0; this.wild = Array(SPOTS).fill(null); const total = table.reduce((n, e) => n + e[3], 0); if (!total || !spots) return;
    const free = [...Array(Math.min(SPOTS, spots)).keys()];
    for (let n = 0; n < 4 && free.length; n++) { let v = Math.random() * total; const e = table.find(x => (v -= x[3]) < 0) || table[0]; this.wild[free.splice(randomInt(free.length), 1)[0]] = { id: e[0], level: randomInt(e[1], e[2] + 1) }; }
  }
  /** 小屋里也要发一份全空的，否则客户端会把上一张地图的野生精灵留在屋里。 */
  showWild() { this.reply(2004, u32(...Array.from({ length: SPOTS }, (_, i) => !this.home && this.wild[i]?.id || 0))); }
  challenge(cmd, region) {
    const boss = Bosses.find(this.player.map, region) || Dark.plaza(this.player.map, region) || this.taskBoss(region), timed = !boss && region === 0 && wild[this.player.map]?.find(e => e[3] === 0);
    if (timed && !this.battle && this.player.bag.some(p => p.hp > 0)) { this.beginBattle(P.create(timed[0], randomInt(timed[1], timed[2] + 1), 0), 3); return null; }
    if (!boss) this.log('未实现', cmd, `地图 ${this.player.map} 的 BOSS 编号 ${region}`); if (!boss) return this.error(cmd, Bosses.NONE);
    if (this.battle || !this.player.bag.some(p => p.hp > 0)) return this.error(cmd, 11001); this.beginBattle(Bosses.create(boss), 3, boss.recruit ? { ...boss, hero: this.hero } : boss); this.hero = null; return null;
  }
  /** 任务里的剧情战斗。官方等级只在服务端，这里与首发精灵同级（最低 10）；捉不到，没有额外奖励。 */
  taskBoss(region) {
    const pet = Tasks.battle(this.player, this.player.map, region); if (!pet) return null; const level = Math.max(10, this.player.bag[0].level), p = P.create(pet, level, 0, { dv: 15, nature: 0 });
    return { pet, level, hp: P.statsOf(p)[0], moves: p.moves.map(m => m.id), rules: {}, coins: 0, exp: Math.floor((P.pets[pet].exp || 50) * level / 7) };
  }
  /** 新手剧情的教学战：能打就开打并返回 true。 */
  lesson(id) { const t = !this.battle && this.player.bag.some(p => p.hp > 0) && Newcomer.lesson(this.player, id); if (!t) return false; this.beginBattle(t.pet, 3, t.boss); return true; }
  beginBattle(enemy, mode, boss, bag = this.player.bag, mine = bag === this.player.bag) { this.battle = new Battle({ userId: this.player.id, bag, enemy, boss, gear: mine ? Gear.effects(this.player) : null }); this.reply(2503, L.ready(this.battle, this.player, mode)); }
  settle(acts) {
    const b = this.battle; if (!acts) return; this.reply(2505, L.useSkill(acts)); if (b.changedFoe) this.reply(2407, L.change(b.foe));
    if (b.over) this.endBattle(b.over === 'win' ? this.player.id : 0, 0, b.over === 'win' && !b.held); else this.changed();
  }
  /** 断开连接时把在线时间记下来。 */
  leave() { if (Wish.leave(this.player, this)) this.store.save(this.player); }
  /** 先发经验和升级，再发结束包；客户端结算界面依赖这个顺序。 */
  endBattle(winner, reason, reward) {
    const b = this.battle, p = this.player; this.battle = null; b.me.used.forEach(Tonics.spend); if (b.missing.size) this.log('未生效的技能效果', [...b.missing].join(','), '');
    if (b.boss?.shengting?.breakthrough) { Shengting.ended(p, b.boss, reward, b); this.changed(); this.reply(2506, L.fightOver(b, winner, reason)); return; } // 借来的精灵：没有经验和掉落
    if (b.boss?.lesson) { if (reward) Newcomer.won(p, b.boss.lesson); [...p.bag, ...p.reserve].forEach(P.heal); this.changed(); this.reply(2506, L.fightOver(b, winner, reason)); return; } // 教学战没有经验和掉落，打完恢复
    if (b.boss?.holy?.lent) { HolyPuni.ended(p, b.boss, reward, b); this.changed(); this.reply(2506, L.fightOver(b, winner, reason)); return; } // 借来的精灵没有经验和掉落
    if (b.boss?.sact?.lent) { const loot = SActivity.ended(p, b.boss, reward, b); this.changed(); this.reply(2506, L.fightOver(b, winner, reason)); if (loot.length) this.reply(8004, L.award(loot)); return; } // 借来的精灵打的，没有经验和掉落
    if (reward && !b.boss?.akexiya?.lent) { const p = b.me.pet; P.gainEv(p, b.foe.pet.id); const r = P.gainExp(p, b.reward()); this.reply(2508, L.updateProp([p])); if (r.learned.length) this.reply(2507, L.updateSkill([{ pet: p, learned: r.learned }])); }
    if (reward) Daily.record(this.player, KIND.WIN, b.foe.pets.length); if (reward && b.boss?.map) Achieve.won(this.player, b.foe.pet.id, b.round);
    if (winner && this.wildIndex >= 0) this.wild[this.wildIndex] = null; this.wildIndex = -1; const loot = Materials.prize(p, b.prize);
    if (reward) { const got = Marks.spoils(p, b.foe.pet.level, !!b.boss?.map); if (b.boss?.map) loot.push(...got); } // 野生精灵给的泰坦之灵不弹提示，免得每场都要点
    if (reward && b.boss) { p.coins += b.boss.coins; const first = Bosses.beaten(p, b.boss); if (first) this.reply(41048, u32(b.boss.task, Bosses.COMPLETE)); if (b.boss.recruit) Muse.won(p, b.boss.hero); if (first && b.boss.essence && !b.boss.recruit) loot.push([b.boss.essence, 1]); }
    else if (reward) { const item = MainPets.stone(p, b.foe.pet.id) || Materials.drop(p, b.foe.pet.id); if (item) loot.push([item, 1]); Shop.reward(p, b.foe.pet.level); }
    if (reward && b.boss) loot.push(...GearSources.drop(p, b.boss));
    if (b.boss?.dark || b.boss?.maze) loot.push(...Dark.ended(this, b.boss, reward));
    if (b.boss?.shengting) loot.push(...Shengting.ended(p, b.boss, reward, b)); if (b.boss?.akexiya) loot.push(...Akexiya.ended(p, b.boss, reward)); if (b.boss?.gate) loot.push(...MainPets.ended(p, b.boss, reward)); if (b.boss?.spet) loot.push(...Spet.ended(p, b.boss, reward, b)); if (b.boss?.sact) loot.push(...SActivity.ended(p, b.boss, reward, b)); if (reward && b.boss?.trial) Daily.record(p, KIND.TRIAL); if (b.boss?.trial) loot.push(...Trial.ended(p, b.boss, reward, this.allPets().some(x => x.id === b.boss.pet))); if (b.boss?.newYear) loot.push(...NewYear.ended(p, b.boss, reward)); if (b.boss?.career) loot.push(...Career.ended(p, b.boss, reward));
    if (b.boss?.puni) loot.push(...Puni.ended(p, b.boss, reward));
    const holy = b.boss?.holy && HolyPuni.ended(p, b.boss, reward, b); if (holy) loot.push(...holy.items);
    if (b.boss?.titan) loot.push(...Titan.ended(p, b.boss, !!winner, b)); if (b.boss?.king) loot.push(...Kings.ended(p, b.boss, reward, b)); if (b.boss?.trainDoor) loot.push(...TrainDoor.ended(this, b.boss, reward));
    const tower = b.boss?.tower && Towers.ended(p, b.boss, reward, b.round, () => this.store.nextCatchTime(p)); if (tower) loot.push(...tower.list.filter(([id]) => id !== 1)); /* 赛尔豆由下面的余额通知来弹 */
    if (reward && !b.boss) loot.push(...Career.spoils(p, b.foe.pet.id));
    if (reward && (!b.boss || b.boss.map)) loot.push(...Super.spoils(p, !!b.boss));
    if (reward) Anniversary.spoils(p);
    this.changed(); this.reply(2506, L.fightOver(b, winner, reason)); if (reward || b.prize.coins) this.reply(CHANGE_COINS, u32(p.coins)); if (loot.length) this.reply(8004, L.award(loot)); if (tower?.pet) this.reply(8004, L.award([], tower.pet));
  }
}
module.exports = { Session, handlers: H };
