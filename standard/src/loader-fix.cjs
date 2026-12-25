'use strict';
/**
 * 在网页里运行，补上 Ruffle 缺的一个 Flash 行为：同一个 Loader 再次 load() 时，前一次未完成的加载应当取消。
 * 对战载入界面会把动画加载启动两次（构造时一次，下一帧又一次）。Flash 靠取消只剩一条加载链；
 * Ruffle 两条都跑完，动画就会记到别的精灵名下（野生皮皮显示成背包里的第二只精灵）。
 * 做法：对战动画先压住一小段时间，期间同一文件又被请求，就让前一次永远不返回。
 */
function cancelRepeats(win, hold = 150) {
  const real = win.fetch.bind(win), latest = new Map();
  win.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url || String(input);
    if (!url.includes('/fightResource/pet/swf/')) return real(input, init);
    const turn = {}; latest.set(url, turn);
    return new Promise((done, fail) => win.setTimeout(() => {
      if (latest.get(url) !== turn) return;
      real(input, init).then(r => { if (latest.get(url) === turn) { latest.delete(url); done(r); } }, e => { if (latest.get(url) === turn) { latest.delete(url); fail(e); } });
    }, hold));
  };
}
module.exports = { cancelRepeats };
