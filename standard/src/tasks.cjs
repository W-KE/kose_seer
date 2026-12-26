'use strict';
/**
 * 经典任务（任务脚本在客户端里跑）。服务端只记三样：状态、每一步的完成标记、发奖励。
 * 任务表与奖励来自官方客户端（generated/tasks.json），官方档案没写的奖励（附来源）和剧情战斗在 data/tasks.json。每日任务单独存，过了零点重来。
 */
const path = require('node:path'), { generated } = require('./config.cjs'), { today } = require('./materials.cjs'), { bosses } = require('./bosses.cjs');
const table = require(path.join(generated, 'tasks.json')), extra = require('../data/tasks.json');
const ACCEPTED = 1, COMPLETE = 3, DAILY = 1, CIRCLE = 2, STEPS = 100;
/** 客户端现成提示：“任务已经存在！”“该项任务您已经出色的完成咯！”“没有完成任务不能领奖品！”“不符合条件！” */
const EXISTS = 103301, DONE = 14501, UNDONE = 10043, REFUSED = 14502;
/** 先锋队用任务编号记战胜了哪个 BOSS，不能当任务接。 */
const reserved = new Set(bosses.map(b => b.task).filter(Boolean));
const isDaily = id => table[id]?.type === DAILY;
/** 今天的记录：tasks 每日任务状态，steps 进度，其余是钻石任务的（见 daily.cjs）。 */
const day = p => p.day?.date === today() ? p.day : p.day = { date: today(), tasks: {}, steps: {}, count: {}, done: [], gifts: [] };
const book = (p, id) => isDaily(id) ? day(p) : { tasks: p.tasks, steps: p.steps };
const state = (p, id) => book(p, id).tasks[id] || 0;
/** 登录包里要的全部状态。 */
const states = p => ({ ...p.tasks, ...day(p).tasks });
const steps = (p, id) => { const b = Buffer.alloc(STEPS); for (const i of book(p, id).steps[id] || []) b[i] = 1; return b; };
function accept(p, id) {
  if (!table[id] || reserved.has(id)) return REFUSED; const now = state(p, id);
  if (table[id].type !== CIRCLE && now) return now === COMPLETE ? DONE : EXISTS;
  const b = book(p, id); b.tasks[id] = ACCEPTED; delete b.steps[id]; return 0;
}
/** 客户端每次把整段进度发回来，最后一格是刚完成的步骤编号，不算标记。 */
function progress(p, id, buf) {
  if (state(p, id) !== ACCEPTED) return UNDONE; const list = []; for (let i = 0; i < Math.min(buf.length, STEPS - 1); i++) if (buf[i]) list.push(i);
  book(p, id).steps[id] = list; return 0;
}
function quit(p, id) { if (state(p, id) !== ACCEPTED) return UNDONE; const b = book(p, id); delete b.tasks[id]; delete b.steps[id]; return 0; }
/** 完成任务。返回 { code } 或 { rewards, pet, level }；每个任务（可重复的除外）只发一次奖励。 */
function complete(p, id) {
  const now = state(p, id); if (now !== ACCEPTED) return { code: now === COMPLETE ? DONE : UNDONE };
  const b = book(p, id); b.tasks[id] = COMPLETE; delete b.steps[id]; const old = extra.rewards[id] || {}, own = table[id];
  return { code: 0, rewards: own.rewards || old.rewards || [], pet: old.pet || 0, petLevel: old.petLevel || 1, level: own.level || old.level || 0 };
}
/** 已接的任务在这张地图上按这个编号要打的精灵；同时符合时取任务编号大的（剧情更靠后）。 */
function battle(p, map, region) {
  for (const id of Object.keys(states(p)).reverse()) { const b = extra.battles[id]; if (!b || state(p, id) !== ACCEPTED || b.maps.length && !b.maps.includes(map)) continue; const pet = b.pets[region] ?? b.pets['*']; if (pet) return pet; }
  return 0;
}
module.exports = { table, extra, ACCEPTED, COMPLETE, EXISTS, DONE, UNDONE, REFUSED, day, state, states, steps, accept, progress, quit, complete, battle };
