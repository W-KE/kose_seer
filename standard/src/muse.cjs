'use strict';
/**
 * 试炼之域的“战神联盟的邀请”：雷伊、盖亚、卡修斯、布莱克各带着赢缪斯一次，才能招募缪斯。
 * 面板自己查四位的任务完成没有、精灵在不在背包里；这里只管它发来的三条命令。
 */
const L = require('./layouts.cjs'), { Writer } = require('./bytes.cjs'), { bosses, COMPLETE } = require('./bosses.cjs');
/** 面板里四位的顺序：雷伊、盖亚、卡修斯、布莱克，后四个是超进化后的编号。 */
const HEROES = [70, 261, 798, 875, 2394, 1845, 2323, 2341];
/** 招募完成记在任务 356 上。面板按任务 99 判断有没有打过盖亚，而盖亚 BOSS 记的是任务 997。 */
const RECRUIT = 356, GAIA = [997, 99], ALL = 15;
const muse = bosses.find(b => b.recruit);
const u32 = v => new Writer().u32(v).done();
const commands = {
  /** 谁已经带着赢过缪斯：按位。 */
  11113(s) {
    const p = s.player;
    if (p.tasks[GAIA[0]] === COMPLETE && p.tasks[GAIA[1]] !== COMPLETE) { p.tasks[GAIA[1]] = COMPLETE; s.changed(); s.reply(41048, new Writer().u32(GAIA[1], COMPLETE).done()); }
    return u32(p.museBeat || 0);
  },
  /** 招募：发缪斯精元，只有一次。 */
  11114(s) {
    const p = s.player; if ((p.museBeat || 0) !== ALL || p.tasks[RECRUIT] === COMPLETE) return s.error(11114, 11001);
    p.tasks[RECRUIT] = COMPLETE; p.items[muse.essence] = (p.items[muse.essence] || 0) + 1; s.changed(); s.reply(11114, u32(0)); s.reply(8004, L.award([[muse.essence, 1]]));
  },
  /** 这一场带谁去。收到回应后面板才发起 BOSS 战。 */
  11115(s, r) { const id = r.u32(), i = HEROES.indexOf(id); s.hero = i >= 0 && s.player.bag.some(x => x.id === id) ? i % 4 : null; return null; },
};
/** 赢了缪斯：记下这一场带的是谁。 */
function won(player, hero) { if (hero != null) player.museBeat = (player.museBeat || 0) | (1 << hero); }
module.exports = { HEROES, commands, won };
