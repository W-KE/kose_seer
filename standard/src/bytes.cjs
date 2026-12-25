'use strict';
/** 大端读写，对应 Flash 的 ByteArray。 */
class Writer {
  parts = []; length = 0;
  raw(b) { this.parts.push(b); this.length += b.length; return this; }
  u32(...v) { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32BE(Number(x) >>> 0, i * 4)); return this.raw(b); }
  u16(...v) { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeUInt16BE(x & 0xffff, i * 2)); return this.raw(b); }
  u8(...v) { return this.raw(Buffer.from(v.map(x => x & 255))); }
  zero(n) { return this.raw(Buffer.alloc(n)); }
  /** 定长 UTF-8，不会截断半个汉字。 */
  text(s, n) { const b = Buffer.alloc(n); let p = 0; for (const c of String(s ?? '')) { const x = Buffer.from(c); if (p + x.length > n) break; x.copy(b, p); p += x.length; } return this.raw(b); }
  list(items, each) { this.u32(items.length); for (const x of items) each(this, x); return this; }
  done() { return Buffer.concat(this.parts, this.length); }
}
/** 读到末尾后返回 0，不让一个短包弄崩连接。 */
class Reader {
  constructor(b) { this.b = b; this.p = 0; }
  get left() { return this.b.length - this.p; }
  u32() { if (this.left < 4) { this.p = this.b.length; return 0; } const v = this.b.readUInt32BE(this.p); this.p += 4; return v; }
  u16() { if (this.left < 2) { this.p = this.b.length; return 0; } const v = this.b.readUInt16BE(this.p); this.p += 2; return v; }
  u8() { return this.left ? this.b[this.p++] : 0; }
  text(n) { const s = this.b.toString('utf8', this.p, this.p += Math.min(n, this.left)); const z = s.indexOf('\0'); return z < 0 ? s : s.slice(0, z); }
  /** 剩下的原始字节。 */
  bytes() { const b = this.b.subarray(this.p); this.p = this.b.length; return b; }
  /** 剩下的全部按 u32 读出。 */
  rest() { const a = []; while (this.left >= 4) a.push(this.u32()); return a; }
}
module.exports = { Writer, Reader };
