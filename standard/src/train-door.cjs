'use strict';
/**
 * 训练师之门（地图 503）：16 个属性之门，每个门普通、勇者各 10 层；1-6 层一只，7-9 层两只，10 层是守关首领和它的搭档。首胜得精元，普通/勇者首通各得一枚勋章（9106 位标记）。
 * 普通通关后才开放该门勇者；14 个单属性门普通全通后才开放迷之门（9101 type=100）。迷之门 1-9 层每层随机一个属性门，用它的勇者阵容，10 层固定林克鼠+弗洛斯。
 * 命令：9101 进（类型，模式）| 9102 开打 | 9103 离开 | 9104 查任务 | 9105 交任务 | 9106 勋章位 | 4460 迷之门抽本层属性 | 9107 任务完成提示（没做任务，不推）
 * 客户端用本地地图 10057 起的两张一组（普通/勇者接待室和训练场，10388、10420 两组双属性门，10114 迷之门），服务端地图一直是 503。对手、等级、体力在 data/train-door.json，1-9 层的未知处标在 own 里。
 */
const P = require('./pets.cjs'), { Writer } = require('./bytes.cjs'), Rule = require('../data/train-door.json');
const MAP = 503, OK = Buffer.alloc(0), UNMET = 14502, NO_PET = 11001, MAX_LAYER = 10;
const GATES = new Map(Rule.gates.map(g => [g.type, g])), MYSTERY = Rule.mystery;
const own = p => { const o = p.trainDoor ??= {}; for (const k of ['normal', 'hero', 'essence', 'mystery']) o[k] ??= 0; return o; };
const bitOf = type => 1 << (type - 1);
const normalCleared = (p, type) => !!(own(p).normal & bitOf(type));
const heroCleared = (p, type) => !!(own(p).hero & bitOf(type));
/** 9106 回包：每个属性门两位，第 2i 位普通、第 2i+1 位勇者；i 0-13 是单属性门，14、15 是草超能、水暗影。 */
function badgeMask(p) { const o = own(p); let n = 0; for (let type = 1; type <= 16; type++) { const bit = bitOf(type); if (o.normal & bit) n |= 1 << (2 * (type - 1)); if (o.hero & bit) n |= 1 << (2 * (type - 1) + 1); } return n >>> 0; }
function allSingleNormal(p) { for (let type = 1; type <= 14; type++) if (!normalCleared(p, type)) return false; return true; }
/** 迷之门每层随机一个单属性门（1-14）；尽量不和上一层重复。 */
function mysteryPick(previous = 0, random = Math.random) { const pool = []; for (let t = 1; t <= 14; t++) if (t !== previous) pool.push(t); return pool[Math.floor(random() * pool.length)]; }
function layerSpec(td) {
  const { type, mode, layer, mystery } = td;
  if (mystery) return layer === MAX_LAYER ? MYSTERY.final : GATES.get(type)?.hero[layer - 1];
  const g = GATES.get(type); return g && g[mode ? 'hero' : 'normal'][layer - 1];
}
/** 照当前那层建对手队，规则和体力都从层数据来。 */
function battle(s) {
  const td = s.trainDoor, spec = td && layerSpec(td); if (!spec?.foes?.length) return null;
  const team = spec.foes.map((f, i) => { const pet = P.create(f.pet, f.level, i + 1, { dv: 31, nature: 0 }); return { pet, hp: f.hp ?? pet.hp }; });
  const first = team[0], exp = team.reduce((n, x) => n + Math.floor((P.pets[x.pet.id].exp || 50) * x.pet.level / 7), 0);
  return { enemy: first.pet, boss: { pet: first.pet.id, level: first.pet.level, hp: first.hp, team: team.slice(1).map(x => ({ enemy: x.pet, hp: x.hp })), rules: spec.rules || {}, coins: 0, exp, trainDoor: { type: td.type, mode: td.mode, layer: td.layer, mystery: !!td.mystery } } };
}
/** 打完一层：赢了才进下一层；第 10 层记勋章，首次拿到该门精元。返回要弹提示的 [[道具, 数量]]。 */
function ended(s, { trainDoor: td }, won) {
  const p = s.player, cur = s.trainDoor, o = own(p);
  if (!won || !cur || cur.done || cur.mystery !== !!td.mystery || cur.layer !== td.layer) return [];
  if (cur.mystery) {
    if (cur.layer < MAX_LAYER) { cur.layer++; return []; } cur.done = true;
    if (o.mystery) return []; o.mystery = 1; p.items[MYSTERY.essence] = (p.items[MYSTERY.essence] || 0) + 1; return [[MYSTERY.essence, 1]];
  }
  const g = GATES.get(td.type); if (!g || cur.type !== td.type || cur.mode !== td.mode) return [];
  if (cur.layer < MAX_LAYER) { cur.layer++; return []; }
  cur.done = true; const bit = bitOf(td.type); if (td.mode) o.hero |= bit; else o.normal |= bit;
  if (o.essence & bit) return []; o.essence |= bit; p.items[g.essence] = (p.items[g.essence] || 0) + 1; return [[g.essence, 1]];
}
const commands = {
  /** 9101 进：属性门编号（100 为迷之门），模式（0 普通，1 勇者）。 */
  9101(s, r) {
    const type = r.u32(), mode = r.u32(), p = s.player;
    if (s.battle || p.map !== MAP) return s.error(9101, UNMET);
    if (type === MYSTERY.type) { if (!allSingleNormal(p)) return s.error(9101, UNMET); s.trainDoor = { type: 0, mode: 1, layer: 1, mystery: true, done: false }; return OK; }
    const g = GATES.get(type); if (!g || mode > 1 || mode === 1 && !normalCleared(p, type)) return s.error(9101, UNMET);
    s.trainDoor = { type, mode, layer: 1, mystery: false, done: false }; return OK;
  },
  /** 4460 迷之门：回本层随到的属性门编号，客户端据此换本地地图。 */
  4460(s, r) {
    const td = s.trainDoor, p = s.player;
    if (!td?.mystery || td.done || s.battle || p.map !== MAP) return s.error(4460, UNMET);
    if (td.layer >= MAX_LAYER) return new Writer().u32(1).done();
    td.type = mysteryPick(td.type); return new Writer().u32(td.type).done();
  },
  /** 9102 开打：照当前层的对手开对战。 */
  9102(s, r) {
    const td = s.trainDoor, p = s.player;
    if (!td || td.done || s.battle || p.map !== MAP) return s.error(9102, UNMET);
    if (!p.bag.some(x => x.hp > 0)) return s.error(9102, NO_PET);
    if (td.mystery && td.layer < MAX_LAYER && !GATES.has(td.type)) return s.error(9102, UNMET);
    const b = battle(s); if (!b) return s.error(9102, UNMET);
    s.reply(9102, OK); s.beginBattle(b.enemy, 3, b.boss); return undefined;
  },
  /** 9103 离开：清掉本次进度（中途离开要从第 1 层重来）。 */
  9103(s) { s.trainDoor = null; return OK; },
  /** 9104 查接待室任务：这里不做那四个套装任务，三个数都回 0（客户端走“尽情提升等级”的提示）。 */
  9104(s, r) { r.u32(); return new Writer().u32(0, 0, 0).done(); },
  /** 9105 领任务奖励：接了也不会有进度，直接回空包。 */
  9105(s, r) { r.u32(); r.u32(); return OK; },
  /** 9106 勋章位。 */
  9106(s) { return new Writer().u32(badgeMask(s.player)).done(); },
};
module.exports = { Rule, MAP, GATES, MYSTERY, UNMET, NO_PET, badgeMask, normalCleared, heroCleared, allSingleNormal, mysteryPick, layerSpec, battle, ended, commands };
