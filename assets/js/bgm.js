/* ============================================================
   bgm.js — 背景音乐开关

   - 默认关闭：浏览器禁止自动播放，必须由用户点击触发
   - 整首曲子（2 分 49 秒 / 6.47 MB）在页面加载后拉进内存，
     点击时用 blob URL 播放：零网络、零缓冲，不会播到一半卡顿。
     先查 Cache Storage，老访客一进页面就已经是热的。
   - 预热还没完成就点击：退回直接播 URL（边下边播），不干等
   - 循环播放；切到别的页面会停（静态站点无法跨页面保持同一个 audio）
   ============================================================ */
(function () {
  'use strict';

  var btn = document.querySelector('.bgm-btn');
  if (!btn) return;

  var SRC = 'assets/media/bgm/we-never-full.mp3';
  var ABS = new URL(SRC, document.baseURI).href;
  /* 必须和 sw.js 里的 CACHE 同名，否则 SW 更新时会把这里写的缓存清掉 */
  var CACHE = 'beiyiovo-static-v1';
  var audio = null;
  var playing = false;
  var busy = false;
  var blobUrl = null;
  var warming = false;

  function ensure() {
    if (audio) return audio;
    audio = new Audio();
    audio.src = blobUrl || ABS;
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

  /* ---------- 预热：整首拉进内存，点的时候直接播 ----------
     音频走 Range 请求，Service Worker 不拦截，播放只能靠浏览器自己的
     HTTP 缓存 —— 而 GitHub Pages 只给 max-age=600，过 10 分钟就白预热。
     所以这里自己把完整文件取成 Blob 存内存，同时写进 Cache Storage，
     下次打开直接命中缓存、不再联网。 */
  function warm() {
    if (warming) return;
    warming = true;
    var store = 'caches' in window;
    var hit = store ? caches.match(ABS) : Promise.resolve(null);
    hit.then(function (res) {
      if (res) return res.blob();
      return fetch(ABS, { priority: 'low' }).then(function (net) {
        if (!net.ok) throw new Error('bgm ' + net.status);
        if (store) {
          var copy = net.clone();
          caches.open(CACHE).then(function (c) { c.put(ABS, copy); }).catch(function () {});
        }
        return net.blob();
      });
    }).then(function (blob) {
      /* 用户已经先点了（正在流式播放）就不用再占一份内存 */
      if (!blob || blob.size < 100000 || audio) return;
      blobUrl = URL.createObjectURL(blob);
    }).catch(function () { /* 预热失败：点击时退回流式播放 */ });
  }

  if (location.search.indexOf('static=1') === -1) {
    window.addEventListener('load', function () { setTimeout(warm, 1500); });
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
