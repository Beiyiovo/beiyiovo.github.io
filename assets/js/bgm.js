/* ============================================================
   bgm.js — 背景音乐开关（首页《We Never》）

   - 默认关闭：浏览器禁止自动播放，必须由用户点击触发
   - 整首曲子（2 分 49 秒 / 6.47 MB）全站只下一份：页面加载完就以最低优先级
     整文件取成 Blob 放进内存，同时写进 Cache Storage（老访客直接命中，不联网）。
     点击时从这份内存里播 —— 零网络、零缓冲，播到一半不会卡。
   - 预热没完成就点击：先等这一份下载，绝不同时另开一路流式下载 ——
     两路并行会把带宽对半分，音频缓冲一断就是卡顿。
     等满 4 秒还没下完，才放弃预热改成边下边播（同一时刻仍然只有一路下载）。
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
  var WAIT = 4000;

  var audio = null;
  var playing = false;
  var busy = false;
  var blobUrl = null;
  var warmP = null;
  var warmAbort = null;

  function sync() {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.classList.toggle('is-loading', busy);
    var zh = playing ? '关闭背景音乐' : '播放背景音乐';
    var en = playing ? 'Mute background music' : 'Play background music';
    btn.setAttribute('aria-label', document.documentElement.dataset.lang === 'en' ? en : zh);
  }

  /* ---------- 预热：整首取成 Blob，同时写进 Cache Storage ---------- */
  function warm() {
    if (warmP) return warmP;
    var store = 'caches' in window;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    warmAbort = ctrl;
    var p = (store ? caches.match(ABS) : Promise.resolve(null))
      .then(function (res) {
        return res || fetch(ABS, ctrl ? { priority: 'low', signal: ctrl.signal } : { priority: 'low' });
      })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('bgm ' + (res && res.status));
        if (store) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { return c.put(ABS, copy); }).catch(function () {});
        }
        return res.blob();
      })
      .then(function (blob) {
        if (!blob || blob.size < 100000) throw new Error('bgm short read');
        blobUrl = URL.createObjectURL(blob);
        return blobUrl;
      });
    warmP = p;
    /* 失败后清掉，好让下一次点击重新试；预热失败本身不该报 unhandled rejection */
    p.catch(function () { if (warmP === p) warmP = null; });
    p.catch(function () {});
    return p;
  }

  /* 放弃预热：掐掉那一路下载，好让随后的流式播放独占带宽 */
  function abortWarm() {
    try { if (warmAbort) warmAbort.abort(); } catch (e) {}
    warmAbort = null;
    warmP = null;
  }

  /* 出错的 media 元素要整个丢掉：同一个元素带着坏 src 再点，也可能继续失败 */
  function reset() {
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    } catch (e) {}
    audio = null;
  }

  function start(src, done) {
    if (!audio) audio = new Audio();
    /* src 相同就不重设：重设会把进度打回 0 */
    if (audio.src !== src) audio.src = src;
    audio.loop = true;
    audio.volume = 0.45;
    audio.preload = 'auto';

    var settled = false;
    /* 兜底：play() 的 Promise 偶尔会一直挂着（比如解码器卡住）。
       超过 25 秒没结果就放开 busy，否则按钮会永久失效。 */
    var guard = setTimeout(function () {
      if (settled) return;
      settled = true;
      reset();
      done(false);
    }, 25000);

    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      if (!ok) reset();
      done(ok);
    }

    var p;
    try { p = audio.play(); } catch (e) { p = null; }
    /* 老浏览器：play() 不返回 Promise，按同步成功处理 */
    if (!p || typeof p.then !== 'function') { finish(true); return; }
    p.then(function () { finish(true); }, function () { finish(false); });
  }

  btn.addEventListener('click', function () {
    if (busy) return;

    if (playing) {
      audio.pause();
      playing = false;
      sync();
      return;
    }

    busy = true;
    sync();

    var done = function (ok) {
      busy = false;
      playing = ok;
      sync();
    };

    /* 整首已经在内存里，或者已经有一个播过的元素：直接播，零网络 */
    if (blobUrl) { start(blobUrl, done); return; }
    if (audio && audio.src) { start(audio.src, done); return; }

    /* 预热还在跑：等这一份下载，不另开一路 */
    var started = false;
    var guard = setTimeout(function () {
      if (started) return;
      started = true;
      abortWarm();
      start(ABS, done);
    }, WAIT);

    warm().then(function (url) {
      if (started) return;
      started = true;
      clearTimeout(guard);
      start(url, done);
    }, function () {
      if (started) return;
      started = true;
      clearTimeout(guard);
      /* 下载彻底失败才退回流式播放 */
      start(ABS, done);
    });
  });

  /* 页面切到后台时暂停，回来时恢复 —— 避免离开标签页还在响 */
  document.addEventListener('visibilitychange', function () {
    if (!audio || !playing) return;
    if (document.hidden) audio.pause();
    else audio.play().catch(function () {});
  });

  if (location.search.indexOf('static=1') === -1) {
    if (document.readyState === 'complete') setTimeout(warm, 600);
    else window.addEventListener('load', function () { setTimeout(warm, 600); });
  }

  sync();
})();
