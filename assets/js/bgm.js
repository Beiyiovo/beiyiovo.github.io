/* ============================================================
   bgm.js — 背景音乐开关

   - 默认关闭：浏览器禁止自动播放，必须由用户点击触发
   - 音频元素在第一次点击时才创建（preload="none"），
     不点就完全不下载，不影响首屏
   - 循环播放；切到别的页面会停（静态站点无法跨页面保持同一个 audio）
   ============================================================ */
(function () {
  'use strict';

  var btn = document.querySelector('.bgm-btn');
  if (!btn) return;

  var SRC = 'assets/media/bgm/we-never.mp3';
  var audio = null;
  var playing = false;
  var busy = false;
  var warmed = false;

  function ensure() {
    if (audio) return audio;
    audio = new Audio();
    audio.src = SRC;
    audio.loop = true;
    audio.volume = 0.45;
    audio.preload = 'auto';
    return audio;
  }

  function sync() {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.classList.toggle('is-loading', busy);
    var zh = playing ? '关闭背景音乐' : '播放背景音乐';
    var en = playing ? 'Mute background music' : 'Play background music';
    btn.setAttribute('aria-label', document.documentElement.dataset.lang === 'en' ? en : zh);
  }

  /* ---------- 后台预热：空闲后把音频拉进缓存，点的时候就是秒开 ----------
     音频 2.3 MB，不预热的话点下去要等下载完才出声（慢网下几十秒）。
     预热放在首屏渲染完、用户空闲 8 秒之后，用低优先级 fetch，
     不和首屏抢带宽；不点音乐的人只是多了一次后台下载。 */
  function warm() {
    if (warmed) return;
    warmed = true;
    try {
      fetch(SRC, { priority: 'low' }).catch(function () {});
    } catch (e) {
      var x = new XMLHttpRequest();
      x.open('GET', SRC);
      x.send();
    }
  }
  function idle(fn) {
    if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 12000 });
    else setTimeout(fn, 8000);
  }
  window.addEventListener('load', function () {
    setTimeout(function () { idle(warm); }, 8000);
  });

  btn.addEventListener('click', function () {
    if (busy) return;
    var a = ensure();

    if (playing) {
      a.pause();
      playing = false;
      sync();
      return;
    }

    busy = true;
    sync();
    var settled = false;
    /* 兜底：play() 的 Promise 偶尔会一直挂着（比如解码器卡住）。
       超过 12 秒没结果就放开 busy，否则按钮会永久失效。 */
    var guard = setTimeout(function () {
      if (settled) return;
      settled = true;
      busy = false;
      playing = false;
      sync();
    }, 12000);

    var p;
    try { p = a.play(); } catch (e) { p = null; }
    if (!p || typeof p.then !== 'function') {
      /* 老浏览器：play() 不返回 Promise，按同步成功处理 */
      settled = true;
      clearTimeout(guard);
      busy = false;
      playing = true;
      sync();
      return;
    }
    p.then(function () {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      busy = false;
      playing = true;
      sync();
    }).catch(function () {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      /* 加载失败或被浏览器拒绝：把元素重置掉再让用户重试，
         否则同一个出错的 media 元素再点也可能继续失败。 */
      busy = false;
      playing = false;
      try {
        a.pause();
        a.removeAttribute('src');
        a.load();
      } catch (e) {}
      audio = null;
      sync();
    });
  });

  /* 页面切到后台时暂停，回来时恢复 —— 避免离开标签页还在响 */
  document.addEventListener('visibilitychange', function () {
    if (!audio || !playing) return;
    if (document.hidden) audio.pause();
    else audio.play().catch(function () {});
  });

  sync();
})();
