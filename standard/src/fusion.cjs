'use strict';
/**
 * 精灵融合与元神赋形。官方配方有几百种，这里只做三主宠的三种：客户端融合面板把它们写死成“成功率 100%、副宠不消失”。主宠会变成元神珠，这也照官方。
 * 元神珠用获得时间作唯一编号，存在 player.beads；在精灵中心孵化器的元神珠那一页赋形，四个位置，规则与精元相同。
 */
const { Writer } = require('./bytes.cjs'), L = require('./layouts.cjs'), P = require('./pets.cjs'), Marks = require('./marks.cjs'), Hatch = require('./hatch.cjs'), Daily = require('./daily.cjs'), { POOL } = require('./traits.cjs'), { fusion: Rule } = require('../data/main-pets.json');
/** 客户端现成提示：“你的精灵还未达到参与融合的要求”“有刻印加持的精灵是不能融合的”“你已经拥有足够多的元神珠啦”“你的元神珠不存在”；材料和赛尔豆不够。 */
const UNFIT = 13029, MARKED = 13055, FULL = 13031, MISSING = 103547, NO_ITEM = 14284, NO_COINS = 10016;
const now = () => Math.floor(Date.now() / 1000), u32 = (...v) => new Writer().u32(...v).done(), list = p => p.beads ??= [];
/** 融合。items 是四格材料，哪四种都行，可以重复。成功返回 { bead }，主宠和材料消耗掉。 */
function fuse(p, mainTime, subTime, items, stamp) {
  const find = t => p.bag.find(x => x.catchTime === t), main = find(mainTime), sub = find(subTime), r = main && sub && main !== sub && Rule.recipes.find(v => v.main === main.id && v.sub.includes(sub.id)); if (!r) return { code: UNFIT };
  if (Marks.list(p).some(m => m.pet === mainTime || m.pet === subTime)) return { code: MARKED }; if (list(p).length >= Rule.limit) return { code: FULL };
  const [min, max] = Rule.materials, need = {}; for (const id of items) need[id] = (need[id] || 0) + 1;
  if (items.length !== 4 || Object.entries(need).some(([id, n]) => !(id >= min && id <= max) || !(p.items[id] >= n))) return { code: NO_ITEM }; if (p.coins < Rule.coins) return { code: NO_COINS };
  p.coins -= Rule.coins; for (const [id, n] of Object.entries(need)) p.items[id] -= n; p.bag.splice(p.bag.indexOf(main), 1);
  const bead = { t: stamp(), id: r.bead, pet: r.pet }; list(p).push(bead); return { code: 0, bead };
}
const placed = (p, pos) => list(p).find(b => b.pos === pos);
function put(p, t, pos) { const b = list(p).find(x => x.t === t); if (!b) return MISSING; if (b.pos) return Hatch.STARTED; if (!(pos >= 1 && pos <= 4) || placed(p, pos)) return Hatch.FULL; b.pos = pos; b.end = now() + Rule.time; return 0; }
function cancel(p, pos) { const b = placed(p, pos); if (!b) return Hatch.IDLE; delete b.pos; delete b.end; return 0; }
/** 领取：精灵先进仓库，客户端会自己移进背包。融合出来的精灵天生带一个普通特性（官方的特性道具对它们无效）。 */
function take(p, pos, catchTime, random = Math.random) {
  const b = placed(p, pos); if (!b) return { code: Hatch.IDLE }; if (b.end > now()) return { code: Hatch.UNDONE };
  list(p).splice(list(p).indexOf(b), 1); const pet = P.create(b.pet, 1, catchTime(), { trait: POOL[Math.floor(random() * POOL.length)] }); p.storage.push(pet); return { code: 0, pet };
}
const commands = {
  /** 主宠，副宠，四格材料，两种辅助药剂（这三种配方用不到）。回：元神珠获得时间，元神珠编号，新的首发，有没有消耗药剂。 */
  2351(s, r) {
    const stamp = () => s.store.nextCatchTime(s.player), { code, bead } = s.battle ? { code: UNFIT } : fuse(s.player, r.u32(), r.u32(), [r.u32(), r.u32(), r.u32(), r.u32()], stamp); if (code) return s.error(2351, code);
    s.changed(); s.reply(2351, u32(bead.t, bead.id, s.player.bag[0].catchTime, 0)); s.coins();
  },
  2354: s => new Writer().list(list(s.player), (w, b) => w.u32(b.t, b.id)).done(),
  /** 老式的“元神珠吸收能量”记录：新的孵化面板不再看，一律答已吸收。 */
  2352: (s, r) => Buffer.concat([u32(r.u32()), Buffer.alloc(20, 1)]), 2353: () => Buffer.alloc(4),
  42401(s) { const on = list(s.player).filter(b => b.pos).sort((a, b) => a.pos - b.pos), w = new Writer().u32(on.reduce((m, b) => m | 1 << b.pos - 1, 0), 0); for (const b of on) w.u32(b.t, b.id, Math.max(0, b.end - now())); return w.done(); },
  2357: (s, r) => s.done(2357, put(s.player, r.u32(), r.u32())),
  2358(s, r) { r.u32(); const { code, pet } = take(s.player, r.u32(), () => s.store.nextCatchTime(s.player)); if (code) return s.error(2358, code); Daily.record(s.player, Daily.KIND.PET); s.changed(); s.reply(2358, Buffer.alloc(4)); s.reply(8004, L.award([], pet)); },
  2376: s => s.error(2376, Hatch.NO_BOOST),
};
module.exports = { Rule, UNFIT, MARKED, FULL, NO_ITEM, NO_COINS, fuse, put, cancel, take, commands };
