'use strict';
/**
 * 手动对照怀旧版服务端的加密实现：node test/compat.cjs <CryptoHandler.js>
 * 只有它的 decrypt 可作参照；它的 encrypt 连自己都还原不了，这里只报告，不作为标准。
 */
const { CryptoHandler } = require(require('node:path').resolve(process.argv[2])), m = require('../src/cipher.cjs'), { randomBytes } = require('node:crypto');
let bad = 0, theirs = 0;
for (const k of [m.DEFAULT_KEY, m.sessionKey(99, 100001)]) { const c = new CryptoHandler(); c.initKey(k); for (let n = 1; n < 600; n++) { const p = randomBytes(n); if (!Buffer.from(c.decrypt(m.encrypt(p, k))).equals(p)) bad++; if (!Buffer.from(c.decrypt(c.encrypt(p))).equals(p)) theirs++; } }
const key = m.sessionKey(99, 100001) === CryptoHandler.GenerateKey(99, 100001);
console.log(`本实现加密 → 参照解密：不一致 ${bad}/1198；会话密钥${key ? '一致' : '不同'}；参照自身加密后不能还原 ${theirs}/1198`); process.exitCode = bad || !key ? 1 : 0;
