/* ============================================================
   sw-register.js — 注册 Service Worker 并在空闲时预热

   - 用绝对路径 /sw.js：项目页在 /projects/ 下，相对路径会解析成 /projects/sw.js
   - ?static=1（QA 截图模式）不注册，避免影响比对
   - 不在 install 阶段预缓存（会和首屏抢带宽）；改为页面加载完、用户空闲 3 秒后
     一次性把首屏资源 + 次要资源交给 SW 预热。此时浏览器 HTTP 缓存还热着
     （GitHub Pages 的 max-age=600 未过期），预热几乎不产生真实网络流量。
   ============================================================ */
(function () {
  'use strict';

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== '127.0.0.1' &&
      location.hostname !== 'localhost') return;
  if (location.search.indexOf('static=1') > -1) return;

  /* 首屏资源：首访时页面自己已经下过一遍，但那时 SW 还没接管，
     所以不会被 fetch 处理器捕获 —— 需要在这里补缓存。
     清单直接从这个页面的 DOM 里读（样式 / 脚本 / 预加载 / modulepreload），
     换页面、加页面都不用再手改，也不会给某个页面预热它用不到的文件
     （首页不加载 GSAP，就不会再为它多下 118 KB）。 */
  function core() {
    var urls = [
      /* 字体只在 CSS 里引用，DOM 里看不到，单独列出 */
      'assets/fonts/noto-sans-sc-vf.woff2',
      'assets/fonts/cascadia-code.woff2'
    ];
    var els = document.querySelectorAll(
      'link[rel="stylesheet"][href], link[rel="modulepreload"][href], ' +
      'link[rel="preload"][href], script[src]'
    );
    for (var i = 0; i < els.length; i++) {
      var u = els[i].getAttribute('href') || els[i].getAttribute('src');
      if (u && /(^|\/)assets\//.test(u)) urls.push(u);
    }
    return urls;
  }

  /* 次要资源：球带缩略图、悬停预览图、地球贴图。
     预热后滚到这些区域是秒开，不用等网络。 */
  function secondary() {
    var urls = [];
    var dome = document.querySelectorAll('.dome-img img[data-src]');
    for (var i = 0; i < dome.length; i++) urls.push(dome[i].getAttribute('data-src'));
    var rows = document.querySelectorAll('.cat-row[data-img]');
    for (var j = 0; j < rows.length; j++) urls.push(rows[j].getAttribute('data-img'));
    /* 地球贴图只有首页有星球组件才用得到 */
    if (document.getElementById('planetCanvas')) {
      var earth = ['earth_day', 'earth_night', 'earth_bump', 'earth_water', 'earth_clouds'];
      for (var k = 0; k < earth.length; k++) urls.push('assets/media/cosmos/' + earth[k] + '.jpg');
    }
    /* 背景音乐不在这里预热：它有 2 MB，而且只有点了按钮才播，
       预热等于替所有访客白下。bgm.js 自己等首屏下完再挂 src。 */
    return urls;
  }

  function idle(fn) {
    if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 5000 });
    else setTimeout(fn, 3000);
  }

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(function (reg) {
      idle(function () {
        var worker = navigator.serviceWorker.controller || reg.active;
        if (!worker) {
          /* 刚装好还没接管：等它 active 再发 */
          navigator.serviceWorker.ready.then(function (r) { send(r.active); });
          return;
        }
        send(worker);
      });
    }).catch(function () { /* 注册失败不影响页面，静默降级 */ });
  });

  function send(worker) {
    if (!worker) return;
    var all = core().concat(secondary());
    var seen = {}, list = [];
    for (var i = 0; i < all.length; i++) {
      if (!all[i]) continue;
      /* 统一成根相对路径：项目页的 ../assets/… 在 SW 里按 /sw.js 解析容易错 */
      var abs;
      try { abs = new URL(all[i], location.href); } catch (e) { continue; }
      if (abs.origin !== location.origin) continue;
      var key = abs.pathname + abs.search;
      if (seen[key]) continue;
      seen[key] = 1;
      list.push(key);
    }
    /* 分批，避免一次塞太多 */
    var n = 0, BATCH = 14;
    (function step() {
      var slice = list.slice(n, n + BATCH);
      if (!slice.length) return;
      worker.postMessage({ type: 'warm', urls: slice });
      n += BATCH;
      setTimeout(step, 500);
    })();
  }
})();
