'use strict';
/**
 * 新手剧情（2021 版新兵训练营），数据在 data/newcomer.json。动画、对话、指引都在客户端；它每做完一大步就来问计数器 FLAG“完成到第几步”，从下一步接着演。
 * 所以服务端只管三件事：发奖励（41392）、打教学战、看培养那几步的结果是否已经做到，做到了就把计数器往前推。
 */
const P = require('./pets.cjs'), Marks = require('./marks.cjs'), Rewards = require('./rewards.cjs'), Rule = require('../data/newcomer.json');
const FLAG = 120200, LAST = 28, CAMP = 11909, EV = 9, LOCKED = 14502, TAKEN = 10061, [BUBU, YIYOU, MONKEY, JIMI, FUTURE] = [2826, 2858, 2845, 3582, 3891];
const at = p => p.forever[FLAG] ?? LAST, active = p => at(p) < LAST, all = p => [...p.bag, ...p.reserve, ...p.storage], own = (p, id) => all(p).find(x => x.id === id);
/** 要玩家自己动手的步骤：做到什么算完成。只看结果，断线重进也接得上。 */
const DONE = {
  5: p => own(p, MONKEY)?.level >= P.MAX_LEVEL,
  8: p => own(p, MONKEY)?.ev.reduce((a, b) => a + b, 0) >= P.MAX_EV_SUM,
  9: p => p.bag[0]?.id === YIYOU,
  10: p => { const m = own(p, YIYOU)?.moves.map(v => v.id); return !!m && m.includes(17835) && !m.includes(17838); },
  15: p => own(p, MONKEY)?.dv >= 31,
  16: p => own(p, MONKEY)?.nature === 18,
  17: p => !!own(p, MONKEY)?.trait,
  18: p => own(p, MONKEY)?.hpUp > 0,
  21: p => Marks.list(p).some(m => m.id === 40916 && Marks.gradeOf(m) >= Marks.info(m.id).grade),
  22: p => { const t = own(p, JIMI)?.catchTime; return !!t && Marks.list(p).some(m => m.id === 40916 && m.pet === t); },
  24: p => Rule.gifts[23].items.some(([id]) => p.clothes.includes(id)),
  27: p => p.bag.some(x => x.id === FUTURE),
};
/**
 * 最后一步是把未来·伊优从第六格拖到首位。可它换进背包时客户端已经顺手把它设成首发，所以客户端来读“已完成 27 步”时，
 * 先和第六格对调（录像里也是这个站位），再设成首发才算结业。返回是不是到了这一步。
 */
function lastLesson(p) { if (at(p) !== LAST - 1) return false; const b = p.bag; if (b.length > 1 && b[0].id === FUTURE) [b[0], b[b.length - 1]] = [b.at(-1), b[0]]; return true; }
function graduate(p) { if (at(p) === LAST - 1 && p.bag[0]?.id === FUTURE) p.forever[FLAG] = LAST; }
/** 做到几步就推进几步。 */
function check(p) { while (active(p) && DONE[at(p) + 1]?.(p)) p.forever[FLAG]++; }
/** 领第 step 步的奖励。返回要弹的面板和道具。送的精灵新学的技能排在前面，指引是按格子圈技能的。 */
function gift(p, step, stamp) {
  const g = Rule.gifts[step]; if (!g || at(p) >= step) return { code: g ? TAKEN : LOCKED }; if (at(p) !== step - 1) return { code: LOCKED };
  for (const where of ['bag', 'reserve', 'storage']) for (const [id, level] of g[where] || []) {
    const pet = P.create(id, level, stamp(), g.dv ? { dv: g.dv, nature: g.nature } : {}); pet.moves.reverse(); P.learnFifth(pet); (where === 'storage' || p[where].length < 6 ? p[where] : p.storage).push(pet);
  }
  for (const id of g.marks || []) Marks.add(p, id); const items = Rewards.give(p, g.items || []); p.forever[FLAG] = step; return { code: 0, panel: g.panel, items: g.panel === 1 ? items : [] };
}
const learn = list => list.map(id => ({ id, pp: P.moves[id].pp }));
const foe = f => { const pet = P.create(f.pet, f.level, 0, { dv: 31, nature: 0, moves: learn(f.moves || []) }); return { pet, boss: { pet: f.pet, level: f.level, hp: f.hp || P.statsOf(pet)[0], rules: {}, coins: 0, exp: 0, lesson: f.step } }; };
/** 背包里的精灵打的教学战；不在剧情这一步就返回 null。 */
const lesson = (p, id) => { const f = Rule.fights[id]; return f && at(p) === f.step - 1 ? foe(f) : null; };
/** 开场那场用的是借来的雷神·雷伊。 */
function trial(p, id) {
  const t = Rule.trial; if (id !== t.id || at(p) !== t.step - 1) return null; const { pet, level, moves, ...more } = t.mine, mine = P.create(pet, level, 1, { dv: 31, nature: 1, ...more, ev: [...more.ev], moves: learn(moves) }); P.learnFifth(mine); P.heal(mine);
  return { ...foe({ ...t.foe, step: t.step }), bag: [mine] };
}
function won(p, step) { if (at(p) === step - 1) p.forever[FLAG] = step; }
/** 用学习力点数（道具 9）给精灵加学习力，六项依次是体、攻、防、特攻、特防、速。 */
function train(p, pet, add) {
  const n = add.reduce((a, b) => a + b, 0), sum = pet?.ev.reduce((a, b) => a + b, 0); if (!pet || add.length !== 6 || !n || n > (p.items[EV] || 0) || sum + n > P.MAX_EV_SUM || add.some((v, i) => pet.ev[i] + v > P.MAX_EV)) return LOCKED;
  p.items[EV] -= n; P.keepHp(pet, () => add.forEach((v, i) => { pet.ev[i] += v; })); return 0;
}
module.exports = { Rule, FLAG, LAST, CAMP, EV, LOCKED, TAKEN, at, active, check, lastLesson, graduate, gift, lesson, trial, won, train };
