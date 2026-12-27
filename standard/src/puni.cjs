'use strict';
/**
 * 谱尼挑战：勇者之塔神秘领域里的七道封印和真身。规则和数值的出处见 data/puni.json。
 * 客户端用 41129 发挑战编号：6728～6734 是封印，6735 是真身，6736 是中央谱尼的试探战。
 * 解开几道记在登录包里（maxPuniLv），
 * 地图按它画封印。打赢一道得它的裂片；真身每天 1 次，首次打赢得真身裂片和谱尼的精元，精元放进分子转化仪就是谱尼。
 */
const P = require('./pets.cjs'), Rule = require('../data/puni.json');
/** 客户端现成提示：前一道还没解开 / 这一道今天封闭了；“你没有可出战的精灵” */
const SEALED = 11027, CLOSED = 11028, NO_PET = 11001;
const TRUTH = Rule.seals.length + 1;
const clock = { now: () => Math.floor(Date.now() / 1000) }, today = () => Math.floor((clock.now() + 8 * 3600) / 86400);
const level = p => p.puni?.level || 0;
/** 一条命的规则：真身在自己的规则上叠加对应封印的特性。 */
const truthRules = n => ({ noEqualize: true, noPercent: true, ...Rule.seals[n - 1].rules, ...Rule.truth.rules, lives: 0, stages: Rule.seals[n - 1].rules.stages });
function boss(door) {
  const seal = Rule.seals[door - 1], lives = door === TRUTH && Rule.truth.lives.map(l => ({ hp: l.hp, rules: truthRules(l.seal) }));
  const rules = lives ? { ...lives[0].rules, lives: lives.length - 1 } : { noEqualize: true, noPercent: true, ...seal?.rules };
  const hp = lives ? lives[0].hp : seal?.hp;
  return { pet: Rule.pet, level: Rule.level, hp: hp || P.statsOf(P.create(Rule.pet, Rule.level, 0, { dv: 31, nature: 0 }))[0], moves: Rule.moves, rules, forms: lives ? lives.slice(1) : null, coins: 0, exp: Math.floor((P.pets[Rule.pet].exp || 50) * Rule.level / 7), puni: { door } };
}
/** 开打前检查并记次数。返回 { code } 或 { code: 0, boss }；不在勇者之塔一带或不是这里的编号返回 null。 */
function challenge(p, id) {
  if (!Rule.maps.includes(p.map) || id !== Rule.trial && !(id >= Rule.first && id < Rule.first + TRUTH)) return null;
  if (!p.bag.some(x => x.hp > 0)) return { code: NO_PET };
  if (id === Rule.trial) return { code: 0, boss: boss(0) };
  const door = id - Rule.first + 1;
  if (door > level(p) + 1) return { code: SEALED };
  const h = p.puni ??= { level: 0 }; if (h.day?.n !== today()) h.day = { n: today() };
  if ((h.day[door] || 0) >= (door === TRUTH ? Rule.truth.tries : Rule.tries)) return { code: CLOSED };
  h.day[door] = (h.day[door] || 0) + 1; return { code: 0, boss: boss(door) };
}
const give = (p, id) => { if (p.items[id] > 0) return []; p.items[id] = 1; return [[id, 1]]; };
/** 打完一场，返回掉落。裂片手里已经有的不再给；真身只有首胜有奖励。 */
function ended(p, { puni: { door } }, won) {
  if (!won || !door) return []; const h = p.puni ??= { level: 0 }; h.level = Math.max(h.level, door);
  if (door < TRUTH) return give(p, Rule.seals[door - 1].item);
  if (h.won) return []; h.won = true; return [...give(p, Rule.truth.item), ...give(p, Rule.essence)];
}
module.exports = { Rule, SEALED, CLOSED, NO_PET, TRUTH, clock, level, boss, challenge, ended };
