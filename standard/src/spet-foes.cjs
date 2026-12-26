'use strict';
/**
 * S 级精灵关卡的对手特效。官方只给一句说明文字，数值在服务端；这里按说明里的固定说法转成规则，说明里写了数字的照写，没写的用 data/spet.json 里的自定值。
 * hooks 是挂在对手身上、整场有效的效果，触发点与 effects.cjs 用的相同，另有 begin（每回合开始）和 filter（受到攻击伤害时改数值）。
 */
const { custom: V } = require('../data/spet.json');
const attack = m => m.category !== 4, all = [0, 1, 2, 3, 4, 5], ILL = { 麻痹: 0, 中毒: 1, 烧伤: 2, 冻伤: 5, 害怕: 6, 疲惫: 7, 睡眠: 8, 流血: 16 };
const some = (b, n, list = [...all]) => { const out = []; while (n-- > 0 && list.length) out.push(...list.splice(Math.floor(b.random() * list.length), 1)); return out; };
const fall = o => { o.stages = o.stages.map(v => Math.min(0, v)); }, clear = o => { for (const [k, e] of Object.entries(o.eff)) if (e.turns !== undefined && !e.bad) delete o.eff[k]; }, full = (b, s) => b.heal(s, s.stats[0]);
/** 随机让技能次数归零。 */
const drain = (b, o, n) => { const left = require('./pets.cjs').movesOf(o.pet).filter(m => m.pp > 0); for (const i of some(b, n, left.map((_, k) => k))) left[i].pp = 0; };
/** 一句说明 → 规则：[正则, (对手规则, 匹配, 这一场的体力和固伤)]。一句里可能同时说了几件事，全部套一遍。 */
const RULES = [
  [/^先制\+(\d+)/, (r, m) => { r.rules.priority = +m[1]; }], [/^必定先手/, r => { r.rules.priority = 99; }], [/^免疫瞬杀/, r => { r.rules.noEqualize = true; }],
  [/(附加|附带)一定(固定伤害|固伤)/, (r, m, v) => r.on('round', (b, s, o) => b.direct(o, v.fixed))],
  [/对手无法使用属性技能/, r => { r.seal = true; }], [/^伤害提升(\d+)%/, (r, m) => { r.boost(1 + m[1] / 100); }],
  [/消除对手回合类效果/, r => r.on('round', (b, s, o) => clear(o))], [/消除对手能力提升状态|对手无法处于能力提升状态/, r => r.on('round', (b, s, o) => fall(o))],
  [/吸取对手(能力强化状态|能力提升状态|能力值)/, r => r.on('round', (b, s, o) => { o.stages.forEach((n, i) => { if (n > 0) b.shift(s, i, n); }); fall(o); })],
  [/^每回合?必定(打出致命一击|暴击)|^必定暴击|^暴击率100%/, r => { r.hooks.sure = true; }], [/(\d+)%(?:打出致命一击|致命一击|暴击)/, (r, m) => { if (+m[1] >= 100) r.hooks.sure = true; else r.hooks.critPlus = m[1] * 16 / 100; }],
  [/提升自身(全部)?能力值|全能力提升|^每回合能力值提升|提升所有能力值|自身全部能力值提升|^每回合(自身)?全属性\+1/, r => r.on('round', (b, s) => all.forEach(i => b.shift(s, i, 1)))],
  [/(?:随机(\d*)项(?:能力提升|属性\+\d+)|随机提升(?:自身)?能力值|提升自身随机能力值)(?!.*对手)/, (r, m) => r.on('round', (b, s) => some(b, +m[1] || 1).forEach(i => b.shift(s, i, 1)))],
  [/^每回合.*(双防提升|双防\+|防御和特防)/, r => r.on('round', (b, s) => [1, 3].forEach(i => b.shift(s, i, 1)))], [/^受到攻击.*双防/, r => r.on('hurt', (b, s) => [1, 3].forEach(i => b.shift(s, i, 1)))], [/提升自身攻击能力值/, r => r.on('round', (b, s) => b.shift(s, 0, 1))],
  [/体力(过低|低于一定程度|低于\d+)时/, r => { let used = false; r.on('hurt', (b, s) => { if (!used && b.below(s, V.low)) { used = true; full(b, s); } }); }],
  [/^受到.*伤害.*(大于|超出).*程度|^受到大于一定程度的伤害|^受到伤害过高时/, r => r.on('hurt', (b, s, o, { value }) => { if (value * 100 >= s.stats[0] * V.heavy) full(b, s); })], [/受到致命一击则回合结束时恢复/, r => { let hit = false; r.on('hurt', (b, s, o, { crit }) => { hit ||= crit; }); r.on('round', (b, s) => { if (hit) full(b, s); hit = false; }); }],
  [/闪避率提升了许多|(很大|较大|极大|高)概率闪避/, r => { r.hooks.dodge = V.bigDodge; }], [/^(\d+)%闪避/, (r, m) => { r.hooks.dodge = +m[1]; }], [/^(有)?(一定|几)(概|几)?率(令|可)?闪避|有(一定)?概率闪避|^(每回合)?闪避率提升了$|^一定程度闪避|有几率闪避攻击/, r => { r.hooks.dodge = V.dodge; }],
  [/(?<!使用攻击技能时)吸取对手一定体力/, (r, m, v) => r.on('round', (b, s, o) => b.heal(s, b.direct(o, v.fixed)))],
  [/(?<!对手)恢复一定体力/, r => r.on('round', (b, s) => b.heal(s, s.stats[0] * V.regen / 100))], [/先出手则恢复所有体力/, r => r.on('round', (b, s) => { if (s.first) full(b, s); })],
  [/较大程度减伤/, r => { r.cut(V.bigCut); }], [/^一定程度减伤|^(每回合)?受到的?(攻击)?伤害减少了?$/, r => { r.cut(V.cut); }], [/^受到伤害减少(\d+)%/, (r, m) => { r.cut(+m[1]); }], [/^处于强化状态时受到的伤害减少/, r => r.filter((b, s, n) => s.stages.some(v => v > 0) ? n * (1 - V.cut / 100) : n)],
  [/对手无法强化自己/, r => r.on('begin', (b, s, o) => { o.eff.noRise ??= {}; })], [/对手的先制技能无效/, r => r.on('begin', (b, s, o) => { o.eff.levelSlow ??= { noPrio: true }; })],
  [/(降低对手全部能力值|对手全部能力值降低|对手全能力下降|全属性下降|^每回合减少对手能力值)/, r => r.on('round', (b, s, o) => all.forEach(i => b.shift(o, i, -1)))],
  [/对手随机(\d+)项(?:属性-(\d+)|能力(?:下降|降低))/, (r, m) => r.on('round', (b, s, o) => some(b, +m[1]).forEach(i => b.shift(o, i, -(+m[2] || 1))))], [/随机弱化对手能力值|降低对手随机能力值|令?对手随机能力值降低|随机(降低|减少)对手能力值/, r => r.on('round', (b, s, o) => some(b, 1).forEach(i => b.shift(o, i, -1)))],
  [/^免疫(并反弹)?致命一击/, r => r.filter((b, s, n, { crit }) => crit ? 0 : n)], [/^只有致命一击|^免疫非致命一击/, r => r.filter((b, s, n, { crit }) => crit ? n : 0)],
  [/免疫特殊(攻击)?伤害/, r => r.filter((b, s, n, { m }) => m.category === 2 ? 0 : n)], [/免疫物理(攻击|伤害)/, r => r.filter((b, s, n, { m }) => m.category === 1 ? 0 : n)], [/免疫固定伤害/, r => { r.flatProof = true; }],
  [/免疫(过低|低于一定(程度|值))/, r => r.filter((b, s, n) => n < V.floor ? 0 : n)], [/免疫大于(\d+)的伤害/, (r, m) => r.filter((b, s, n) => n > m[1] ? 0 : n)], [/免疫低于(\d+)的伤害/, (r, m) => r.filter((b, s, n) => n < m[1] ? 0 : n)], [/免疫(大于|超出)一定程度/, r => r.filter((b, s, n) => n > V.ceil ? 0 : n)], [/免疫威力过高/, r => r.filter((b, s, n, { m }) => m.power > 150 ? 0 : n)],
  [/免疫非先(制|手)|未使用先手技能则不受伤害/, r => r.filter((b, s, n, { m }) => m.priority > 0 ? n : 0)], [/先出手则当回合不会受到|免疫当回合受到的攻击伤害|^当回合先出手则不会受到/, r => r.filter((b, s, n) => s.first ? 0 : n)],
  [/随机(?:使对手|使对手随机)?(\d+)个技能PP值归零|(\d+)个技能PP值归零/, (r, m) => r.on('used', (b, s, o, c) => { if (attack(c.m) && c.hit) drain(b, o, +(m[1] || m[2])); })],
  [/(麻痹|中毒|烧伤|冻伤|害怕|疲惫|睡眠|流血)/, (r, m) => r.on(/^每回合/.test(m.input) ? 'round' : 'used', (b, s, o, c) => { if ((!c || attack(c.m)) && b.roll(+m.input.match(/(\d+)%/)?.[1] || V.control)) b.inflict(o, ILL[m[1]]); })],
  [/(?:必定复活|重生)(\d+)次/, (r, m) => { r.rules.lives = +m[1]; }], [/^击败对手时恢复/, r => r.on('used', (b, s, o) => { if (o.pet.hp <= 0) full(b, s); })], [/(概率|几率).*(?<!免疫)瞬杀/, r => r.on('used', (b, s, o, c) => { if (attack(c.m) && c.hit && b.roll(V.kill)) b.lose(o, o.pet.hp); })],
  [/^每回合.*附加.*护盾|^当回合.*附加护盾/, r => r.on('round', (b, s) => { s.eff.shield = { hp: V.shield }; })], [/^登场时.*护盾/, r => { let done = false; r.on('begin', (b, s) => { if (!done) s.eff.shield = { hp: V.shield }; done = true; }); }],
  [/体力每降低.*伤害/, r => r.on('begin', (b, s) => { r.hooks.boost = r.base * (1 + (1 - s.pet.hp / s.stats[0])); })],
];
/** 说明里没有实际内容的话：难度评语、“无法探知”。 */
const EMPTY = /敌人$|无法.*知|^$/;
/** 返回 { rules, hooks, unknown }；unknown 是没认出来的句子，不会假装生效。 */
function effects(text, value) {
  const r = { rules: {}, hooks: {}, unknown: [], base: 1, seal: false, flatProof: false, filters: [], calls: {}, on(k, f) { (this.calls[k] ??= []).push(f); }, filter(f) { this.filters.push(f); }, boost(n) { this.base *= n; }, cut(n) { this.filters.push((b, s, v) => v * (1 - n / 100)); } };
  if (value.cut) r.cut(value.cut); if (value.hit) r.boost(value.hit);
  for (const part of text.split(/[，。,]/).map(s => s.trim())) { if (EMPTY.test(part)) continue; const hits = RULES.map(([re, f]) => [part.match(re), f]).filter(([m]) => m); if (!hits.length) r.unknown.push(part); for (const [m, f] of hits) f(r, m, value); }
  if (r.base !== 1) r.hooks.boost = r.base; for (const [k, list] of Object.entries(r.calls)) r.hooks[k] = (...a) => { for (const f of list) f(...a); };
  if (r.filters.length) r.hooks.filter = (b, s, n, info) => Math.floor(r.filters.reduce((v, f) => f(b, s, v, info), n)); if (r.seal) r.hooks.seal = () => true;
  return r;
}
module.exports = { effects };
