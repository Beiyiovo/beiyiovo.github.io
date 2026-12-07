/* ============================================================
   sw.js — 离线缓存（Service Worker）

   为什么需要：GitHub Pages 对所有资源只发 `Cache-Control: max-age=600`
   （10 分钟）。超过 10 分钟，每个资源都要重新发一次带 ETag 的校验请求，
   27 个资源逐个往返，页面就明显变慢。这里的缓存把静态资源留在本地，
   第二次打开直接命中，不再联网。

   策略：
   - HTML 页面：网络优先，失败回退缓存（保证内容永远是最新的）
   - 带 ?v=N 的资源：缓存优先。版本号变了 URL 就变了，所以缓存优先是安全的
   - 其余静态资源：缓存优先 + 后台更新（stale-while-revalidate）
   - 第三方（百度统计等）：不拦截

   预热：页面首屏渲染完、用户空闲后，用 postMessage 通知这里把
   球带缩略图 / 预览图 / 地球贴图也缓存下来，之后滚到那些区域就是秒开。
   ============================================================ */
const CACHE = 'beiyiovo-static-v1';

/* 首屏关键资源：安装时就缓存，保证第二次打开首屏零网络 */
const CORE = [
  './',
  'index.html',
  'assets/css/main.css?v=25',
  'assets/css/cosmic.css?v=47',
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

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* 单个资源失败不该让整次安装失败 */
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function put(req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return res;
  const copy = res.clone();
  caches.open(CACHE).then(function (c) {
    c.put(req, copy);
    pruneOldVersions(c, req.url);
  });
  return res;
}

/* 同一个文件换了 ?v=N 之后，把旧版本从缓存里删掉，避免缓存无限增长 */
function pruneOldVersions(cache, url) {
  let u;
  try { u = new URL(url); } catch (e) { return; }
  if (!u.searchParams.has('v')) return;
  cache.keys().then(function (keys) {
    keys.forEach(function (k) {
      let ku;
      try { ku = new URL(k.url); } catch (e) { return; }
      if (ku.pathname !== u.pathname) return;
      if (ku.searchParams.get('v') === u.searchParams.get('v')) return;
      cache.delete(k);
    });
  });
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* 不拦截第三方（百度统计等）与非同源请求 */
  if (url.origin !== self.location.origin) return;

  const isHtml = req.mode === 'navigate' ||
                 (req.headers.get('accept') || '').indexOf('text/html') > -1;

  if (isHtml) {
    /* 网络优先：保证页面内容永远最新；断网时回退缓存 */
    e.respondWith(
      fetch(req).then(function (res) { return put(req, res); })
                 .catch(function () { return caches.match(req); })
    );
    return;
  }

  if (url.searchParams.has('v')) {
    /* 版本化资源：缓存优先。改版本号 = 换 URL = 自动失效 */
    e.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { return put(req, res); });
      })
    );
    return;
  }

  /* 其余：缓存优先，同时后台更新 */
  e.respondWith(
    caches.match(req).then(function (hit) {
      const net = fetch(req).then(function (res) { return put(req, res); })
                           .catch(function () { return hit; });
      return hit || net;
    })
  );
});

/* 预热：页面空闲后把次要资源也缓存下来 */
self.addEventListener('message', function (e) {
  const data = e.data || {};
  if (data.type !== 'warm' || !Array.isArray(data.urls)) return;
  caches.open(CACHE).then(function (c) {
    data.urls.forEach(function (u) {
      c.add(new Request(u, { cache: 'no-cache' })).catch(function () {});
    });
  });
});
