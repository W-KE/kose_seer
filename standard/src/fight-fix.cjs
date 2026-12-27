'use strict';
/**
 * 撤退时客户端按 PetFightModel.status 判断是不是玩家对战。这个值只由客户端自己发起对战时改，对战结束清零；
 * 点过匹配、切磋这类入口以后它停在“玩家对战”，接着打服务端发起的活动战斗就撤不了。单人服没有玩家对战，这里跳过这道判断。
 * 以后做玩家对战要重新处理。归档里的原文件不动。
 */
const { open, tags, parse, splice, replaceTag } = require('./abc.cjs');
const FILE = '/dll/PetFightDLL_201308.swf', ALARM = '用户之间对战不能随便撤退哦！', ABC = 82, GETLEX = 0x60, IFNE = 0x14, JUMP = 0x10, NOP = 0x02, PUSHSTRING = 0x2c;
/** 判断占 16 字节：四条取值指令（共 12 字节）加一条 ifne；ifne 跳过提示的那 25 字节。 */
const IF = Buffer.from([IFNE, 25, 0, 0]), BEFORE = 12;
function fix(raw) {
  const dll = open(raw), edits = [];
  for (const t of tags(dll.body)) {
    if (t.code !== ABC) continue; let q = 4; while (t.data[q++]); const data = t.data.subarray(q), abc = parse(data), want = abc.strings.indexOf(ALARM); if (want < 0) continue;
    const index = []; let n = want; do { index.push(n & 127 | (n > 127 ? 128 : 0)); n >>>= 7; } while (n);
    for (const { start, end } of abc.bodies.values()) {
      const code = data.subarray(start, end), shown = code.indexOf(Buffer.from([PUSHSTRING, ...index])); if (shown < 0) continue;
      /* 同一个方法里前面还有一处长得一样的判断（伏魔空间），取离提示最近的 */
      const at = code.lastIndexOf(IF, shown); if (at < BEFORE || code[at - BEFORE] !== GETLEX) continue;
      const from = start + at - BEFORE, patch = Buffer.alloc(BEFORE + IF.length, NOP); patch[0] = JUMP; patch.writeIntLE(BEFORE + IF.length + 25 - 4, 1, 3);
      edits.push(replaceTag(t, splice(t.data, [[q + from, q + from + patch.length, patch]])));
    }
  }
  if (edits.length !== 1) throw new Error('没有找到撤退的判断'); return dll.close(splice(dll.body, edits));
}
module.exports = { FILE, ALARM, fix };
