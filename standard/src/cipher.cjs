'use strict';
/**
 * 数据包加解密，与官方 TaomeeLibraryDLL 的 MEncrypt / MDecrypt 相同。
 * 密文比明文长 1 字节。密钥先用内置值，1001 登录成功后换成 MD5(种子 ^ 米米号) 的前 10 位。
 */
const { createHash } = require('node:crypto');
const DEFAULT_KEY = '!crAckmE4nOthIng:-)';

/** 密钥每用完一轮会多用一次首字节，再从首字节重新开始。 */
function xor(data, key) {
  for (let i = 0, k = 0; i < data.length; i++) {
    if (k === key.length) { data[i] ^= key[0]; k = 0; } else data[i] ^= key[k++];
  }
}
function encrypt(plain, keyText) {
  const key = Buffer.from(keyText, 'latin1'), n = plain.length, x = Buffer.from(plain), t = Buffer.alloc(n + 1);
  xor(x, key);
  for (let i = 0; i < n; i++) { t[i] |= x[i] << 5; t[i + 1] = x[i] >> 3; }
  t[0] |= 3; // 首字节低 5 位解密时用不到，官方客户端固定这样填
  const shift = key[n % key.length] * 13 % (n + 1);
  return Buffer.concat([t.subarray(shift), t.subarray(0, shift)]);
}
function decrypt(data, keyText) {
  const key = Buffer.from(keyText, 'latin1'), n = data.length - 1; if (n < 1) return Buffer.alloc(0);
  const shift = key[n % key.length] * 13 % (n + 1);
  const t = Buffer.concat([data.subarray(n + 1 - shift), data.subarray(0, n + 1 - shift)]), out = Buffer.alloc(n);
  for (let i = 0; i < n; i++) out[i] = t[i] >> 5 | t[i + 1] << 3;
  xor(out, key);
  return out;
}
const sessionKey = (seed, userId) => createHash('md5').update(String((seed ^ userId) | 0)).digest('hex').slice(0, 10);
module.exports = { encrypt, decrypt, sessionKey, DEFAULT_KEY };
