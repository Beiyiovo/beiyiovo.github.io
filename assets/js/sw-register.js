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
     所以不会被 fetch 处理器捕获 —— 需要在这里补缓存。 */
  var CORE = [
    'assets/css/main.css?v=25',
    'assets/css/cosmic.css?v=48',
    'assets/js/app.js?v=25',
    'assets/js/planet.js?v=103',
    'assets/js/cosmic.js?v=8',
    'assets/js/dome.js?v=7',
    'assets/js/visuals.js?v=32',
    'assets/vendor/gsap/gsap.min.js?v=25',
    'assets/vendor/gsap/ScrollTrigger.min.js?v=25',
    'assets/fonts/noto-sans-sc-vf.woff2',
    'assets/fonts/cascadia-code.woff2',
    'assets/vendor/three/three.module.min.js',
    'assets/vendor/three/addons/postprocessing/EffectComposer.js',
    'assets/vendor/three/addons/postprocessing/RenderPass.js',
    'assets/vendor/three/addons/postprocessing/UnrealBloomPass.js',
    'assets/vendor/three/addons/postprocessing/OutputPass.js'
  ];

  /* 次要资源：球带缩略图、悬停预览图、地球贴图。
     预热后滚到这些区域是秒开，不用等网络。 */
  function secondary() {
    var urls = [];
    var dome = document.querySelectorAll('.dome-img img[data-src]');
    for (var i = 0; i < dome.length; i++) urls.push(dome[i].getAttribute('data-src'));
    var rows = document.querySelectorAll('.cat-row[data-img]');
    for (var j = 0; j < rows.length; j++) urls.push(rows[j].getAttribute('data-img'));
    var earth = ['earth_day', 'earth_night', 'earth_bump', 'earth_water', 'earth_clouds'];
    for (var k = 0; k < earth.length; k++) urls.push('assets/media/cosmos/' + earth[k] + '.jpg');
    /* 背景音乐也预热：点音乐按钮时不用等下载 */
    urls.push('assets/media/bgm/we-never.mp3');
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
    var all = CORE.concat(secondary());
    var seen = {}, list = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i] && !seen[all[i]]) { seen[all[i]] = 1; list.push(all[i]); }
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
