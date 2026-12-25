'use strict';
/** 账号、登录凭证和注册邀请码，都存在存档目录的 accounts.json。规则与怀旧版相同：邮箱加密码，凭一次性邀请码注册，邀请码默认 7 天有效。 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { promisify } = require('node:util'), { save } = require('./config.cjs');
const scrypt = promisify(crypto.scrypt), DAY = 86400, INVITE_TTL = 7 * DAY, SESSION_TTL = 30 * DAY, ADMIN_TTL = DAY, FIRST_ID = 100000001;
/** 封禁类型 → 天数，0 是解封，4 是永久。 */
const BANS = [0, 1, 7, 14, Infinity], BAN_NAMES = ['解封', '24小时封停', '7天封停', '14天封停', '永久封停'];
const now = () => Math.floor(Date.now() / 1000), sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
/** 能原样给用户看的错误。 */
class Refused extends Error { constructor(message, code = 400) { super(message); this.code = code; } }
const tidy = email => String(email ?? '').trim().toLowerCase();
const checkEmail = email => { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 64) throw new Refused('邮箱格式不正确'); };
const checkPassword = p => { if (typeof p !== 'string' || p.length < 6 || p.length > 64) throw new Refused('密码要 6 到 64 位'); };
/** 客户端的名字栏只有 16 字节，一个汉字占 3 字节。 */
const checkNick = n => { const nick = String(n ?? '').trim(); if (!nick || Buffer.byteLength(nick) > 16 || /[\p{C}<>&"]/u.test(nick)) throw new Refused('昵称要 1 到 5 个汉字（或 16 个以内的字母数字），不能有特殊符号'); return nick; };
class Accounts {
  constructor(dir = save) { this.dir = dir; this.file = path.join(dir, 'accounts.json'); this.fails = new Map(); this.stamp = -1; this.data = { secret: crypto.randomBytes(32).toString('hex'), nextId: FIRST_ID, users: [], invites: [] }; }
  /** 命令行工具也会改这个文件，所以每次用之前看它变了没有。 */
  read() { let at; try { at = fs.statSync(this.file).mtimeMs; } catch { return this.data; } if (at !== this.stamp) { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.stamp = at; } return this.data; }
  write() { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data, null, 1), { mode: 0o600 }); fs.renameSync(this.file + '.tmp', this.file); this.stamp = fs.statSync(this.file).mtimeMs; }
  users() { return this.read().users; }
  get(uid) { return this.users().find(u => u.uid === +uid); }
  byEmail(email) { const e = tidy(email); return this.users().find(u => u.email === e); }
  /* —— 邀请码：只存哈希，明文只在生成时出现一次 —— */
  invite({ by = 0, note = '', days = 7 } = {}) {
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new Refused('有效期要在 1 到 365 天之间'); const d = this.read(), code = crypto.randomBytes(16).toString('hex');
    d.invites.push({ id: (d.invites.at(-1)?.id || 0) + 1, hash: sha(code), created: now(), expires: now() + days * DAY, by, note: String(note).slice(0, 50) }); this.write(); return code;
  }
  invites() { return this.read().invites.map(({ hash, ...i }) => ({ ...i, state: i.used ? 'used' : i.revoked ? 'revoked' : i.expires < now() ? 'expired' : 'open' })).reverse(); }
  revoke(id) { const i = this.read().invites.find(v => v.id === +id); if (!i || i.used) throw new Refused('这个邀请码已经用掉或不存在'); i.revoked = true; this.write(); }
  open(code) { const h = sha(String(code ?? '').trim().toLowerCase()); return this.read().invites.find(i => i.hash === h && !i.used && !i.revoked && i.expires >= now()); }
  /** 第一个注册的账号就是管理员。 */
  async register({ email, password, nick, invite }) {
    const e = tidy(email); checkEmail(e); checkPassword(password); const name = checkNick(nick); if (!this.open(invite)) throw new Refused('邀请码无效、已使用或已过期，请联系发放人'); if (this.byEmail(e)) throw new Refused('邮箱已注册，请直接登录');
    const pass = await hash(password), ticket = this.open(invite); if (!ticket) throw new Refused('邀请码无效、已使用或已过期，请联系发放人'); if (this.byEmail(e)) throw new Refused('邮箱已注册，请直接登录'); // 算密码要一会儿，期间可能有人抢先
    const d = this.data, user = { uid: d.nextId++, email: e, nick: name, pass, created: now(), logins: 0, admin: !d.users.length }; d.users.push(user); ticket.used = user.uid; ticket.usedAt = now(); this.write(); return user;
  }
  /** 核对密码；同一邮箱 10 分钟内错 10 次、同一来源错 30 次，就先停一停（Docker 里所有人的来源可能是同一个地址，所以放宽）。 */
  async verify(email, password, from = '') {
    const keys = [`邮箱 ${tidy(email)}`, `来源 ${from}`], most = [10, 30], recent = k => (this.fails.get(k) || []).filter(t => t > now() - 600); if (keys.some((k, i) => recent(k).length >= most[i])) throw new Refused('尝试次数过多，请 10 分钟后再试', 429);
    const user = this.byEmail(email), ok = await match(password, user?.pass || await decoy); if (!user || !ok) { for (const k of keys) this.fails.set(k, [...recent(k), now()]); throw new Refused('邮箱或密码错误', 401); }
    this.fails.delete(keys[0]); this.banned(user); return user;
  }
  banned(user) { if (user.ban && (user.ban.until === 0 || user.ban.until > now())) throw new Refused(`账号已被${BAN_NAMES[user.ban.type]}${user.ban.until ? `，${new Date(user.ban.until * 1000).toLocaleString('zh-CN')} 解封` : ''}`, 403); }
  /** 凭证自带签名和期限，不用存；改了密码，旧凭证就作废。 */
  sign(kind, user, expires) { return crypto.createHmac('sha256', this.read().secret).update([kind, user.uid, expires, user.pass].join('|')).digest('hex'); }
  token(kind, user) { const expires = now() + (kind === 'gm' ? ADMIN_TTL : SESSION_TTL); return [user.uid, expires, this.sign(kind, user, expires)].join('.'); }
  /** 凭证有效就返回账号，过期、伪造、被封都返回 undefined。 */
  check(kind, token) {
    const [uid, expires, mac] = String(token ?? '').split('.'), user = this.get(uid); if (!user || !(+expires > now()) || !/^[0-9a-f]{64}$/.test(mac || '')) return; if (!crypto.timingSafeEqual(Buffer.from(mac, 'hex'), Buffer.from(this.sign(kind, user, expires), 'hex'))) return;
    try { this.banned(user); } catch { return; } return user;
  }
  async change(uid, { email, password }) {
    if (!this.get(uid)) throw new Refused('玩家不存在', 404); const e = tidy(email); if (!e && !password) throw new Refused('没有需要更新的内容'); if (e) { checkEmail(e); const other = this.byEmail(e); if (other && other.uid !== +uid) throw new Refused('该邮箱已被其他账号使用'); }
    let pass; if (password) { checkPassword(password); pass = await hash(password); } const user = this.get(uid); if (e) user.email = e; if (pass) user.pass = pass; this.write();
  }
  ban(uid, type, reason = '') { const user = this.get(uid); if (!user) throw new Refused('玩家不存在', 404); if (!Number.isInteger(type) || !(type in BANS)) throw new Refused('无效的封禁类型'); if (type && user.admin) throw new Refused('管理员不能封禁，请先撤销管理员'); if (type) user.ban = { type, until: type === 4 ? 0 : now() + BANS[type] * DAY, reason: String(reason).slice(0, 200) }; else delete user.ban; this.write(); }
  setAdmin(uid, on) { const user = this.get(uid); if (!user) throw new Refused('玩家不存在', 404); if (!on && user.admin && this.users().filter(u => u.admin).length === 1) throw new Refused('至少要留一个管理员'); user.admin = !!on; this.write(); }
  entered(uid) { const user = this.get(uid); if (user) { user.logins++; user.last = now(); this.write(); } }
}
async function hash(password) { const salt = crypto.randomBytes(16); return `${salt.toString('hex')}:${(await scrypt(password, salt, 32)).toString('hex')}`; }
async function match(password, stored) { const [salt, want] = stored.split(':').map(x => Buffer.from(x, 'hex')); return crypto.timingSafeEqual(want, await scrypt(String(password ?? ''), salt, 32)); }
/** 邮箱不存在时也照样算一次，免得从快慢看出哪些邮箱注册过。 */
const decoy = hash(crypto.randomBytes(16).toString('hex'));
module.exports = { Accounts, Refused, checkNick, BAN_NAMES, INVITE_TTL, SESSION_TTL, now };
