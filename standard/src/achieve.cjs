'use strict';
/**
 * 成就与称号。条目、点数、称号照官方成就表（generated/achieve.json）；这里只写每个条目怎样算达成，没写的（活动、对战模式等没有做的玩法）一直是 0。
 * 达成的条目记在存档的 achieved 里，不会因为精灵减少而收回。
 * 客户端按 isShowPro 分两种显示：有进度的看“达成到第几条”，没有进度的看按位的完成情况。
 */
const path = require('node:path'), { generated } = require('./config.cjs'), P = require('./pets.cjs'), Dex = require('./dex.cjs'), Story = require('./story.cjs'), { bosses, COMPLETE } = require('./bosses.cjs'), Rewards = require('./rewards.cjs');
const { branches, medals, groups } = require(path.join(generated, 'achieve.json'));
const SPT = [2, 64, 110], GAIA = 997, RANK = 58, LEVEL = 9, FIRST_MEDAL = 5;
const all = p => [...p.bag, ...p.reserve, ...p.storage], done = (p, task) => p.tasks[task] === COMPLETE, wins = (p, pet) => p.wins?.[pet] || 0;
/** 收集过几种单属性、双属性。 */
const typesOf = (p, n) => new Set([...Dex.kinds(p)].map(id => P.pets[id]?.type).filter(t => P.types.names[t]?.parts.length === n)).size;
/** 有进度的条目：分支 → 当前数值。 */
const VALUES = { 134: p => p.anniversary?.opened || 0, 1: p => Dex.kinds(p).size, 100: p => typesOf(p, 1), 101: p => typesOf(p, 2), 102: p => all(p).filter(x => x.level >= P.MAX_LEVEL).length, [LEVEL]: p => Math.max(0, ...all(p).map(x => x.level)) };
/** 没有进度的条目：分支 → (玩家, 目标, 条目编号) 是否达成。目标的含义各分支不同。 */
const AGAIN = { 319: 538, 328: 855 }, beat = (p, pet) => wins(p, pet) > 0;
const CHECKS = {
  ...Object.fromEntries(SPT.map(b => [b, (p, task) => AGAIN[task] ? wins(p, AGAIN[task]) > 1 : done(p, task)])),
  10: (p, t, rule) => rule === 1 && done(p, GAIA), 14: (p, pet) => !!p.swift?.[pet], 21: (p, t, rule) => rule === 5 ? beat(p, t) : done(p, t),
  124: (p, t, rule) => !!p.career?.titles?.[rule], 31: beat, 39: beat, 50: beat, 52: beat, 57: beat, [RANK]: (p, t, rule) => rule <= (p.rank || 0),
};
const has = (p, branch, rule) => !!p.achieved?.[branch]?.includes(rule);
function* completed(p) { for (const [b, list] of Object.entries(p.achieved ?? {})) for (const r of branches[b]?.rules || []) if (list.includes(r.id)) yield [+b, r]; }
const points = p => { let n = 0; for (const [, r] of completed(p)) n += r.points; return n; };
const titles = p => [...completed(p)].map(([, r]) => r.title).filter(Boolean);
const mask = (p, b) => (p.achieved?.[b] || []).reduce((m, i) => i <= 32 ? (m | 1 << i - 1) >>> 0 : m, 0);
const value = (p, b) => VALUES[b] ? VALUES[b](p) : 0;
/** 登记新达成的条目，返回 [{ branch, rule, before }]，before 是之前的按位完成情况。 */
function sync(p) {
  p.achieved ??= {}; const fresh = [], add = (b, r) => { if (!r || has(p, b, r.id)) return; const before = mask(p, b); (p.achieved[b] ??= []).push(r.id); fresh.push({ branch: +b, rule: r, before }); };
  for (const b in VALUES) { const v = VALUES[b](p); for (const r of branches[b].rules) if (v >= r.need) add(b, r); }
  for (const b in CHECKS) for (const r of branches[b].rules) if (CHECKS[b](p, r.need, r.id)) add(b, r);
  for (const [b, id] of [...Story.titles(p), ...Dex.titles(p)]) add(b, branches[b]?.rules.find(r => r.id === id));
  // 总览页的“近期完成”按分支取信息，两条得是不同分支
  for (const f of fresh) p.recent = [[f.branch, f.rule.id], ...(p.recent || []).filter(r => r[0] !== f.branch)].slice(0, 2); return fresh;
}
/** AchieveInfo：编号，点数，当前值，按位完成情况，称号，状态。状态 0 是没有进度的条目，否则为“达成条数 + 1”。等级训练（9）的面板直接拿状态乘 10 当等级显示。 */
function info(p, b) {
  const c = branches[b], got = (c?.rules || []).filter(r => has(p, b, r.id)); let state = c?.progress ? got.length + 1 : 0; if (+b === LEVEL) state = Math.max(1, got.length);
  return { id: +b, points: got.reduce((n, r) => n + r.points, 0), value: value(p, b), mask: mask(p, b), titles: got.map(r => r.title).filter(Boolean), state };
}
/** 达成提示。没有进度的分支看新增了哪一位；有进度的分支只有数值正好等于目标时才会弹，所以发目标值。 */
const BITS = new Set([...SPT, 14, RANK]);
const notice = (p, { branch, rule, before }) => BITS.has(branch) ? [branch, rule.points, (before | 1 << rule.id - 1) >>> 0, before, mask(p, branch)] : [branch, rule.points, +rule.need || rule.id, Math.max(0, (+rule.need || rule.id) - 1), mask(p, branch)];
/** 授勋：成就点够下一级军衔就升一级（准尉起，之前的军衔由客户端按点数直接显示）。 */
function promote(p) { const m = medals[FIRST_MEDAL + (p.rank || 0)]; if (!m || points(p) < m.need) return false; p.rank = (p.rank || 0) + 1; return true; }
const rankMask = p => 2 ** (p.rank || 0) - 1;
function setTitle(p, id) { if (id && !titles(p).includes(id)) return false; p.title = id; return true; }
/** 战胜 BOSS：累计次数，以及是否一回合解决。 */
function won(p, pet, round) { (p.wins ??= {})[pet] = wins(p, pet) + 1; if (round <= 1) (p.swift ??= {})[pet] = 1; }
/** 总览页的 [已达成, 总数]，依次是合计、其他、赛尔、精灵、挑战、闯关、对抗；SLOT 按成就表的大类编号（0 赛尔 ~ 5 其他）给出位置。 */
const SLOT = [2, 3, 4, 5, 6, 1];
function summary(p) { const out = Array.from({ length: 7 }, () => [0, 0]); for (const [b, c] of Object.entries(branches)) for (const r of c.rules) for (const i of [0, SLOT[c.type]]) { out[i][1]++; if (has(p, b, r.id)) out[i][0]++; } return out; }
/** 推荐成就：每组 [编号, 奖励是否已领, 按位的完成情况]。 */
const groupStates = p => Object.entries(groups).map(([id, g]) => [+id, p.groups?.[id] ? 1 : 0, g.rules.reduce((m, [b, r], i) => m | has(p, b, r) << i, 0)]);
/** 一组全部达成后领奖，返回发放的列表；不能领返回 null。 */
function groupGift(p, id) { const g = groups[id]; if (!g || p.groups?.[id] || !g.rules.every(([b, r]) => has(p, b, r))) return null; (p.groups ??= {})[id] = 1; return Rewards.give(p, g.gifts); }
/** 旧存档只记了先锋队任务，没有次数，按赢过一次补。 */
function migrate(p) { if (p.wins) return; p.wins = {}; for (const b of bosses) if (b.task && done(p, b.task)) p.wins[b.pet] = 1; }
module.exports = { branches, medals, sync, info, notice, points, titles, promote, rankMask, setTitle, won, summary, groups, groupStates, groupGift, migrate, has };
