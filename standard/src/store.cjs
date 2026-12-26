'use strict';
const fs = require('node:fs'), path = require('node:path'), P = require('./pets.cjs'), Newcomer = require('./newcomer.cjs'), { save, userId } = require('./config.cjs');
const now = () => Math.floor(Date.now() / 1000);
/** 每个存档送一次对战药剂：体力、活力，和各种异常的解除药剂。 */
const POTIONS = { 300011: 20, 300012: 10, 300016: 10, 300017: 5, 300610: 3, 300611: 3, 300612: 3, 300613: 3, 300614: 3, 300615: 3, 300616: 3 };
/** 2016 新手引导的完成标志。服务端没有做这段引导；不设的话客户端认为还在引导中，背包里除指定的一个以外什么道具都不让用。 */
const GUIDE_DONE = [23027, 23046];
/** 单人存档：一个米米号一个 JSON 文件，先写临时文件再替换，避免写到一半损坏。 */
class Store {
  constructor(dir = save) { this.dir = dir; this.players = new Map(); }
  file(id) { return path.join(this.dir, `${id}.json`); }
  get(id = userId) {
    if (this.players.has(id)) return this.players.get(id);
    const f = this.file(id), p = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : this.fresh(id); p.bits ??= {}; for (const b of GUIDE_DONE) p.bits[b] ??= 1; p.forever ??= {}; p.forever[Newcomer.FLAG] ??= Newcomer.LAST; /* 新手剧情上线前的存档算已经做完，不然客户端会从头播 */ p.reserve ??= []; p.diamonds ??= 0; p.cart ??= {}; p.steps ??= {}; p.story ??= {}; p.owed ??= {}; p.expPool ??= 0; if (!p.potions) { p.potions = 1; for (const [i, n] of Object.entries(POTIONS)) p.items[i] = (p.items[i] || 0) + n; }
    this.players.set(id, p); return p;
  }
  /** 新账号的存档：背包是空的，精灵在新手剧情里拿，见 newcomer.cjs。 */
  create(id, { nick }) { this.save({ ...this.fresh(id, nick), map: 1, forever: { [Newcomer.FLAG]: 0 }, bag: [] }); this.players.delete(id); return this.get(id); }
  fresh(id, nick = '赛尔') { const t = now(); return { id, nick, regTime: t, coins: 10000, color: 0x3399ff, map: 1, x: 496, y: 304, clothes: [], items: { 300001: 20 }, forever: {}, bits: {}, tasks: {}, lastCatchTime: t, bag: [P.create(1, 5, t)], reserve: [], storage: [] }; }
  /** 每只精灵用捕捉时间作唯一编号，同一秒内也不能重复。 */
  nextCatchTime(p) { return p.lastCatchTime = Math.max(now(), p.lastCatchTime + 1); }
  save(p) { fs.mkdirSync(this.dir, { recursive: true }); const f = this.file(p.id); fs.writeFileSync(f + '.tmp', JSON.stringify(p, null, 1)); fs.renameSync(f + '.tmp', f); }
}
module.exports = { Store, now };
