'use strict';
/**
 * 护符探险（种类 9 的导航探险和它是同一套，所以共用的部分放在这里，见 expedition）。分三步，都要集齐五种通关道具：
 *   行囊准备：打赢第 N 只（从左到右难度递增）得 1 个第 N 种护符；
 *   选护符（消耗 1 个）、选地图；
 *   探险：打赢下方三只，按地图给一种通关道具，个数由护符决定（1、2、3、5、8）。五种都攒够过关。
 * args：[0] 每场战斗几张通行证，[1～5] 各护符给几个，[6] 选地图要几张通行证，[8～12] 五种通关道具各要几个，[13] 取消探险规则要几张通行证。
 * 地图带的挑战规则（面板文字）：旷野免疫致命一击伤害，绿洲免疫特殊攻击伤害，沙漠免疫物理攻击伤害，城堡攻击技能后出手无效，秘境攻击技能先出手无效。
 * forever：[0] 位 0～3 走到哪步（0 未开始、1 选护符、2 护符已选），4～7 护符，8～11 地图，16～18 下方哪几只打赢过，19 规则已取消；[1～3] 五种通关道具的个数，各占 16 位。
 * 面板的操作：1 打护符（参数 1～5）；12 参数 0 开始、1～5 选护符、6～10 选地图；13 参数 1 放弃、2 取消规则；14 打下方第几只（参数 1～3，4～6 是付钱的，不做）。
 * 通行证、护符是背包里的道具（面板按道具数量读），通关道具只记在上面的计数里，拿到时顺带发一个同名道具弹提示。
 * 通行证在官方服务端由单独的小关卡产出（命令 45763），这里不管。对手强度、护符战的难度递增是自定的。
 */
const { NO_ITEM, UNMET } = require('../sactivity-codes.cjs');
const COMPASS = 1, TRAVEL = 12, QUIT = 13, GUARD = 14, KINDS = 5, GUARDS = 3, ALL = 7, ABANDON = 1, CANCEL = 2, SOFTEN = [0.7, 0.8, 0.9, 1, 1.1];
/** [通行证, 五种护符, 五种通关道具]，取自客户端活动配置。 */
const ITEMS = {
  25: [1721585, 1721575, 1721576, 1721577, 1721578, 1721579, 1721565, 1721566, 1721567, 1721568, 1721569],
  32: [1721973, 1721963, 1721964, 1721965, 1721966, 1721967, 1721953, 1721954, 1721955, 1721956, 1721957],
  42: [1722259, 1722249, 1722250, 1722251, 1722252, 1722253, 1722239, 1722240, 1722241, 1722242, 1722243],
  57: [1722765, 1722755, 1722756, 1722757, 1722758, 1722759, 1722745, 1722746, 1722747, 1722748, 1722749],
  81: [1723456, 1723446, 1723447, 1723448, 1723449, 1723450, 1723436, 1723437, 1723438, 1723439, 1723440],
  92: [1723813, 1723803, 1723804, 1723805, 1723806, 1723807, 1723793, 1723794, 1723795, 1723796, 1723797],
};
const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);
/**
 * rules 是两种探险不同的地方：cmd；items；explore、cancel、need 是 args 里的下标；drop(c, i) 护符战掉第几种护符；
 * travel(c, arg) 选地图，返回第几张（1～5），参数不对返回 0；begin(c) 进入地图时记规则；lost(c) 探险战没打成（可以没有）；word(c) forever[0] 里另外几位；
 * cancel(c) 取消规则，没有可取消的返回假；hooks(c) 下方三只的战斗钩子；passed(c, battle) 是否符合规则；reward(c) 返回 [第几种通关道具, 几个]。
 */
function expedition(rules) {
  const items = c => rules.items[c.id], held = (c, id) => c.p.items[id] || 0;
  const spend = (c, id, n) => { if (held(c, id) < n) return false; if (n) c.p.items[id] -= n; return true; };
  const reset = s => { for (const k of ['state', 'compass', 'map', 'rule', 'win', 'cancelled']) delete s[k]; };
  const got = s => s.got || Array(KINDS).fill(0);
  function forever(c) {
    const { s } = c, n = got(s);
    const first = ((s.state || 0) | (s.compass || 0) << 4 | (s.map || 0) << 8 | (s.win || 0) << 16 | rules.word(c)) >>> 0;
    return [first, (n[0] | n[1] << 16) >>> 0, (n[2] | n[3] << 16) >>> 0, n[4]];
  }
  function fight(c, pet, tag, more) {
    const [ticket] = items(c), price = c.args[0]; if (held(c, ticket) < price) return { code: NO_ITEM };
    return { fight: { pet, tier: 'escape', tag, started: () => spend(c, ticket, price), ...more } };
  }
  function op(c, what, arg) {
    const { s, t } = c, [ticket, ...rest] = items(c), compasses = rest.slice(0, KINDS);
    if (what === COMPASS) return arg >= 1 && arg <= KINDS ? fight(c, t.bosses[arg - 1], { compass: arg }, { soften: SOFTEN[arg - 1] }) : { code: UNMET };
    if (what === TRAVEL) {
      if (arg === 0) { if (s.state) return; if (!compasses.some(id => held(c, id) > 0)) return { code: NO_ITEM }; s.state = 1; return; }
      if (arg <= KINDS) { if (s.state !== 1) return { code: UNMET }; if (!spend(c, compasses[arg - 1], 1)) return { code: NO_ITEM }; s.compass = arg; s.state = 2; return; }
      const map = s.state === 2 && !s.map ? rules.travel(c, arg) : 0; if (!map) return { code: UNMET }; if (!spend(c, ticket, c.args[rules.explore])) return { code: NO_ITEM }; s.map = map; s.win = 0; rules.begin(c); return;
    }
    if (what === QUIT) {
      if (arg === ABANDON) { reset(s); return; }
      if (arg !== CANCEL || !s.map) return { code: UNMET }; const price = c.args[rules.cancel]; if (held(c, ticket) < price) return { code: NO_ITEM }; if (!rules.cancelRule(c)) return { code: UNMET }; spend(c, ticket, price); return;
    }
    if (what !== GUARD || !s.map || !(arg >= 1 && arg <= GUARDS) || (s.win || 0) >> arg - 1 & 1) return { code: UNMET };
    return fight(c, t.bosses[KINDS - 1 + arg], { guard: arg }, { hooks: rules.hooks(c) });
  }
  function ended(c, won, battle, tag) {
    const { s, args } = c, ids = items(c); if (tag.guard && s.map && (!won || !rules.passed(c, battle))) return void rules.lost?.(c); if (!won) return;
    if (tag.compass) return [[ids[1 + rules.drop(c, tag.compass - 1)], 1]];
    if (!s.map) return; s.win = (s.win || 0) | 1 << tag.guard - 1; if (s.win !== ALL) return;
    const [kind, count] = rules.reward(c), n = s.got = [...got(s)]; n[kind] = Math.min(0xffff, n[kind] + count); reset(s);
    if (n.every((v, i) => v >= args[rules.need + i])) c.pass();
    return [[ids[1 + KINDS + kind], 1]];
  }
  return { cmd: rules.cmd, items: rules.items, forever, op, ended };
}
const ROAD = { physical: 1, special: 2 };
/** 第几张地图的规则：伤害打到对手身上前过一遍。 */
const IMMUNE = [
  (b, n, { crit }) => crit ? 0 : n,
  (b, n, { m }) => m.category === ROAD.special ? 0 : n,
  (b, n, { m }) => m.category === ROAD.physical ? 0 : n,
  (b, n) => b.me.first ? n : 0,
  (b, n) => b.me.first ? 0 : n,
];
module.exports = expedition({
  cmd: 45770, items: ITEMS, explore: 6, cancel: 13, need: 8,
  drop: (c, i) => i,
  travel: (c, arg) => range(KINDS + 1, KINDS).includes(arg) ? arg - KINDS : 0,
  begin: () => {},
  word: ({ s }) => (s.cancelled ? 1 : 0) << 19,
  cancelRule: ({ s }) => !s.cancelled && (s.cancelled = true),
  hooks: ({ s }) => s.cancelled ? {} : { filter: (b, from, n, hit) => IMMUNE[s.map - 1](b, n, hit) },
  passed: () => true,
  reward: ({ s, args }) => [s.map - 1, args[s.compass]],
});
module.exports.expedition = expedition;
