'use strict';
/**
 * 把官方说明文字直接变成技能附加效果。说明的句式很固定：“条件 + 动作”，逗号隔开，例如“消除对手回合类效果，消除成功则恢复自身全部体力”。
 * 先像客户端那样把参数填进说明，再逐句认；只要有一句认不出就返回 null，照旧算没做，不会只做一半。effects.cjs、effects-more.cjs 里手写的优先。
 *
 * 每一步是 { conds 条件, chance 几率, n 数值, act 动作, at 'power' 算伤害前 / 'after' 命中后 / 'both' 都行, verb 动作名 }。
 * 约定：没写条件的句子沿用上一句的条件；“未触发”指上一步没有执行成功；“消除成功”等看最近一次同名动作；
 * “下 N 次”在真正用掉时才扣；对手已被击败时，给对手的持续效果留给下一只。
 */
module.exports = ({ P, S, kit }) => {
  const { clear, dispel, steal, slay, plague, emptyPp, fillPp, drainPp, shield, crit, raised, lowered, illness, max, SIX } = kit;
  const STATUS = { 麻痹: 0, 中毒: 1, 烧伤: 2, 寄生: 4, 冻伤: 5, 害怕: 6, 疲惫: 7, 睡眠: 8, 石化: 9, 混乱: 10, 衰弱: 11, 易燃: 13, 冰封: 15, 流血: 16, 瘫痪: 19, 失明: 20, 焚烬: 22, 诅咒: 23, 烈焰诅咒: 24, 致命诅咒: 25, 虚弱诅咒: 26, 感染: 27, 束缚: 28, 失神: 29, 沉默: 30, 狂暴: 14, 臣服: 31, 凝滞: 32, 星赐: 33, 星哲: 34, 超频: 35, 沸涌: 36, 砥砺: 37, 星赎: 38, 神游: 39, 空定: 40, 狂信: 41, 雷解: 42, 渐冻: 43, 魇昧: 44 };
  const STAT = { 攻击: 0, 防御: 1, 特攻: 2, 特防: 3, 速度: 4, 命中: 5 }, ILL = `(${Object.keys(STATUS).sort((a, b) => b.length - a.length).join('|')})`, N = '(\\d+(?:\\.\\d+)?)', WHO = '(自身|对手)';
  const spent = s => P.movesOf(s.pet).reduce((n, m) => n + Math.max(0, P.maxPp(s.pet, m.id) - m.pp), 0), alive = s => s.pet.hp > 0, sum = (s, k) => s.stages.reduce((n, v) => n + Math.max(0, v * k), 0), at = (c, who) => who === '对手' ? c.foe : c.self;
  const timed = s => Object.values(s.eff).some(e => e.turns !== undefined && !e.bad), re = t => new RegExp('^(?:' + t + ')$'), head = t => new RegExp('^(?:' + t + ')');

  /** 说明绕口的换成同一个意思的常规写法，参数编号不变。 */
  const REWORD = {
    419: '{0}回合内每回合若对手处于能力提升状态则附加{1}点固定伤害', 826: '击败对手则对方下只精灵出战时随机附加{0}种异常状态', 960: '{0}回合内使用技能后若自身处于能力提升状态则{1}%令对手{2}', 1169: '若自身处于异常状态则造成的攻击伤害提升{0}%，1回合内每回合结束时解除自身所有异常状态',
    1788: '{0}%令对手{1}，未触发则附加自身最大体力{2}%的百分比伤害，若对手免疫百分比伤害则附加等量的真实伤害', 2027: '击败对手则对方下只精灵出战时对手所有技能PP-{0}', 2218: '若自身处于{1}状态则自身全属性+{2}，自身不处于{1}状态则为自身附加{0}回合的{1}',
  };
  /* —— 把参数填进说明 —— */
  function render(id, args) {
    const e = P.effects[id]; if (!e?.info) return null; let bad = false; const info = REWORD[id] || e.info;
    const text = info.replace(/\{(\d+)\}/g, (_, k) => {
      const [kind, , at] = (e.param || []).find(p => p[1] === +k) || [null, 0, +k], from = args[at] === undefined && kind !== null ? +k : at, v = args[from]; if (v === undefined) { bad = true; return ''; }
      if (kind === null) return v; if (kind === 0 || kind === 24) return args.slice(from, from + 6).map((n, i) => n && `${Object.keys(STAT)[i]}${kind === 24 ? '-' + Math.abs(n) : n > 0 ? '+' + n : n}`).filter(Boolean).join('、');
      if (kind === 14) return v > 0 ? '+' + v : v; if (kind === 25) return P.kinds[25]?.[v] || ''; const name = kind === 22 ? P.types.names[v]?.name?.replace(' ', '·') : P.kinds[kind]?.[v]; if (!name?.trim()) bad = true; return name;
    });
    return bad ? null : text;
  }
  /** 同一个意思的不同写法统一成一种。 */
  const SAME = [[/（(克制关系[^）]*|boss有效|自身体力为0时也可触发)）/g, ''], [/\s/g, ''], [/[。；;,]/g, '，'], [/几率/g, '概率'], [/能力上升/g, '能力提升'], [/生命值|血量|体力值/g, '体力'], [/自己/g, '自身'], [/对方(?!下)/g, '对手'], [/对手对手/g, '对手'], [/敌我双方/g, '双方'],
    [/大于|超过/g, '高于'], [/小于|不足/g, '低于'], [/提高|增加/g, '提升'], [/没有打出/g, '未打出'], [/MISS|miss|失效/g, '无效'], [/攻击技能无法造成伤害且命中效果无效/g, '攻击技能无效'], [/命中效果无效/g, '无效'], [/伤害值/g, '伤害'],
    [/(当回合|本回合|当次|本次)(攻击)?(若|如果)?(?=未?(击败|打出))/g, ''], [/己方(?=免疫|下\d|在场)/g, '自身'], [/(?<!不)在场精灵/g, ''], [/一种/g, '1种'], [/一只/g, '1只'], [/暴击/g, '致命一击'], [/(当回合|本回合|本次技能)(?=造成)/g, ''], [/护盾值，造成等量/g, '护盾值并造成等量'], [/翻倍(?=体力低于)/g, '翻倍，'], [/消除状态成功/g, '消除成功'], [/任意一方成功/g, '成功'], [/未触发或对手回合类效果无法被消除/g, '未触发'], [/这些能力下降/g, '自身能力下降'], [/体力[与和]PP/g, '体力和所有技能PP'], [/体力上限/g, '最大体力'], [/(1\/\d+)体力/g, '$1'], [/攻击必定无效/g, '攻击技能无效'], [/释放的/g, '使用的'], [/归0/g, '归零'], [/本回合(?=对手)/g, '当回合'], [/攻击结束时/g, ''], [/双方每处于/g, '双方每处于'], [/下回合对手出场精灵/g, '对手下只精灵'], [/(下\d*次击败对手)(?:时|后)，/g, '$1后'], [/，不处于异常/g, '，对手不处于异常'], [/对手(\d+%)(?=麻|中|烧|寄|冻|害|疲|睡|石|混|衰|易|冰|流|瘫|失|焚|诅|感|束|沉|烈|致命诅|虚|臣|凝|星|超|沸|砥|神|空|狂|雷|渐|魇)/g, '$1令对手'], [/令(\d+%)令/g, '$1令'], [/回合结束后(?=附加|减少|吸取)/g, ''], [/改变(?=自身|对手)/g, '使'], [/弱化状态/g, '能力下降状态'], [/PP值?/g, 'PP'], [/等级(?=[+-])/g, ''], [/提升(-?\d)个等级/g, '+$1'], [/降低(\d)个等级/g, '-$1'], [/\+-/g, '-'], [/--/g, '-'], [/自身自身/g, '自身'], [/(附加|造成|吸取)(给对手|对手)?等同于/g, '$1'], [/附加给对手/g, '附加'], [/随机附加(?=\d+-)/g, '附加']];
  const tidy = t => SAME.reduce((s, [a, b]) => s.replace(a, b), t);

  /* —— 条件：f(c, st) 返回是否成立；late 表示要等伤害算完才知道；early 可用于决定先制；tries 引用某个动作的成败；per 返回倍数 —— */
  const live = (f, extra) => ({ f, early: true, ...extra }), late = f => ({ f, late: true }), STATE = {
    能力提升: s => raised(s) > 0, 能力下降: s => lowered(s) > 0, 异常: s => illness(s) > 0, 护盾: s => !!s.eff.shield, 护罩: s => !!s.eff.cover, 满体力: s => s.pet.hp >= max(s), 回合类效果: timed,
  };
  const COUNT = { 能力提升: raised, 能力下降: lowered, 异常: illness };
  const CONDS = [
    ['未击败对手', () => late(c => alive(c.foe))], ['(?:以致命一击)?击败对手', m => late(c => !alive(c.foe) && (!m[0].includes('致命') || c.wasCrit))], ['后出手', () => ({ f: c => !c.first })], ['(?:自身)?先出手', () => ({ f: c => c.first })],
    ['打出致命一击|致命一击', () => late(c => c.wasCrit)], ['(?:攻击)?未打出致命一击', () => late(c => !c.wasCrit)],
    ['未造成攻击伤害', () => late(c => c.damage <= 0)], ['对手最大体力(高于|低于)(\\d+)', m => live(c => m[1] === '高于' ? max(c.foe) > m[2] : max(c.foe) < m[2])], ['自身护盾值(高于|低于)(\\d+)', m => live(c => { const v = c.self.eff.shield?.hp || 0; return m[1] === '高于' ? v > m[2] : v < m[2]; })], [`${WHO}未${ILL}(?=时|则)`, m => live(c => !(at(c, m[1]).status[STATUS[m[2]]] > 0))],
    ['双方每处于(\\d)种(能力提升|能力下降|异常)状态', m => live(() => true, { per: c => Math.floor((COUNT[m[2]](c.self) + COUNT[m[2]](c.foe)) / m[1]) })], ['对手每有1项能力等级与自身相同', () => live(() => true, { per: c => c.foe.stages.filter((v, i) => v === c.self.stages[i]).length })], ['(?:己方)?每有1只精灵(存活|死亡)', m => live(() => true, { per: c => c.self.pets.filter(p => p.hp > 0 === (m[1] === '存活')).length })], ['对手场下每死亡1只精灵', () => live(() => true, { per: c => c.foe.pets.filter(p => p !== c.foe.pet && p.hp <= 0).length })],
    [`(?:造成)?的?(?:攻击)?伤害若?(高于|低于)${N}点?`, m => late(c => m[1] === '高于' ? c.damage > m[2] : c.damage < m[2])],
    ['(?:出手时)?若?(?:自身)?(?:当前)?体力(?:若)?(高于|低于)对手(?:当前体力)?', m => live(c => m[1] === '高于' ? c.self.pet.hp > c.foe.pet.hp : c.self.pet.hp < c.foe.pet.hp)], ['对手(?:当前)?体力(高于|低于)自身', m => live(c => m[1] === '高于' ? c.foe.pet.hp > c.self.pet.hp : c.foe.pet.hp < c.self.pet.hp)],
    [`${WHO}?(?:当前)?体力(高于|低于)(?:最大体力的?)?(\\d+)/(\\d+)`, m => live(c => { const s = at(c, m[1]), d = s.pet.hp * m[4] - max(s) * m[3]; return m[2] === '高于' ? d > 0 : d < 0; })],
    [`${WHO}(?:为|处于|当前)?满体力(?:状态)?`, m => live(c => STATE.满体力(at(c, m[1])))], [`${WHO}(?:未|不|不为)满体力`, m => live(c => !STATE.满体力(at(c, m[1])))],
    [`${WHO}?(不)?处于(能力提升|能力下降|异常|护盾|护罩|回合类效果)(?:状态)?下?`, m => live(c => STATE[m[3]](at(c, m[1])) === !m[2])], [`${WHO}(?:存在|拥有)(护盾|护罩)`, m => live(c => STATE[m[2]](at(c, m[1])))],
    [`${WHO}(不)?处于${ILL}(?:状态)?`, m => live(c => (at(c, m[1]).status[STATUS[m[3]]] > 0) === !m[2])],
    ['双方任意一方处于(能力提升|能力下降|异常)状态', m => live(c => STATE[m[1]](c.self) || STATE[m[1]](c.foe))],
    ['(消除|吸取|反转|解除|反馈|复制)(成功|失败)', m => ({ f: (c, st) => !!st[m[1]] === (m[2] === '成功'), tries: m[1] })], ['(?:若)?(?:未触发|没有触发|未满足或未触发)', () => ({ f: (c, st) => !st.prev, prev: true })], ['触发(?=则|时)', () => ({ f: (c, st) => !!st.base, prev: true, yes: true })],
    ['(?:遇到|对手为|对手是)(?:自身)?天敌', () => live(c => P.typeRate(c.b.typeOf(c.foe), c.b.typeOf(c.self)) > 1)], ['技能无效', () => ({ f: () => true, invalid: true })], ['(?:每次)?命中(?:对手)?后?', () => late(() => true)], ['连续使用', () => live(c => c.streak > 0)],
    [`击败${ILL}的对手`, m => late(c => !alive(c.foe) && c.foe.status[STATUS[m[1]]] > 0)], [`${WHO}(?:为|是)?${ILL}(?=时|则|，)`, m => live(c => at(c, m[1]).status[STATUS[m[2]]] > 0)], ['对手(不)?是(雄性|雌性|无性别)', m => live(c => ({ 雄性: 1, 雌性: 2 }[m[2]] || 0) === (P.pets[c.foe.pet.id].gender % 3 || 0) === !m[1])],
    ['该效果未满足条件或反转失败', () => ({ f: (c, st) => !st.反转, tries: '反转' })], ['无视成功', () => ({ f: (c, st) => !!st.无视, tries: '无视' })], ['对手(?:未受到固定伤害|体力未变化)', () => late((c, st) => !st.got)], ['消耗的护盾值高于(\\d+)', m => late((c, st) => st.used > m[1])], ['低于(\\d+)且高于(\\d+)', m => late((c, st) => st.used < m[1] && st.used > m[2])], ['当前护罩值低于(\\d+)', m => live(c => (c.self.eff.cover?.hp || 0) < m[1])],
    ['对手任意(\\d)项技能PP低于(\\d+)点', m => live(c => P.movesOf(c.foe.pet).filter(x => x.pp < m[2]).length >= m[1])], ['(?:自身)?未受到(?:攻击)?伤害', () => live(c => !c.self.taken)],
    ['(自身|对手)?每损失(\\d+)点体力', m => live(() => true, { per: c => { const s = at(c, m[1]); return Math.floor((max(s) - s.pet.hp) / m[2]); } })], ['自身速度能力每提升(\\d)段', m => live(() => true, { per: c => Math.floor(Math.max(0, c.self.stages[4]) / m[1]) })], ['己方场下每死亡1只精灵', () => live(() => true, { per: c => c.self.pets.filter(p => p.hp <= 0).length })], ['双方当前每损失(\\d+)点技能PP', m => live(() => true, { per: c => Math.floor((spent(c.self) + spent(c.foe)) / m[1]) })],
    ['对手免疫百分比伤害', () => live(c => !!c.foe.rules.noPercent)],
    [`${WHO}每?(?:处于|有)(\\d)种(能力提升|能力下降|异常)状态`, m => live(c => true, { per: c => Math.floor(COUNT[m[3]](at(c, m[1])) / m[2]) })], [`${WHO}每(?:处于|有)(\\d)级(能力提升|能力下降)(?:状态)?`, m => live(c => true, { per: c => Math.floor(sum(at(c, m[1]), m[3] === '能力提升' ? 1 : -1) / m[2]) })],
    [`自身每损失${N}%的?(?:最大)?体力`, m => live(c => true, { per: c => Math.floor((max(c.self) - c.self.pet.hp) * 100 / max(c.self) / m[1]) })],
  ].map(([t, f]) => [head(t), f]);

  /* —— 数量：“自身最大体力的 1/3”“自身特攻与速度总和 20%”“造成伤害的 50%” —— */
  const VALUE = { 护盾值: s => s.eff.shield?.hp || 0, 护罩值: s => s.eff.cover?.hp || 0, 双攻: s => s.stats[1] + s.stats[3], 最大体力: max, 当前体力: s => s.pet.hp, 已损失体力: s => max(s) - s.pet.hp, 双防: s => s.stats[2] + s.stats[4], 攻击: s => s.stats[1], 防御: s => s.stats[2], 特攻: s => s.stats[3], 特防: s => s.stats[4], 速度: s => s.stats[5] };
  /** 返回 { n 百分数, f(c) 基数 }。 */
  function amount(text, who = '自身') {
    let m = text.match(/^(自身|对手)?(\d+)\/(\d+)的?(最大体力|当前体力)$/); if (m) return { n: 100 * m[2] / m[3], f: c => VALUE[m[4]](at(c, m[1] || who)) };
    m = text.match(/^(.*?)(?:的)?(?:(\d+)\/(\d+)|(\d+(?:\.\d+)?)%)(?:的体力)?$/); if (!m) return null; const n = m[4] ? +m[4] : 100 * m[2] / m[3], base = m[1].replace(/(总和|之和|的和)$/, ''); if (!isFinite(n)) return null;
    if (/^(对对手)?(所)?造成的?(攻击)?伤害$/.test(base)) return { n, f: c => c.damage, late: true }; if (/^(自身|对手)$/.test(base)) return { n, f: c => max(at(c, base)) };
    let owner = who; const parts = []; for (const p of base.split(/[与和、]/)) { const x = p.match(/^(自身|对手)?的?(最大体力|当前体力|已损失体力|当前护盾值|当前护罩值|护盾值|护罩值|双防|双攻|攻击|防御|特攻|特防|速度)值?$/); if (x) x[2] = x[2].replace(/^当前护/, '护'); if (!x) return null; owner = x[1] || owner; parts.push([owner, VALUE[x[2]]]); }
    return { n, f: c => parts.reduce((s, [o, v]) => s + v(at(c, o)), 0) };
  }
  const of = (a, c, n) => a.f(c) * n / 100;

  /* —— 当场执行的动作 —— */
  const after = (act, extra) => ({ act, at: 'after', ...extra }), power = (act, extra) => ({ act, at: 'power', ...extra }), both = (act, extra) => ({ act, at: 'both', ...extra });
  const keep = (s, k) => { const v = s.stages.map(x => k > 0 ? Math.max(0, x) : Math.min(0, x)); return v; };
  const give = (b, s, a, k = 1) => { const old = [...s.stages]; a.forEach((n, i) => { if (n) b.shift(s, i, n * k); }); return s.stages.some((v, i) => v !== old[i]); };
  /** 附加伤害，记下实际扣掉的体力，供“等量”使用。 */
  const hurt = (c, st, n, percent) => { st.want = Math.floor(n); st.got = c.b.direct(c.foe, n, percent); return st.got > 0; };
  const drainOf = m => { const flat = m.match(new RegExp(`^(?:对手)?${N}点(?:固定)?体力$`)); if (flat) return after((c, n, st) => { const ok = hurt(c, st, n); c.b.heal(c.self, st.got); return ok; }, { n: +flat[1] }); const range = m.match(/^(?:对手)?(\d+)-(\d+)点体力$/); if (range) return after((c, n, st) => { const ok = hurt(c, st, c.b.between(+range[1], +range[2]) * n); c.b.heal(c.self, st.got); return ok; }, { n: 1 }); const a = amount(m, '对手'); return a && after((c, n, st) => { const ok = hurt(c, st, of(a, c, n), true); c.b.heal(c.self, st.got); return ok; }, { n: a.n, calc: (c, n) => of(a, c, n) }); };
  const stagesOf = t => { const out = [0, 0, 0, 0, 0, 0]; for (const p of t.split('、')) { const m = p.match(/^(全属性|攻击|防御|特攻|特防|速度|命中)([+-]\d+)$/); if (!m) return null; if (m[1] === '全属性') out.forEach((_, i) => { out[i] += +m[2]; }); else out[STAT[m[1]]] += +m[2]; } return out; };
  const WIPE = { 能力提升状态: (b, s) => dispel(b, s) > 0, 能力提升: (b, s) => dispel(b, s) > 0, 回合类效果: (b, s) => clear(s) > 0 };
  const ACTIONS = [
    /* 改这一击 */
    ['(?:自身)?(?:攻击时)?(?:此技能)?(?:造成的?)?(?:攻击)?伤害提升' + N + '%', m => power((c, n) => { c.mult *= 1 + n / 100; }, { n: +m[1] })], ['(?:自身)?(?:造成的?)?(?:攻击)?伤害翻倍', () => power((c, n) => { c.mult *= n; }, { n: 2, solo: true })], [`(?:造成的?)?(?:攻击)?伤害为${N}倍|造成${N}倍伤害`, m => power((c, n) => { c.mult *= n; }, { n: +(m[1] || m[2]), solo: true })],
    [`(?:此|本次)?(?:技能|攻击)?威力提升${N}%`, m => power((c, n) => { c.power *= 1 + n / 100; }, { n: +m[1] })], [`(?:此|本次)?(?:技能|攻击)?威力提升${N}点?`, m => power((c, n) => { c.power += n; }, { n: +m[1] })], [`(?:此|本次)?(?:技能|攻击)?威力翻倍`, () => power(c => { c.power *= 2; })],
    ['(?:必定)?打出致命一击', () => power(c => { c.sureCrit = true; })], ['攻击时造成的伤害不会出现微弱', () => power(c => { c.plain = true; })], ['无视(?:攻击)?免疫效果', () => power(c => { c.noWard = true; })], ['无视(?:对手)?护盾效果', () => power(c => { c.noShield = true; })], ['无视对手能力提升状态', () => power(c => { c.pierce = true; return raised(c.foe) > 0; }, { verb: '无视' })], ['无视自身能力下降状态', () => power(c => { c.steady = true; })],
    ['克制倍数取自身对对手、对手对自身克制倍数中的最大值', () => power(c => { c.bestRate = true; })], ['无视伤害限制效果', () => power(c => { c.noCap = true; })], ['攻击时将对手的能力提升状态视为相应的能力下降状态', () => power(c => { c.invert = true; })], [`(?:攻击时)?(?:忽略|无视)对手(?:${N}%的(?:防御|双防)值?|双防值?的${N}%)`, m => power((c, n) => { c.soft = n; }, { n: +(m[1] || m[2]) })], ['将对手攻击和特攻中最高的能力值作为自身的能力值进行攻击', () => power(c => { c.borrow = true; })],
    [`(?:技能)?连击数\\+(\\d)`, m => power((c, n) => { c.times += n; }, { n: +m[1] })], ['1回合做(\\d+)-(\\d+)次攻击', m => power(c => { c.times = c.b.between(+m[1], +m[2]); })],
    ['(?:自身)?(?:此)?(?:所有|攻击)?(?:技能)?先制\\+' + N, m => ({ at: 'prio', n: +m[1] })],
    /* 伤害、吸取、回复 */
    [`附加${N}点(?:固定)?伤害`, m => after((c, n, st) => hurt(c, st, n), { n: +m[1] })], [`附加(\\d+)-(\\d+)点固定伤害`, m => after((c, n, st) => hurt(c, st, c.b.between(+m[1], +m[2]) * n), { n: 1 })], [`附加(.+?)的?${N}%的?真实伤害`, m => { const a = amount(m[1] + m[2] + '%'); return a && after((c, n) => c.b.lose(c.foe, of(a, c, n)), { n: a.n }); }], ['附加自身(防御|攻击|特攻|特防|速度)值的?固定伤害', m => after((c, n, st) => hurt(c, st, VALUE[m[1]](c.self)))], ['恢复自身全部体力并造成等量固定伤害', () => after((c, n, st) => { c.b.heal(c.self, max(c.self)); hurt(c, st, max(c.self)); })],
    [`将对手所处的${ILL}(?:状态)?转化为${ILL}`, m => both(c => { const i = STATUS[m[1]]; if (!(c.foe.status[i] > 0)) return false; c.foe.status[i] = 0; return ill(c, c.foe, STATUS[m[2]]); })], ['复制对手能力提升状态', () => both(c => { const up = keep(c.foe, 1); if (!raised(c.foe)) return false; give(c.b, c.self, up); }, { verb: '复制' })],
    ['(?:令|使)?(?:对手)?(?:随机)?(?:附加|进入|陷入)(?:随机)?(\\d)种(弱化类|非限制类)异常状态', m => both(c => plague(c.b, c.foe, m[2] === '弱化类' ? kit.WEAK : SIX, +m[1]) > 0)], ['(?:造成伤害前)?随机吸取对手(\\d)项(?:能力值|属性)-(\\d)', m => both(c => { for (const i of kit.pick(c.b, [0, 1, 2, 3, 4, 5], +m[1])) { c.b.shift(c.foe, i, -m[2]); c.b.shift(c.self, i, +m[2]); } })],
    [`附加${N}点真实伤害`, m => after((c, n) => c.b.lose(c.foe, n), { n: +m[1] })],
    [`附加(双方|对手|自身)能力(提升|下降)等级总和[X×x]${N}的固定伤害`, m => after((c, n, st) => hurt(c, st, n * (m[1] === '双方' ? [c.self, c.foe] : [at(c, m[1])]).reduce((s, x) => s + sum(x, m[2] === '提升' ? 1 : -1), 0)), { n: +m[3] })],
    ['附加等量的?真实伤害', () => after((c, n, st) => { c.b.lose(c.foe, st.want || 0); })], ['附加恢复体力等量的?百分比伤害', () => after((c, n, st) => hurt(c, st, st.healed || 0, true))], ['附加自身当前护盾值等量的?固定伤害', () => after((c, n, st) => hurt(c, st, c.self.eff.shield?.hp || 0))], ['附加消除护盾、护罩值总和(\\d+)%的?百分比伤害', m => after((c, n, st) => hurt(c, st, (st.wiped || 0) * n / 100, true), { n: +m[1] })],
    ['附加消除总段数乘以(\\d+)的?固定伤害', m => after((c, n, st) => hurt(c, st, (st.count || 0) * n), { n: +m[1] })], ['附加(双方|对手|自身)当前已损失技能PP总和[×xX](\\d+)的?固定伤害', m => after((c, n, st) => hurt(c, st, n * (m[1] === '双方' ? spent(c.self) + spent(c.foe) : spent(at(c, m[1])))), { n: +m[2] })],
    ['消耗自身当前体力的1/(\\d+)并使对手受到等量百分比伤害', m => after((c, n, st) => { const v = Math.floor(c.self.pet.hp / m[1]); c.b.lose(c.self, v); return hurt(c, st, v, true); })], ['恢复己方所有不在场精灵(\\d+)点体力', m => after((c, n) => { for (const p of c.self.pets) if (p !== c.self.pet && p.hp > 0) p.hp = Math.min(P.statsOf(p)[0], p.hp + n); }, { n: +m[1] })],
    ['附加(.+?)的?(?:百分比)?伤害(并恢复(?:自身)?等量的?体力)?', m => { const a = amount(m[1], '自身'); return a && after((c, n, st) => { const v = of(a, c, n), ok = hurt(c, st, v, true); if (m[2]) c.b.heal(c.self, v); return ok; }, { n: a.n }); }],
    ['吸取(.+?)(并(?:为自身附加|获得)等量的?护盾)?', m => { const a = drainOf(m[1]); if (!a || !m[2]) return a; const { act } = a; return { ...a, act: (c, n, st) => { const ok = act(c, n, st); if (st.got) shield(c.self, st.got); return ok; } }; }],
    ['(?:回合结束时)?(?:直接)?减少(对手.+)', m => { const a = amount(m[1], '对手'); return a && after((c, n, st) => hurt(c, st, of(a, c, n), true), { n: a.n }); }],
    ['恢复(?:自身)?等量的?体力', () => after((c, n, st) => { c.b.heal(c.self, st.got || 0); })], ['恢复(?:自身)?(?:的)?全部体力', () => after(c => { c.b.heal(c.self, max(c.self)); })], ['恢复(?:自身)?全部体力[和且并](?:恢复)?(?:自身)?所有技能PP', () => after(c => { c.b.heal(c.self, max(c.self)); fillPp(c.self); })],
    [`(?:自身)?恢复(?:自身)?${N}点体力`, m => after((c, n) => { c.b.heal(c.self, n); }, { n: +m[1] })], [`恢复(?:自身)?${N}%的?体力`, m => after((c, n) => { c.b.heal(c.self, max(c.self) * n / 100); }, { n: +m[1] })],
    ['((?:对对手)?造成的?(?:攻击)?伤害的?[\\d/.]+%?)(?:都将)?恢复(?:自身)?(?:的)?体力', m => { const a = amount(m[1]); return a && after((c, n, st) => { c.b.heal(c.self, st.healed = of(a, c, n)); }, { n: a.n }); }], ['每次攻击造成的伤害都将恢复自身体力', () => after(c => { c.b.heal(c.self, c.damage); })],
    ['恢复(?!自身所有|所有)(.+?)(并(?:给对手)?造成等量的?百分比伤害)?', m => { const a = amount(m[1]); return a && after((c, n, st) => { const v = st.healed = of(a, c, n); c.b.heal(c.self, v); if (m[2]) hurt(c, st, v, true); }, { n: a.n }); }],
    ['消耗自身全部体力', () => after(c => c.b.lose(c.self, c.self.pet.hp))], ['秒杀对手', () => after(c => slay(c.b, c.foe))],
    ['与对手互换(?:当前)?体力', () => after(c => { const a = c.self.pet.hp, d = c.foe.pet.hp; if (!alive(c.self) || !alive(c.foe) || c.foe.rules.noEqualize) return false; c.self.pet.hp = Math.min(max(c.self), d); c.foe.pet.hp = Math.min(max(c.foe), a); })],
    ['消耗自身所有(护盾|护罩)值?并?(?:附加|造成)等量固定伤害', m => after((c, n, st) => { const k = m[1] === '护盾' ? 'shield' : 'cover', v = c.self.eff[k]?.hp || 0; delete c.self.eff[k]; st.used = v; return v > 0 && hurt(c, st, v * n); }, { n: 1 })],
    /* 异常 */
    [`(?:令|使)?(对手|自身)?(?:进入|陷入)?${ILL}(?:状态)?(?:(\\d)回合)?`, m => both(c => ill(c, at(c, m[1] || '对手'), STATUS[m[2]], m[3] && +m[3]))],
    [`(?:令|使|为)?双方(?:同时)?(?:附加)?(?:(\\d)回合的?)?${ILL}(?:(\\d)回合)?`, m => both(c => [c.foe, c.self].map(s => ill(c, s, STATUS[m[2]], +(m[1] || m[3]) || undefined)).some(Boolean))], [`为自身附加(\\d)回合的?${ILL}`, m => both(c => ill(c, c.self, STATUS[m[2]], +m[1]))],
    ['(?:令|使)?(?:对手)?(?:随机)?(?:附加|进入|陷入)(?:随机)?(\\d)种异常状态', m => both(c => plague(c.b, c.foe, SIX, +m[1]) > 0)],
    ['(?:令|使)?(?:对手)?(?:随机)?(?:附加|进入|陷入)([^，]+?)中的?(?:随机)?(\\d)种(?:异常状态)?', m => { const pool = m[1].split('、').map(x => STATUS[x]); return pool.every(x => x !== undefined) && both(c => plague(c.b, c.foe, pool, +m[2]) > 0); }],
    ['解除(自身|双方)(?:当前)?(?:所处的?)?(?:所有|全部)?异常状态', m => both(c => (m[1] === '双方' ? [c.self, c.foe] : [c.self]).map(s => { const had = illness(s) > 0; s.status.fill(0); return had; }).some(Boolean), { verb: '解除' })],
    /* 能力等级 */
    ['(?:令|使)?(自身|对手)?((?:全属性|攻击|防御|特攻|特防|速度|命中)[+-]\\d+(?:、(?:攻击|防御|特攻|特防|速度|命中)[+-]\\d+)*)', m => { const a = stagesOf(m[2]); return a && (m[1] || a.every(n => n >= 0)) && both((c, n) => give(c.b, at(c, m[1]), a, n), { n: 1 }); }],
    ['(?:随机)?(?:令|使)?(自身|对手)?(?:随机)?(\\d)项(?:能力值?|属性)?([+-]\\d+)', m => m[0].includes('随机') && (m[1] || +m[3] > 0) && both((c, n) => kit.some(c.b, at(c, m[1]), +m[2], m[3] * n), { n: 1 })],
    ['将对手的能力提升效果转移到自身身上', () => after(c => { const up = keep(c.foe, 1); c.foe.stages = keep(c.foe, -1); give(c.b, c.self, up); })], ['附加自身能力提升状态的能力下降状态', () => both(c => { const up = keep(c.self, 1); give(c.b, c.foe, up, -1); return up.some(Boolean); })],
    ['将自身能力等级返回至上一回合结束时', () => both(c => { if (!c.self.past) return false; c.self.stages = [...c.self.past]; })],
    ['消除双方能力提升(?:状态)?(?:、|及|和)(?:能力)?下降状态', () => both((c, n, st) => { st.count = 0; for (const s of [c.self, c.foe]) { st.count += sum(s, 1) + sum(s, -1); if (!s.eff.firm) s.stages = keep(s, -1); s.stages = keep(s, 1).map(v => s.eff.firm ? v : 0); } return st.count > 0; }, { verb: '消除' })],
    ['(?:使|将)?(?:自身)?(?:所处的)?能力提升(?:状态|等级)翻倍', () => both(c => { const up = keep(c.self, 1); give(c.b, c.self, up); return up.some(Boolean); })],
    ['消除(对手|双方)(能力提升状态|能力提升|回合类效果)(?:(?:和|、|并消除|及)(?:对手)?(能力提升状态|能力提升|回合类效果))?', m => both(c => { let ok = false; for (const s of m[1] === '双方' ? [c.self, c.foe] : [c.foe]) for (const k of [m[2], m[3]]) if (k && WIPE[k](c.b, s)) ok = true; return ok; }, { verb: '消除' })],
    ['消除对手(?:所有)?护盾(?:、|和)护罩(?:效果)?', () => both((c, n, st) => { const ok = !!(c.foe.eff.shield || c.foe.eff.cover); st.wiped = (c.foe.eff.shield?.hp || 0) + (c.foe.eff.cover?.hp || 0); delete c.foe.eff.shield; delete c.foe.eff.cover; return ok; }, { verb: '消除' })],
    ['(双倍)?吸取对手能力提升(?:状态)?', m => both((c, n, st) => { st.up = keep(c.foe, 1); return !!steal(c, m[1] ? 2 : 1); }, { verb: '吸取' })],
    ['(双倍)?反转对手能力提升(?:状态)?', m => both((c, n, st) => { st.up = keep(c.foe, 1); if (!raised(c.foe) || c.foe.rules.noDrop || c.foe.eff.firm) return false; c.foe.stages = c.foe.stages.map(v => v > 0 ? Math.max(-6, m[1] ? -2 * v : -v) : v); }, { verb: '反转' })], ['自身附加相同的能力提升(?:状态)?', () => both((c, n, st) => { give(c.b, c.self, st.up || []); })],
    ['(双倍)?反转自身能力下降(?:状态)?', m => both(c => { if (!lowered(c.self) || c.self.eff.stuck) return false; c.self.stages = c.self.stages.map(v => v < 0 ? Math.min(6, m[1] ? -2 * v : -v) : v); }, { verb: '反转' })],
    ['将自身能力下降状态(双倍)?反馈给对手', m => both(c => { const down = keep(c.self, -1); if (!lowered(c.self)) return false; c.self.stages = keep(c.self, 1); give(c.b, c.foe, down, m[1] ? 2 : 1); }, { verb: '反馈' })],
    ['解除自身(?:所处的)?(?:所有)?能力下降(?:状态)?', () => both(c => { if (!lowered(c.self) || c.self.eff.stuck) return false; c.self.stages = keep(c.self, 1); }, { verb: '解除' })],
    /* 技能次数 */
    ['(?:令|使)?对手随机(\\d)(?:个|项)技能的?PP归零', m => both(c => { emptyPp(c.b, c.foe, +m[1]); })], ['(?:令|使|将)?对手所有技能的?PP(?:归零|降为0)', () => both(c => { drainPp(c.foe, 99); })], ['(?:令|使|降低)?对手所有技能(?:PP-(\\d+)|(\\d+)点PP)', m => both((c, n) => { drainPp(c.foe, n); }, { n: +(m[1] || m[2]) })],
    ['恢复(?:自身)?所有技能(?:(\\d+)点)?PP', m => both(c => { fillPp(c.self, m[1] && +m[1]); })],
    /* 护盾、护罩 */
    [`(?:为)?(?:自身)?(?:附加|获得)${N}点的?护(盾|罩)`, m => both((c, n) => { if (m[2] === '盾') shield(c.self, n); else c.self.eff.cover = { hp: Math.max(n, c.self.eff.cover?.hp || 0) }; }, { n: +m[1] })],
  ].map(([t, f]) => [re(t), f]);
  function ill(c, s, i, turns) { const ok = c.b.inflict(s, i, turns); if (ok && i === S.LEECHED) c.b.other(s).status[S.LEECHING] = s.status[i]; return ok; }

  /* —— 持续效果：先取出“下 N 回合 / N 回合内 / 下 N 次”，再认剩下的话。on 是按次数算时扣次数的时机 —— */
  const SPAN = /下(\d+)回合(?:内)?|下(\d+)次|(下回合)|下次|(当回合)(?:内)?|(\d+)回合(?:内)?/;
  const PRE = { begin: 1, enter: 1 }, next = (c, n) => c.fresh || PRE[c.b.phase] ? n : n + 1, during = (c, n) => PRE[c.b.phase] ? n : c.b.phase === 'round' ? n + 1 : c.first ? n : next(c, n);
  /** 正在认魂印的说明（soul-text.cjs）：没有“算伤害前”这一步，没写回合数的数值按当回合算。 */
  let soul = false;
  const FOE = '对手', SELF = '自身', TIMED = [
    ['对手(?:使用的?)?(攻击|属性)技能无效', m => [FOE, m[1] === '攻击' ? { noAttack: 100, on: 'attack' } : { mute: 100 }]], ['对手无法主动切换精灵', () => [FOE, {}, 'rooted']], ['自身回合类效果无法被消除', () => [SELF, {}, 'locked']], ['对手必定打出致命一击', () => [FOE, { sure: true, on: 'attack' }]], ['对手受到其他技能的伤害翻倍', () => [FOE, { take: (m, id, e) => id === e.not ? 1 : 2, other: true }]], ['(?:自身)?属性技能先制\\+(\\d)', m => [SELF, { prio: +m[1], statusOnly: true, on: 'skill' }]],
    ['对手(?:使用的)?技能无效', () => [FOE, { noAttack: 100, mute: 100, on: 'skill' }]], [`${N}%(?:令|使)?对手使用的技能无效`, m => [FOE, { noAttack: +m[1], mute: +m[1] }]], ['对手先制效果无效', () => [FOE, { noPrio: true, on: 'skill' }]], ['对手(?:的)?能力下降状态无法被解除或反转|对手无法解除、反转自身能力下降状态', () => [FOE, {}, 'stuck']],
    ['对手无法通过(?:自身)?技能恢复(?:自身)?体力', () => [FOE, {}, 'noHeal']], [`对手(?:自身技能|恢复体力时)?(?:体力)?恢复效果减少${N}%`, m => [FOE, { part: +m[1] }, 'healCut']],
    ['对手(?:所有|攻击)?(?:技能)?先制-' + N, m => [FOE, { prio: -m[1], on: 'skill' }]], [`对手受到的?(?:攻击)?伤害(?:翻倍|提升${N}%)`, m => [FOE, { take: () => m[1] ? 1 + m[1] / 100 : 2, on: 'hit' }]], [`对手造成的?(?:攻击)?伤害减少${N}%`, m => [FOE, { boost: 1 - m[1] / 100, on: 'attack' }]],
    ['自身(?:的)?能力提升状态无法被消除或吸取', () => [SELF, {}, 'firm']], ['其[它他]攻击(?:技能)?必定(?:打出)?致命一击', () => [SELF, { sure: true, on: 'attack', other: true }]], [`(?:自身)?(?:使用)?攻击(?:技能)?(?:忽略|无视)对手双防值?的${N}%`, m => [SELF, { pierce: +m[1], on: 'attack' }]],
    [`(?:自身)?免疫低于${N}的?攻击伤害`, m => [SELF, { floor: +m[1] }]], ['可以抵挡对手的?攻击伤害|对手无法造成攻击伤害', () => [SELF, { ward: 100, on: 'hit' }]], [`(?:自身)?受到的?(?:攻击)?伤害不高于${N}点?`, m => [SELF, { cap: +m[1] }]],
    ['(?:每回合)?对对手造成的?伤害的1/(\\d+)恢复自身体力', m => [SELF, { struck: (b, s, o, x) => b.heal(s, x.value / m[1]) }]],
    ['(?:自身)?(?:使用)?(?:所有)?(?:直接)?(攻击)?(?:技能)?先制\\+' + N, m => [SELF, { prio: +m[2], attackOnly: !!m[1], on: m[1] ? 'attack' : 'skill' }]], ['(?:自身)?必定先出手', () => [SELF, { prio: 100, on: 'skill' }]],
    ['(?:自身)?的?(?:使用)?(?:所有)?(?:攻击)?(?:技能)?必定(?:打出)?致命一击', () => [SELF, { sure: true, on: 'attack' }]], [`(?:自身)?(?:使用)?(?:的)?(?:攻击)?(?:技能)?(?:造成的?)?(?:攻击)?伤害(?:翻倍|提升${N}%)`, m => [SELF, { boost: m[1] ? 1 + m[1] / 100 : 2, on: 'attack' }]],
    [`(?:自身)?(?:使用)?(?:所有)?(?:攻击)?(?:技能)?(?:附加|附带)${N}点固定伤害`, m => [SELF, { flat: +m[1], on: 'attack' }]],
    ['(?:自身)?免疫(并反弹)?(?:所有)?(?:受到的)?(?:所有)?异常状态', m => [SELF, { bounce: !!m[1] }, 'noStatus']], ['(?:自身)?免疫(?:受到的)?能力下降(?:状态|效果)?', () => [SELF, {}, 'noDrop']],
    ['(?:自身)?(?:免疫|躲避)(?:受到的)?(?:所有)?(?:对手的?)?攻击(?:技能)?(?:伤害)?', () => [SELF, { ward: 100, on: 'hit' }]], ['(?:自身)?闪避对手的?(?:所有)?攻击(?:技能)?', () => [SELF, { dodge: 100 }]], [`(?:自身)?${N}%闪避对手的?攻击`, m => [SELF, { dodge: +m[1] }]],
    [`(?:自身)?(?:每回合)?(?:所)?受到?的?(?:攻击)?伤害(?:减少|降低)${N}%`, m => [SELF, { take: () => 1 - m[1] / 100, on: 'hit' }]], [`(?:自身)?(?:每回合)?(?:所)?受到?的?(?:攻击)?伤害(?:减少|降低)${N}点?`, m => [SELF, { minus: +m[1] }]],
    ['(?:自身)?受到的?(?:攻击)?伤害转化为自身体力', () => [SELF, { convert: true, on: 'hit' }]], [`(?:自身)?反弹(?:对手)?(?:受到|造成)的?伤害的?(?:1/(\\d+)|${N}%)`, m => [SELF, { hurt: (b, s, o, x) => b.direct(o, x.value * (m[1] ? 1 / m[1] : m[2] / 100)) }]],
    [`(?:自身)?攻击(?:技能)?有?${N}%的?(?:概率)?(?:令|使)对手${ILL}`, m => [SELF, { struck: (b, s, o) => { if (b.roll(+m[1])) b.inflict(o, STATUS[m[2]]); }, on: 'attack' }]],
    ['(?:自身)?(?:攻击)?(?:技能)?无视对手能力提升状态', () => [SELF, {}, 'breach']], ['对手(?:的)?能力提升状态无法(?:产生|生效)', () => [FOE, {}, 'e156']],
  ].map(([t, f]) => [re('(?:令|使)?(?:' + t + ')'), f]);
  let serial = 0;
  const W = require('./effect-words.cjs')({ P, S, kit, T: { STATUS, ILL, N, WHO, at, amount, of, hurt, stagesOf, give, keep, sum, ill, alive, live, late, after, power, both, FOE, SELF, spent } });
  Object.assign(REWORD, W.REWORD); SAME.push(...W.SAME); CONDS.push(...W.CONDS); ACTIONS.push(...W.ACTIONS); TIMED.push(...W.TIMED);
  /** effect-words.cjs 里的触发时机。按次数算的，触发一次扣一次。 */
  function trigger(rest, n, uses, ahead, key) {
    const soulful = soul; for (const h of W.HOOKS) {
      const m = rest.match(h.r), go = m && inner(m.at(-1)); if (!go) continue;
      return { at: 'after', sure: true, act: c => {
        let left = uses; const call = function (b, s, o, x) { if (!h.f(x || {}, s, o, m)) return; go(b, s, o, x); if (uses && --left <= 0) delete s.eff[key]; };
        c.self.eff[key] = { [h.name]: call, since: h.mine && (uses || ahead || h.name !== 'used') || h.name === 'round' && ahead ? c.b.round : undefined, ...(uses ? {} : { turns: soulful ? during(c, n) : h.name === 'round' || h.name === 'used' ? ahead ? next(c, n) : n : h.mine || ahead ? next(c, n) : during(c, n) }) };
      } };
    }
    return null;
  }
  /** 认“条件 + 持续数值”：条件不成立时数值不算。 */
  function guarded(rest) {
    for (const [r, f] of CONDS) {
      const m = rest.replace(/^若/, '').match(r); if (!m) continue; const x = f(m); if (!x || x.per || x.late || x.tries || x.prev || x.invalid) continue; const tail = rest.replace(/^若/, '').slice(m[0].length).replace(/^(时|则|，)+/, '');
      for (const [t, g] of TIMED) { const k = tail.match(t), made = k && g(k); if (!made || made[2]) continue; const [who, entry] = made; return [who, { on: entry.on, prioBy: undefined, live: Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'on')), when: (b, s, o) => who === SELF ? x.f({ b, self: s, foe: o, first: s.first }, {}) : x.f({ b, self: o, foe: s, first: o.first }, {}) }]; }
    }
    return null;
  }
  /** 持续效果里触发的那句话，单独当一段说明来认；返回钩子函数。 */
  function inner(text, phase = null) {
    const old = soul.phase, top = soul && phase !== null; if (soul) soul.phase = phase === 'early'; let steps; try { ({ steps } = parse(text)); } finally { if (soul) soul.phase = old; }
    const snaps = steps ? steps.flatMap(s => s.conds.filter(x => x.snap)) : []; if (soul && snaps.length && !top) return null;
    const go = steps && schedule(steps) && steps.every(s => s.phase === 'after') && ((b, s, o, x) => run(steps, 'after', { b, self: s, foe: o, first: s.first, damage: x?.value || 0, wasCrit: !!x?.crit, m: x?.m, streak: 0, id: 0 }, {})); if (go && soul) Object.assign(go, { steps, snaps, tags: steps.map(s => s.tag) }); return go;
  }
  /** “N 回合内使用技能则……”“对手使用属性技能则……”“造成伤害高于 X 则……”“下次击败对手后……”。 */
  function hookOf(rest, n, uses, now, ahead, key) {
    if (now && !soul) return null; const none = () => null; let m, hook, name, on, kind; const make = f => (b, s, o, x) => { if (f(x, s, o)) hook(b, s, o, x); }, uid = { 攻击: x => x.m.category !== 4, 属性: x => x.m.category === 4 };
    if (m = rest.match(/^(?:自身)?(?:若)?(?:每回合|每次)?使用(攻击|属性)?技能(?:命中)?(?:时|后)?(?:则)?(.+)$/)) { if (/^(必定|先制|伤害|造成的|附加\d+点固定伤害$|附带)/.test(m[2])) return null; [, kind] = m; hook = inner(m[2]); name = 'used'; on = kind === '攻击' ? 'attack' : 'skill'; } else if (m = rest.match(/^(?:自身)?(?:攻击)?技能(附加.+百分比伤害.*)$/)) { hook = inner(m[1]); name = 'used'; if (/^(自身)?攻击/.test(rest)) kind = on = '攻击'; else on = 'skill'; }
    else if (m = rest.match(/^若?对手使用(攻击|属性)?技能(?:时|后)?(?:则)?(.+)$/)) { [, kind] = m; hook = inner(m[2]); name = 'foeUsed'; } else if (m = rest.match(/^若?造成的?(?:攻击)?伤害高于(\d+)(?:则)?(.+)$/)) { const min = +m[1], go = inner(m[2]); hook = go && ((b, s, o, x) => { if (x.value > min) go(b, s, o, x); }); name = 'struck'; }
    else if (m = rest.match(/^击败对手(?:后|时|则)*(.+)$/)) { const go = inner(m[1]); if (!go || !uses) return none(); return { at: 'after', sure: true, act: c => { let left = uses; const e = c.self.eff[key] = { since: c.b.round, struck: (b, s, o, x) => { if (alive(o)) return; go(b, s, o, x); if (--left <= 0) delete s.eff[key]; } }; return !!e; } }; }
    else if (m = rest.match(/^若?自身回合类效果被消除(?:时)?(?:则)?(.+)$/)) { const go = inner(m[1]); return !go || uses ? null : { at: 'after', sure: true, act: c => { c.self.eff[key] = { turns: during(c, n), cleared: s => go(c.b, s, c.b.other(s)) }; } }; }
    else if (m = rest.match(/^若?自身能力提升状态被消除或吸取(?:时)?(?:则)?(.+)$/)) { hook = inner(m[1]); name = 'dispelled'; } if (!hook) return null;
    const soulful = soul, go = kind ? make(uid[kind]) : hook, self = name === 'used' || name === 'struck'; if (uses && !self) return null;
    return { at: 'after', sure: true, act: c => { c.self.eff[key] = { [name]: go, since: self && (uses || ahead) ? c.b.round : undefined, ...(uses ? { uses, on: on === '攻击' ? 'attack' : on || 'attack' } : { turns: soulful ? during(c, n) : name === 'used' && !ahead ? n : self || ahead ? next(c, n) : during(c, n) }) }; } };
  }
  /** 回合开始时说的“下回合”，等这回合完了才放上去。 */
  function lasting(text) { const out = still(text); if (out && soul?.implied) out.tag ??= 'free:hook'; if (!out || !soul || !/^(?:.*?)下(?:\d+)?回合/.test(text)) return out; const { act } = out; return { ...out, tag: out.tag, act: (c, n) => c.b.phase === 'begin' ? void c.b.deferred.push(() => act(c, n)) : act(c, n) }; }
  function still(text) {
    const soulful = soul;
    const span = text.match(SPAN); if (!span) return null; const uses = +span[2] || (span[0] === '下次' ? 1 : 0), now = !!span[4], ahead = !!(span[1] || span[3]), n = +(span[1] || span[5] || 1), cap = soul && text.match(/最高(\d+)(?:%|点)?$/), rest = tidy(text.replace(SPAN, '').slice(0, cap ? -cap[0].length : undefined)), key = 't' + ++serial;
    const hooked = hookOf(rest, n, uses, now, ahead, key); if (hooked) return hooked;
    const every = rest.match(/^(?:令|使)?每回合(?:结束时|结束后)?(?:都)?(?:则)?(.+)$/);
    if (every && !uses && !now) { const go = inner(every[1]); if (go) return { at: 'after', sure: true, act: c => { c.self.eff[key] = { turns: ahead ? next(c, n) : soulful ? during(c, n) : n, since: ahead ? c.b.round : undefined, round: go }; } }; }
    const cut = rest.match(/^(.+?)，(?:若)?未触发(?:则)?(.+)$/), list = soul ? soul.timed : TIMED, tries = [...list]; if (!list.some(([r]) => r.test(rest))) { const g = !cut && guarded(rest); if (g) tries.push([/^/, () => g]); }
    for (const [r, f] of tries) {
      const m = (cut ? cut[1] : rest).match(r), made = m && f(m); if (!made) continue; const [who, bare, name] = made; let entry = bare;
      if (cut) { const go = inner(cut[2]); if (!(entry.ward || entry.dodge) || !go) continue; entry = { ...entry, foeUsed(b, s, o, x) { if (x.m.category !== 4 && this.saved !== b.turnId) go(b, s, o, x); } }; }
      const num = soul && !name && soul.scalable(entry) ? parseFloat(rest.match(/\d+(?:\.\d+)?(?=[^\d]*$)/)?.[0]) || undefined : undefined, attacking = who === SELF && (entry.sure || entry.boost || entry.critBoost || entry.least || entry.push || entry.noCap || entry.noWard || entry.noShield || entry.invert || entry.freePp || entry.live && (entry.live.boost || entry.live.flat || entry.live.prio) || name === 'sureHit' || entry.flat || entry.prio || entry.struck || name === 'breach');
      if (now && !soul && (attacking || entry.prio || entry.noPrio)) return null;
      const place = (c, s, k = 1) => { s.eff[name || key] = { ...(k === 1 ? entry : soulful.scale(entry, k)), ...(entry.other && { not: c.id }), ...(who === FOE && { bad: true }), ...(uses ? { uses, turns: undefined } : entry.uses ? {} : { turns: now ? during(c, 1) : attacking || ahead ? next(c, n) : during(c, n) }) }; };
      return { at: 'after', sure: !now, n: num, tag: entry.uses ? 'uses' : now ? (text.startsWith('当回合') && soul?.implied ? 'free:' : '') + (attacking ? 'atk' : who === FOE ? 'foe' : entry.dodge ? 'dodge' : 'def') : undefined, lucky: !!(entry.ward || entry.dodge || entry.critOdds || entry.mute || entry.noAttack || entry.boostOdds), act: (c, v) => { const k = Math.min(cap && num ? cap[1] / num : Infinity, num ? v / num : 1); if (now && !soulful && !c.first) return false; if (entry.both && alive(c.foe)) c.foe.eff[entry.both] = { turns: next(c, n), bad: true }; if (who === SELF) place(c, c.self, k); else if (alive(c.foe)) place(c, c.foe, k); else if (now) return false; else c.foe.later.push(f => place({ ...f, fresh: true }, f.foe)); } };
    }
    if (now && !soul) return null; const triggered = trigger(rest, n, uses, ahead, key); if (triggered) return triggered;
    if (/^若/.test(rest) && !uses) { const go = inner(rest); if (go) return { at: 'after', sure: true, act: c => { c.self.eff[key] = { turns: ahead ? next(c, n) : soulful ? during(c, n) : n, since: ahead ? c.b.round : undefined, round: go }; } }; }
    return null;
  }

  /* —— 逐句认 —— */
  const HEIR = /^(?:令|使)?(?:自身|己方|我方)(?:场下)?下(?:1|一)?只(?:出场|出战|登场)?精灵(?:出场|出战|登场)?(?:时|后)?(?:则)?(?:令其|使其)?(.+)$/;
  const LATER = /^(?:令|使)?(?:对手|对方)?下(?:1|一)?只(?:出场|出战|登场)?精灵(?:出场|出战|登场)?(?:时|后)?(?:则)?(?:令其|使其)?(.+)$/, CHANCE = /^有?(\d+(?:\.\d+)?)%的?(?:概率)?(?=令|使|将|对手|自身|双方|打出|造成|伤害|秒杀|附加|消除|威力|随机|恢复|吸取|必定|降低|复制|反转|进入|解除)/;
  function instant(text) {
    let chance; const p = text.match(CHANCE); if (p && !/^\d+%闪避/.test(text)) { chance = +p[1]; text = text.slice(p[0].length); }
    const heir = text.match(HEIR); if (heir) {
      const whole = heir[1].replace(/^前(\d+)回合/, '$1回合内').replace(/^前(\d+)次/, '下$1次').replace(/^首次/, '下1次'), list = split(whole); if (!list || list.some(x => !x.act || x.at === 'power')) return null;
      return { chance, at: 'after', sure: true, act: c => { (c.self.heirs ??= []).push(f => { for (const x of list) if (x.chance === undefined || f.b.roll(x.chance)) x.act(f, x.n, {}); }); } };
    }
    const quit = text.match(/^自身(?:主动切换|主动)下场(?:后|时)(?:则)?(.+)$/); if (quit) { const go = inner(quit[1]), key = 'q' + ++serial; return go && { chance, at: 'after', sure: true, act: c => { c.self.eff[key] = { leave: go }; } }; }
    const later = text.match(LATER); if (later) {
      let t = later[1].replace(/^(\d+%)(?=[^令使对自])/, '$1令对手'); if (!/^(\d+%)?(令|使)?(对手|自身)|^吸取|^随机附加/.test(t)) t = '对手' + t; t = t.replace(/^自身(?=吸取)/, '').replace(/^对手首回合/, '1回合内对手').replace(/吸取其/, '吸取对手').replace(/^对手下回合/, '1回合内对手'); const x = instant(t) || instant(t.replace(/^对手/, '令对手')) || instant(t.replace(/^(对手)((?:\d+)回合内|下\d+(?:回合|次))/, '$2对手')); if (!x || !x.act || x.at === 'power') return null;
      return { chance, at: 'after', act: c => { c.foe.later.push(f => { if (x.chance === undefined || f.b.roll(x.chance)) x.act({ ...f, fresh: true }, x.n, {}); }); } };
    }
    if (soul) { const x = soul.instant(text); if (x) return chance === undefined ? x : x.chance === undefined ? { ...x, chance } : null; }
    for (const [k, [r, f]] of ACTIONS.entries()) { const m = text.match(r), a = m && f(m); if (a && !(soul && ['power', 'prio', 'aim', 'free'].includes(a.at))) return { ...a, chance, kind: k + (m[0].match(/自身|对手|双方/)?.[0] || '') }; }
    let l = lasting(text); if (!l && soul && !SPAN.test(text)) { soul.implied = true; l = lasting('当回合' + text); soul.implied = false; } if (l) return { ...l, chance };
    if (soul && chance === undefined) { const m = text.match(/^(\d+(?:\.\d+)?)%(.+)$/), x = m && instant(m[2]); if (x) return { ...x, chance: +m[1] }; } return soul ? soul.delayed(text) : null;
  }
  /** 改上一步的句子：递增、上限、翻倍。认得出就返回 true。 */
  function modify(text, conds, step) {
    if (!step) return false; if (soul && soul.modify(text, conds, step)) return true; let m = text.match(/^(\d+)%(?:概率)?(?:自身)?(?:强化|弱化)效果翻倍$/); if (m && step.n !== undefined) { const p = +m[1]; (step.scale ??= []).push((c, st, n) => c.b.roll(p) ? n * 2 : n); return true; } m = text.match(/^(?:连续使用)?每次(?:使用|触发)?(概率)?(?:提升|附加|再?附加|递增)(\d+)(?:%|点)?$/); if (m && (m[1] || step.n !== undefined)) { step.grow = { chance: !!m[1], add: +m[2], top: Infinity }; return true; }
    m = text.match(/^最高(?:概率|提升至|为)?(\d+)(?:%|点)?$/); if (m && step.grow) { step.grow.top = +m[1]; return true; }
    if (conds.length === 1 && conds[0].per && step.chance !== undefined && (m = text.match(/^概率提升(\d+)%$/))) { (step.odds ??= []).push((c, st, p) => p + conds[0].per(c) * m[1]); return true; } if (!conds.length || conds.some(x => x.per)) return false; const ok = (c, st) => conds.every(x => x.f(c, st)), isLate = conds.some(x => x.late);
    if (isLate && step.at !== 'after') { if (step.at !== 'both') return false; step.at = 'after'; }
    m = text.match(/^(?:触发)?概率(?:翻倍|提升至(\d+)%|提升(\d+)%)$/) || text.match(/^附加()(\d+)%概率$/); if (m) { if (step.chance === undefined) return false; (step.odds ??= []).push((c, st, p) => !ok(c, st) ? p : m[1] ? +m[1] : m[2] ? p + +m[2] : p * 2); return true; }
    m = text.match(/^(?:自身)?(?:体力)?(?:直接)?(?:回满|恢复全部体力|恢复自身全部体力)$/); if (m && step.n !== undefined && !step.solo && step.at === 'after') { (step.scale ??= []).push((c, st, n) => ok(c, st) ? 1e6 : n); return true; }
    m = text.match(/^(?:效果|吸取效果|恢复效果)?(?:变为|提升至|转变为)(\d+)\/(\d+)$/); if (m && step.n !== undefined && !step.solo) { const v = 100 * m[1] / m[2]; (step.scale ??= []).push((c, st, n) => ok(c, st) ? v : n); return true; }
    m = text.match(/^(?:附加)?(?:恢复体力时|吸取体力时)?(?:自身)?(?:强化|弱化|提升|吸取|恢复|固伤|造成的固定伤害|固定伤害|百分比伤害)?(?:的)?(?:附加)?(?:效果)?(?:和百分比伤害)?(?:翻倍|提升至(\d+)%?)$/); if (m && step.n !== undefined && !step.solo && step.at !== 'prio') { (step.scale ??= []).push((c, st, n) => !ok(c, st) ? n : m[1] ? +m[1] : n * 2); return true; }
    return false;
  }
  function split(text) {
    const a = instant(text); if (a) return [a];
    for (const m of text.matchAll(/并且|并|且|同时|以及/g)) { const x = instant(text.slice(0, m.index)), right = text.slice(m.index + m[0].length); let y = x && split(right); if (!y) continue;
      // “下 2 回合甲且先制+1”：后半句没写回合数的数值，跟前半句同一段时间；给己方下只精灵的不能拆出来
      if (HEIR.test(text.slice(0, m.index)) && !HEIR.test(right)) return null;
      if (/^(?:prio|aim|free|power)$/.test(y[0].at) && SPAN.test(text.slice(0, m.index)) && !SPAN.test(right)) { const z = lasting(text.slice(0, m.index).match(SPAN)[0] + right); if (!z) return null; y = [z]; }
      if (soul && SPAN.test(text.slice(0, m.index)) && !SPAN.test(right)) { const z = lasting(text.slice(0, m.index).match(SPAN)[0] + right); if (z && !soul.instant(right) && !ACTIONS.some(([r, f]) => { const k = right.match(r), a = k && f(k); return a && !['power', 'prio', 'aim', 'free'].includes(a.at); })) y = [z]; }
      return [x, ...y]; }
    return null;
  }
  function parse(text) {
    const steps = []; let conds = [], fresh = false, span = '';
    const clauses = tidy(text).split('，').filter(Boolean);
    for (let at = 0; at < clauses.length; at++) {
      const own = [], extra = /额外|再(?=提升)/.test(clauses[at]); let t = clauses[at].replace(/额外|再(?=提升)/g, ''), snap = false, asked = false;
      for (;;) {
        t = t.replace(/^(则|并且|并|且|同时|若|当(?!前|回合)|如果|恢复体力时|吸取体力时|回合(?=若)|(?:当回合|本回合)(?=若|自身先)|(?:自身)?出手时|(?:释放|使用)技能时|使用时|回合开始时|但)+/, w => { if (/出手时|技能时|使用时|开始时/.test(w)) snap = true; asked = /若|当|如果/.test(w); return ''; }); let hit = false; if (asked && re(WHO + ILL).test(t)) t += '时';
        for (const [r, f] of soul ? soul.conds : CONDS) { const m = t.match(r), is = m && f(m); if (!is || soul && soul.phase && (is.event || is.late || /出手|受到|使用|命中|造成|打出|击败|恢复体力/.test(m[0]) && !/^上回合/.test(m[0]))) continue; const rest = t.slice(m[0].length); if (rest && !/状态$/.test(m[0]) && !/^(时|则|后|的话|状态|且|均|，)/.test(rest) && !/每/.test(m[0]) && !/^(未触发|触发|未满足|消除|吸取|反转|解除|反馈|复制|未击败|后出手|先出手|连续使用|自身不处于|对手不处于|双方|遇到|命中|无视|该效果)/.test(m[0])) continue; if (rest.startsWith('的')) continue; own.push(snap && !f(m).per ? { ...f(m), snap: true } : f(m)); t = rest.replace(/^(时|后)?(均会|均)?/, ''); hit = true; break; }
        if (!hit) break;
      }
      if (own.length) { if (!fresh) conds = []; conds = [...conds, ...own]; } if (!t) { fresh = true; continue; }
      const alt = t.match(/^(?:(?:恢复|吸取|附加)?(?:的)?(?:效果)?|固定伤害|百分比伤害)?(?:转变为|变为|改为|转化为|提升为)(.+)$/); if (alt && !/^\d+\/\d+$/.test(alt[1]) && conds.length && steps.length) { const last = steps.at(-1), swap = conds, carry = last.calc && alt[1].match(/^附加(翻倍|等量)?(?:的)?(?:吸取量|恢复量)?的?百分比伤害$/), made = carry ? [after((c, n, st) => hurt(c, st, last.calc(c, last.n) * (carry[1] === '翻倍' ? 2 : 1), true))] : split(/^\d+-?\d*点/.test(alt[1]) ? '附加' + alt[1] : alt[1]); if (!made || made.length > 1) return { fail: t }; last.conds = [...last.conds, { f: (c, st) => !swap.every(x => x.f(c, st)), late: swap.some(x => x.late) }]; steps.push({ ...made[0], conds: swap }); fresh = false; continue; }
      const gone = t.match(/^护(盾|罩)消失时(.+)$/); if (gone && steps.length) { const go = inner(gone[2]), k = gone[1] === '盾' ? 'shield' : 'cover'; if (!go) return { fail: t }; steps.push({ at: 'both', conds: steps.at(-1).conds, act: c => { const e = c.self.eff[k]; if (!e) return false; e.gone = (b, s) => go(b, s, b.other(s)); } }); continue; }
      // “N 回合内每回合……”后面没有另写回合数的句子，每回合都要重新判断
      const more = clauses.slice(at + 1); if (!own.length || more.length) { const m = t.match(SPAN); if (m) span = m[0]; }
      if (more.length && SPAN.test(t) && /^(则|若)?(未触发|没有触发|最多|最高)/.test(more[0])) { let whole = null, k = more.length; for (; k > 0 && !whole; k--) whole = lasting(t + '，' + more.slice(0, k).join('，')); if (whole) { steps.push({ ...whole, conds }); at += k + 1; fresh = false; continue; } }
      if (more.length && /回合内?.*(每回合|使用技能)/.test(t) && !/^(若|则)?(未触发|没有触发)/.test(more[0]) && !more.some(x => SPAN.test(x))) { const whole = lasting(t + '，' + more.join('，')); if (whole) { steps.push({ ...whole, conds }); return { steps }; } }
      if (modify(t, own.length || fresh ? conds : [], steps.at(-1))) { conds = steps.at(-1).conds; fresh = false; continue; }
      let made = split(t); if (!made && span && !SPAN.test(t) && !own.length) for (let k = more.length; k >= 0 && !made; k--) { const x = lasting([span + t, ...more.slice(0, k)].join('，')); if (x) { made = [x]; at += k; } } if (!made) return { fail: t }; const last = steps.at(-1); if (own.length && !extra && last && !last.conds.length && last.kind !== undefined && last.kind === made[0].kind && !conds.some(x => x.prev || x.tries || x.invalid)) { const swap = conds; last.conds = [{ f: (c, st) => !swap.every(x => x.f(c, st)), early: swap.every(x => x.early), late: swap.some(x => x.late) }]; last.swapped = true; } if (soul && made.some(x => x.acc) && conds.some(x => x.per)) return { fail: t }; for (const x of made) steps.push({ ...x, conds, src: t }); fresh = false;
    }
    return fresh || !steps.length ? { fail: '只有条件' } : { steps };
  }
  /** 定下每一步在什么时候执行；要在算伤害前知道结果的，把它依赖的动作也提前。做不到就返回 false。 */
  function schedule(steps) {
    const early = i => {
      const s = steps[i]; if (s.at === 'after' || s.conds.some(x => x.late || x.invalid)) return false; s.phase = 'power';
      for (const x of s.conds) { if (x.prev && (i === 0 || !early(i - 1))) return false; if (x.tries) { let k = i - 1; while (k >= 0 && steps[k].verb !== x.tries) k--; if (k < 0 || !early(k)) return false; } } return true;
    };
    if (steps.some(s => s.conds.some(x => x.per) && s.n === undefined && s.chance === undefined)) return false; // “每有一种……”乘不上去的，不能只做一份
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], tries = s.conds.find(x => x.tries); if (tries && !steps.slice(0, i).some(x => x.verb === tries.tries)) return false;
      if (s.conds.some(x => x.prev) && (i === 0 || steps[i - 1].sure && !steps[i - 1].conds.length && steps[i - 1].chance === undefined)) return false;
      if (['prio', 'aim', 'free'].includes(s.at)) { if (s.chance !== undefined || s.conds.some(x => !x.early)) return false; s.phase = s.at; } else if (s.at === 'power') { if (!early(i)) return false; } else if (!s.phase) s.phase = s.conds.some(x => x.invalid) ? 'invalid' : 'after';
    }
    return !steps.some((s, i) => s.conds.some(x => x.prev) && ['prio', 'aim', 'free'].includes(steps[i - 1]?.phase));
  }
  /** “未触发”看前一步，跳过“触发则……”的那些；“触发则”看最近一个没有写触发与否的步骤。 */
  const before = (steps, i) => { let k = i - 1; while (k > 0 && steps[k].conds.some(x => x.yes)) k--; return k; }, origin = (steps, i) => { let k = i - 1; while (k > 0 && steps[k].conds.some(x => x.prev)) k--; return k; };
  const value = (s, c, st, k = 1) => { let n = s.n; if (s.grow && !s.grow.chance) n = Math.min(s.grow.top, n + s.grow.add * (s.tally ? c.self.tally?.get(s) || 0 : c.streak)); for (const f of s.scale || []) n = f(c, st, n); return n === undefined ? undefined : n * k; };
  function run(steps, phase, c, st) {
    // 体力、状态这类条件一律看这个效果开始之前的情形，不受同一效果前半句的影响
    const pre = new Map(); for (const s of steps) if (s.phase === phase) for (const x of s.conds) if (x.early && !x.snap) pre.set(x, x.f(c, st));
    steps.forEach((s, i) => {
      if (s.phase !== phase) return; st.prev = i ? st.done?.[before(steps, i)] : false; st.base = st[origin(steps, i)]; let ok = s.conds.every(x => x.snap ? (st.snaps || c.self.snaps)?.get(x) : pre.has(x) ? pre.get(x) : x.f(c, st)), k = 1; for (const x of s.conds) if (x.per) k *= x.per(c); if (!k) ok = false; const tried = ok;
      if (ok && s.chance !== undefined) { let p = s.chance; if (s.grow?.chance) p = Math.min(s.grow.top, p + s.grow.add * (s.tally ? c.self.tally?.get(s) || 0 : c.streak)); for (const f of s.odds || []) p = f(c, st, p); if (s.n === undefined || s.solo) { p *= k; k = 1; } ok = c.b.roll(p); }
      const gain = c.self.gain; if (ok) ok = s.act(c, value(s, c, st, k), st) !== false; if (c.self.gain > gain) st.back = c.self.gain - gain; st[i] = ok; (st.done ??= [])[i] = ok || !!st.prev && s.conds.some(x => x.prev && !x.yes); if (s.verb) st[s.verb] = ok; if (s.tally && tried) (c.self.tally ??= new Map()).set(s, s.tally === 'fail' && ok ? 0 : (c.self.tally.get(s) || 0) + 1);
    }); return !!st.done?.some(Boolean);
  }
  const cache = new Map();
  /** 某个效果配上具体参数后的写法；认不出就返回 null。 */
  function compile(id, args) {
    const key = id + ':' + args; if (cache.has(key)) return cache.get(key); const text = render(id, args), { steps } = text ? parse(text) : {}; let out = null;
    if (steps && schedule(steps)) {
      out = { steps }; const has = p => steps.some(s => s.phase === p), state = c => { const all = c.st ??= new Map(); if (!all.has(out)) all.set(out, {}); return all.get(out); };
      const snaps = steps.flatMap(s => s.conds.filter(x => x.snap));
      for (const p of ['power', 'after', 'invalid']) if (has(p)) out[p] = c => run(steps, p, c, state(c)); if (snaps.length) { const { power: go } = out; out.power = c => { const st = state(c); st.snaps = new Map(snaps.map(x => [x, x.f(c, st)])); go?.(c); }; }
      for (const p of ['aim', 'free']) if (has(p)) out[p] = (b, self, foe) => steps.some(s => s.phase === p && s.conds.every(x => x.f({ b, self, foe, streak: 0 }, {})));
      if (has('prio')) out.prio = (b, self, foe) => { const c = { b, self, foe, streak: self.streak && self.streak.id === self.wants ? self.streak.count : 0 }; return steps.reduce((n, s) => s.phase === 'prio' && s.conds.every(x => x.f(c, {})) ? n + value(s, c, {}, s.conds.reduce((k, x) => x.per ? k * x.per(c) : k, 1)) : n, 0); };
    }
    cache.set(key, out); return out;
  }
  const soulful = f => (...a) => { const old = soul; soul = Extra; try { return f(...a); } finally { soul = old; } }, Extra = require('./soul-words.cjs')({ P, S, kit, inner: t => inner(t), T: { STATUS, STAT, ILL, N, WHO, TIMED, CONDS, at, amount, of, hurt, stagesOf, give, keep, sum, ill, alive, live, late, after, both, FOE, SELF, spent, timed, during, next } });
  return { compile, render, parse, tidy, souls: { inner: soulful(inner), lasting: soulful(lasting), parse: soulful(parse), extra: Extra } };
};
