'use strict';
const { encrypt, decrypt } = require('./cipher.cjs');
const HEAD = 17, MAX = 8 << 20;
/** 包格式：长度(4) + 密文。明文为 版本(1) 命令(4) 米米号(4) 结果(4) 包体；明文长度按 4+明文 计入包头。 */
function pack(cmd, userId, result, body, key) {
  const p = Buffer.alloc(HEAD - 4 + body.length); p[0] = 0x31; p.writeUInt32BE(cmd, 1); p.writeUInt32BE(userId, 5); p.writeInt32BE(result, 9); body.copy(p, 13);
  if (!key) { const o = Buffer.alloc(4 + p.length); o.writeUInt32BE(o.length); p.copy(o, 4); return o; }
  const c = encrypt(p, key), o = Buffer.alloc(4 + c.length); o.writeUInt32BE(o.length); c.copy(o, 4); return o;
}
/** 登录程序用明文，游戏程序用密文；由首包判断。 */
class Splitter {
  buffer = Buffer.alloc(0); key = null; plain = null;
  push(chunk, onPacket) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 4) {
      const n = this.buffer.readUInt32BE(0); if (n < HEAD || n > MAX) throw new Error(`包长度异常：${n}`);
      if (this.buffer.length < n) return;
      const data = this.buffer.subarray(4, n); this.buffer = this.buffer.subarray(n);
      if (this.plain === null) { const cmd = data.readUInt32BE(1); this.plain = data[0] === 0x31 && cmd > 0 && cmd < 1000; }
      const p = this.plain ? data : decrypt(data, this.key); if (p.length < 13) throw new Error('包太短');
      onPacket({ cmd: p.readUInt32BE(1), userId: p.readUInt32BE(5), seq: p.readInt32BE(9), body: Buffer.from(p.subarray(13)) });
    }
  }
}
module.exports = { pack, Splitter, HEAD };
