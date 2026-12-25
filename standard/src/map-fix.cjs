'use strict';
/**
 * 客户端公共库里的 HashMap 按 Dictionary 的遍历顺序取内容。Flash 对整数键基本从小到大，官方各处直接拿来显示列表、按等级表算等级；
 * Ruffle 按哈希桶的先后，列表就乱了，图鉴等级还会一直是 0。这里在发送公共库时改几个遍历方法：整数键先排好序。归档里的原文件不动。
 * 与 order-fix.cjs 是同一个问题，那边的代码没有经过 HashMap。
 */
const Abc = require('./abc.cjs');
const FILE = '/dll/TaomeeLibraryDLL.swf', NUMERIC = 16;
/** code 里恰好出现一次的 from 换成 to（十六进制）。 */
function swap(code, from, to) { const s = code.toString('hex'), f = Buffer.from(from).toString('hex'), at = s.indexOf(f); if (at < 0 || at % 2 || s.indexOf(f, at + 1) >= 0) throw new Error('字节码与预期不同'); return Buffer.from(s.slice(0, at) + Buffer.from(to).toString('hex') + s.slice(at + f.length), 'hex'); }
function patch(b) {
  const a = Abc.parse(b), m = a.classes.find(c => c.name === 'HashMap').methods, find = n => { const i = a.names.findIndex(x => x?.name === n && x.kind === 7); if (i < 1 || i > 127) throw new Error(`没有名字 ${n}`); return i; };
  const int = find('int'), content = find('_content'), keys = find('getKeys'), values = find('getValues'), sort = Abc.addName(b, a, 'sort', a.names[int]);
  const body = n => a.bodies.get(m[n]), code = n => b.subarray(body(n).start, body(n).end), edits = [...sort.edits], put = (n, c) => edits.push(Abc.replaceCode(body(n), c));
  // 循环的开头都是“遍历 this._content”
  const source = [0xd0, 0x66, content, 0x82, 0x63], over = method => [0xd0, 0x46, method, 0, 0x82, 0x63];
  // getKeys：返回前，if (最后一个键 is int) keys.sort(Array.NUMERIC)
  const call = [0xd1, 0x24, NUMERIC, 0x4f, ...Abc.u30(sort.index), 1], end = [0xd1, 0x48], old = code('getKeys'); if (!old.subarray(-2).equals(Buffer.from(end))) throw new Error('字节码与预期不同');
  put('getKeys', Buffer.from([...old.subarray(0, -2), 0xd3, 0xb2, int, 0x12, call.length, 0, 0, ...call, ...end]));
  // getValues：按 getKeys 的顺序逐个取值，循环体长了 5 字节，两处跳转跟着改
  let v = swap(code('getValues'), source, over(keys)); v = swap(v, [0x62, 5, 0x62, 4, 0x23, 0x82, 0xd7], [0xd0, 0x66, content, 0x62, 5, 0x62, 4, 0x23, 0x66, 8, 0x82, 0xd7]); v = swap(v, [0x10, 0x15, 0, 0], [0x10, 0x1a, 0, 0]); put('getValues', swap(v, [0x11, 0xe2, 0xff, 0xff], [0x11, 0xdd, 0xff, 0xff]));
  // 其余几个改成遍历排好的数组：原来取键名（nextname）的改为取数组元素（nextvalue）
  for (const n of ['eachKey', 'each2', 'some', 'filter']) put(n, swap(swap(code(n), source, over(keys)), [0x1e, 0x82], [0x23, 0x82]));
  put('eachValue', swap(code('eachValue'), source, over(values)));
  return Abc.splice(b, edits);
}
/** raw 为官方 DLL 原文，返回改好的 DLL。 */
function fix(raw) {
  const swf = Abc.open(raw), name = Buffer.from('HashMap');
  for (const t of Abc.tags(swf.body)) {
    if (t.code !== 82 || !t.data.includes(name)) continue; const skip = t.data.indexOf(0, 4) + 1, b = t.data.subarray(skip); if (!Abc.parse(b).classes.some(c => c.name === 'HashMap')) continue;
    return swf.close(Abc.splice(swf.body, [Abc.replaceTag(t, Buffer.concat([t.data.subarray(0, skip), patch(b)]))]));
  }
  throw new Error('没有找到 HashMap');
}
module.exports = { FILE, fix };
