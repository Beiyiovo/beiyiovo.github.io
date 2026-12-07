/* ============================================================
   sw-register.js — 注册 Service Worker 并在空闲时预热次要资源

   - 用绝对路径 /sw.js：项目页在 /projects/ 下，相对路径会解析成 /projects/sw.js
   - ?static=1（QA 截图模式）不注册，避免影响比对
   - 首屏渲染完、用户空闲 3 秒后才预热，不和首屏抢带宽
   ============================================================ */
(function () {
  'use strict';

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== '127.0.0.1' &&
      location.hostname !== 'localhost') return;
  if (location.search.indexOf('static=1') > -1) return;

  /* 次要资源：球带缩略图、悬停预览图、地球贴图。
     预热后滚到这些区域是秒开，不用等网络。 */
  function warmList() {
    var urls = [];
    var dome = document.querySelectorAll('.dome-img img[data-src]');
    for (var i = 0; i < dome.length; i++) urls.push(dome[i].getAttribute('data-src'));
    var rows = document.querySelectorAll('.cat-row[data-img]');
    for (var j = 0; j < rows.length; j++) urls.push(rows[j].getAttribute('data-img'));
    var earth = ['earth_day', 'earth_night', 'earth_bump', 'earth_water', 'earth_clouds'];
    for (var k = 0; k < earth.length; k++) urls.push('assets/media/cosmos/' + earth[k] + '.jpg');
    /* 去重 */
    var seen = {}, out = [];
    for (var n = 0; n < urls.length; n++) {
      if (urls[n] && !seen[urls[n]]) { seen[urls[n]] = 1; out.push(urls[n]); }
    }
    return out;
  }

  function idle(fn) {
    if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 3000);
  }

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(function () {
      /* 页面已经在 SW 控制下（或刚装好）之后，空闲时预热 */
      idle(function () {
        var reg = navigator.serviceWorker;
        var worker = reg.controller || (reg.ready && reg.ready.then(function (r) { return r.active; }));
        if (!worker) return;
        Promise.resolve(worker).then(function (w) {
          if (!w) return;
          var urls = warmList();
          /* 分批，避免一次塞太多 */
          var i = 0, BATCH = 12;
          (function step() {
            var slice = urls.slice(i, i + BATCH);
            if (!slice.length) return;
            w.postMessage({ type: 'warm', urls: slice });
            i += BATCH;
            setTimeout(step, 400);
          })();
        });
      });
    }).catch(function () { /* 注册失败不影响页面，静默降级 */ });
  });
})();
