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

  function ensure() {
    if (audio) return audio;
    audio = new Audio();
    audio.src = SRC;
    audio.loop = true;
    audio.volume = 0.45;
    audio.preload = 'none';
    return audio;
  }

  function sync() {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.classList.toggle('is-loading', busy);
    var zh = playing ? '关闭背景音乐' : '播放背景音乐';
    var en = playing ? 'Mute background music' : 'Play background music';
    btn.setAttribute('aria-label', document.documentElement.dataset.lang === 'en' ? en : zh);
  }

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
    var p;
    try { p = a.play(); } catch (e) { p = null; }
    if (!p || typeof p.then !== 'function') {
      /* 老浏览器：play() 不返回 Promise，按同步成功处理 */
      busy = false;
      playing = true;
      sync();
      return;
    }
    p.then(function () {
      busy = false;
      playing = true;
      sync();
    }).catch(function () {
      /* 加载失败或被浏览器拒绝：保持静音态 */
      busy = false;
      playing = false;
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
