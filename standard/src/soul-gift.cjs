'use strict';
/** 魂印里直接加能力值的段落：“体力+40 攻击+25 速度+11”“提升 60 点体力上限”。返回六项加成，不是这种段落返回 null。导出工具和 soul-text.cjs 共用。 */
const AT = { 体力: [0], 最大体力: [0], 攻击: [1], 防御: [2], 特攻: [3], 特防: [4], 速度: [5], 双攻: [1, 3], 双防: [2, 4] }, NAME = '(最大体力|体力|攻击|防御|特攻|特防|速度|双攻|双防)(?:上限|能力值|值)*';
function gift(text) {
  let t = text.replace(/[\s{}\[\]]/g, '').replace(/＋/g, '+').replace(/（(?:体力上限|体力)\+(\d+)）/g, '体力+$1').replace(/[（(][^（()）]*[)）]/g, '').replace(/[！!，,。]+$/, '').replace(/^.{2,14}专属特性(?:进化)?[：:，,]?/, '').replace(/^(?:在战斗中|自身|血狼一族)+/, ''); const out = [0, 0, 0, 0, 0, 0]; if (!t) return null;
  const add = (name, n) => { for (const i of AT[name]) out[i] += +n; }, lift = t.match(/^(?:提升|增加)(?:自身)?(?:的)?(?=\d)/);
  if (lift) { t = t.slice(lift[0].length); const r = new RegExp(`^(\\d+)点(?:的)?${NAME}(?:和|、|，|及|与)?`); for (let m; t;) { if (!(m = t.match(r))) return null; add(m[2], m[1]); t = t.slice(m[0].length); } return out; }
  let big = false; const r = new RegExp(`^${NAME}\\+(\\d+)(?:、|，|,|和|；)?`); for (let m; t;) { if (!(m = t.match(r))) return null; add(m[1], m[2]); if (/体力/.test(m[1]) || m[2] >= 7) big = true; t = t.slice(m[0].length); } return big ? out : null;
}
module.exports = { gift };
