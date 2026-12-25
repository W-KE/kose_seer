'use strict';
/**
 * 主线剧情。对话全在客户端，服务端记看到第几集、发奖励。
 * 两套：chapters 是旧式章节，进度按位存在客户端的计数器里；lines 是 2025 年起的新式章节，用专门的命令。
 */
const path = require('node:path'), { generated } = require('./config.cjs');
const { chapters, lines } = require(path.join(generated, 'story.json'));
/** 客户端现成提示：“不符合条件！”“已经领取过奖励！” */
const LOCKED = 14502, TAKEN = 10061;
const bit = (n, i) => n >>> i - 1 & 1, set = (n, i) => (n | 1 << i - 1) >>> 0, count = n => { let c = 0; for (; n; n >>>= 1) c += n & 1; return c; };
/** 看完旧式章节的一集。要先看完它的上一集。 */
function watch(p, chapter, story) {
  const c = chapters[chapter], s = c?.stories[story - 1], seen = p.forever[c?.flag] || 0; if (!s || s.after && !bit(seen, s.after)) return { code: LOCKED }; if (bit(seen, story)) return { code: TAKEN };
  p.forever[c.flag] = set(seen, story); return { code: 0, prizes: s.prizes };
}
/** 旧式章节的集数奖励。 */
function gift(p, chapter, i) {
  const c = chapters[chapter], g = c?.gifts[i - 1], got = p.forever[c?.gift] || 0; if (!g || count(p.forever[c.flag] || 0) < g.need) return { code: LOCKED }; if (bit(got, i)) return { code: TAKEN };
  p.forever[c.gift] = set(got, i); return { code: 0, prizes: g.prizes };
}
const line = (p, id) => p.story[id] || { seen: 0, gifts: 0 };
/** 新式章节：[章节, 已领奖励（按位）, 看完几集, 看完的集（按位，低、高各 32 集）] */
const progress = p => Object.keys(lines).map(id => { const { seen, gifts } = line(p, id); return [+id, gifts, seen, seen >= 32 ? 0xffffffff : 2 ** seen - 1, seen > 32 ? 2 ** (seen - 32) - 1 : 0]; });
/** 新式章节只能按顺序看；有前置章节的要先看完前置。 */
function advance(p, chapter, story) {
  const c = lines[chapter], l = line(p, chapter), s = c?.stories[story - 1]; if (s && story <= l.seen) return { code: TAKEN };
  if (!s || story !== l.seen + 1 || c.after && line(p, c.after).seen < lines[c.after].stories.length) return { code: LOCKED };
  p.story[chapter] = { ...l, seen: story }; return { code: 0, prizes: s.prizes };
}
function lineGift(p, chapter, i) {
  const g = lines[chapter]?.gifts[i - 1], l = line(p, chapter); if (!g || l.seen < g.need) return { code: LOCKED }; if (bit(l.gifts, i)) return { code: TAKEN };
  p.story[chapter] = { ...l, gifts: set(l.gifts, i) }; return { code: 0, prizes: g.prizes };
}
/** 已领到的称号：[成就分支, 条目]，在配置表里是种类 10。 */
function titles(p) {
  const out = [], add = list => { for (const [kind, branch, rule] of list || []) if (kind === 10) out.push([branch, rule]); };
  for (const c of Object.values(chapters)) { c.stories.forEach((s, i) => { if (s && bit(p.forever[c.flag] || 0, i + 1)) add(s.prizes); }); c.gifts.forEach((g, i) => { if (g && bit(p.forever[c.gift] || 0, i + 1)) add(g.prizes); }); }
  for (const [id, c] of Object.entries(lines)) { const l = line(p, id); c.stories.forEach((s, i) => { if (s && i < l.seen) add(s.prizes); }); c.gifts.forEach((g, i) => { if (g && bit(l.gifts, i + 1)) add(g.prizes); }); }
  return out;
}
module.exports = { titles, chapters, lines, LOCKED, TAKEN, watch, gift, progress, advance, lineGift };
