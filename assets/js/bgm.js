/* ============================================================
   bgm.js — 背景音乐开关（首页《We Never》）

   - 默认关闭：浏览器禁止自动播放，必须由用户点击触发
   - 曲子已压到 98 kbps（2.1 MB，原 320 kbps / 6.8 MB），播起来只占 12 KB/s。
     页面加载完就把 audio 的 preload 打开，让浏览器自己边下边缓冲；点下去那一刻
     通常已经缓冲好几秒，play() 立刻就响。
   - 不再「整首取成 Blob 再播」：那套在好网络上确实零延迟，但在 40 KB/s 的链路上
     要等 3 分钟才下完，用户看到的就是永远转圈、永远播不出来。边下边播只要 1 秒
     缓冲就能出声，之后 12 KB/s 的消耗远低于链路速度，不会卡。
   - 循环播放；切到别的页面会停（静态站点无法跨页面保持同一个 audio）
   ============================================================ */
(function () {
  'use strict';

  var btn = document.querySelector('.bgm-btn');
  if (!btn) return;

  var SRC = 'assets/media/bgm/we-never-full.m4a';

  var audio = new Audio();
  audio.loop = true;
  audio.volume = 0.45;
  audio.preload = 'auto';

  var armed = false;    // src 已挂上，浏览器在后台缓冲
  var playing = false;
  var pending = false;  // play() 还没定论
  var shown = false;    // 超过 250 毫秒还没响，才显示载入态

  function sync() {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.classList.toggle('is-loading', pending && shown);
    var zh = playing ? '关闭背景音乐' : '播放背景音乐';
    var en = playing ? 'Mute background music' : 'Play background music';
    btn.setAttribute('aria-label', document.documentElement.dataset.lang === 'en' ? en : zh);
  }

  function arm() {
    if (armed) return;
    armed = true;
    audio.src = SRC;
    audio.load();
  }

  /* 出错的 media 元素要整个丢掉：同一个元素带着坏 src 再点，也可能继续失败 */
  function reset() {
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
    armed = false;
  }

  btn.addEventListener('click', function () {
    if (pending) return;

    if (playing) {
      audio.pause();
      playing = false;
      sync();
      return;
    }

    arm();
    pending = true;
    var shownTimer = setTimeout(function () { shown = true; sync(); }, 250);
    /* 兜底：play() 的 Promise 偶尔会一直挂着（比如解码器卡住）。
       超过 25 秒没结果就放开，否则按钮会永久失效。 */
    var guard = setTimeout(function () { finish(false); }, 25000);

    function finish(ok) {
      if (!pending) return;
      pending = false;
      shown = false;
      clearTimeout(shownTimer);
      clearTimeout(guard);
      if (!ok) reset();
      playing = ok;
      sync();
    }

    var p;
    try { p = audio.play(); } catch (e) { p = null; }
    /* 老浏览器：play() 不返回 Promise，按同步成功处理 */
    if (!p || typeof p.then !== 'function') { finish(true); return; }
    p.then(function () { finish(true); }, function () { finish(false); });
  });

  /* 页面切到后台时暂停，回来时恢复 —— 避免离开标签页还在响。
     恢复被拒（浏览器策略、元素已坏）时按钮要如实灭掉，不能亮着装还在播。 */
  document.addEventListener('visibilitychange', function () {
    if (!playing) return;
    if (document.hidden) audio.pause();
    else audio.play().catch(function () { playing = false; sync(); });
  });

  /* 切语言时按钮的 aria-label 要跟着换。链式保留前一个钩子 —— app.js 只认一个
     __onLangChange，新脚本直接赋值会把前面注册的悄悄吞掉。 */
  var prevOnLang = window.__onLangChange;
  window.__onLangChange = function (l) {
    if (prevOnLang) { try { prevOnLang(l); } catch (e) {} }
    sync();
  };

  /* 等首屏下完再开始缓冲音乐，不跟图片抢带宽 */
  if (location.search.indexOf('static=1') === -1) {
    if (document.readyState === 'complete') setTimeout(arm, 600);
    else window.addEventListener('load', function () { setTimeout(arm, 600); });
  }

  sync();
})();
