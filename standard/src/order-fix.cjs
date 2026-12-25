'use strict';
/**
 * 新式主线每章的剧情图按 Dictionary 的遍历顺序排。Flash 对整数键从小到大，Ruffle 按哈希桶的先后，排出来是 1-2、1-10、1-3……
 * 这份配置里的 id 客户端只拿来当键，所以换成一组“桶号递增”的编号，两种播放器下顺序都对。算法对应 Ruffle 0.7.1（FNV-1a 64 位，键前有 4 字节类型标记 1）；Ruffle 换了算法只会退回乱序，不影响进度。
 */
const FILES = /^\/resource\/appRes\/update\/MainStoryLine\/Config\/chapterpoint(_temp)?\.json$/;
function bucket(key, size) {
  const b = Buffer.alloc(8); b[0] = 1; b.writeUInt32LE(key, 4); let h = 0xcbf29ce484222325n; for (const x of b) h = (h ^ BigInt(x)) * 0x100000001b3n & 0xffffffffffffffffn;
  return Number(h & BigInt(size - 1));
}
/** 装 n 个键的哈希表有多少桶。 */
const buckets = n => n < 4 ? 4 : n < 8 ? 8 : 2 ** Math.ceil(Math.log2(n * 8 / 7));
/** n 个从小到大、桶号也从小到大的编号。 */
function orderedKeys(n) { const size = buckets(n), keys = []; for (let i = 0, key = 1; i < n; key++) if (bucket(key, size) === i) { keys.push(key); i++; } return keys; }
function reorder(text) {
  const j = JSON.parse(text.replace(/^\uFEFF/, '')); j.data.sort((a, b) => a.chapterid - b.chapterid || a.order - b.order); const keys = orderedKeys(j.data.length); j.data.forEach((p, i) => { p.id = keys[i]; }); return JSON.stringify(j);
}
module.exports = { FILES, bucket, buckets, orderedKeys, reorder };
