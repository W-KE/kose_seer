'use strict';
/**
 * 手写的魂印段落：句式认不出、又能照说明做出来的，按精灵逐段写。同一只精灵里认得的段落照常由 soul-text.cjs 处理。
 * 说明有歧义、缺数值、或对战里没有对应机制的段落不写，照旧不生效。
 */
const fs = require('node:fs');
const HAND = {}; for (const f of fs.readdirSync(__dirname).filter(n => !['index.cjs', 'kit.cjs'].includes(n)).sort()) for (const [id, spec] of Object.entries(require('./' + f))) HAND[id] = { ...HAND[id], ...spec };
/** 把认出的结果补上手写的段落；stale 记下对不上原文的键。 */
function apply(id, soul) {
  for (const [piece, spec] of Object.entries(HAND[id] || {})) {
    const i = soul.missing.findIndex(t => t.includes(piece)); if (i < 0) { (soul.stale ??= []).push(piece); continue; }
    soul.missing.splice(i, 1); const list = Array.isArray(spec) ? spec : spec.parts, human = !!spec.human;
    for (const [n, part] of list.entries()) soul.parts.push({ human, limit: spec.limit, ...part, group: piece + n });
    if (!list.length) soul.gifts ??= false;
  }
  return soul;
}
module.exports = { HAND, apply };
