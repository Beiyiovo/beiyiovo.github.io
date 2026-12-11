/* ============================================================
   sw.js — 离线缓存（Service Worker）

   为什么需要：GitHub Pages 对所有资源只发 `Cache-Control: max-age=600`
   （10 分钟）。超过 10 分钟，每个资源都要重新发一次带 ETag 的校验请求，
   28 个资源逐个往返，页面就明显变慢。这里的缓存把静态资源留在本地，
   第二次打开直接命中，不再联网。

   为什么不预缓存：install 阶段预缓存会和页面自己的加载抢带宽 ——
   首访时页面已经下过一遍，SW 再用 cache:'reload' 重下一遍，流量直接翻倍，
   反而让首屏更慢。所以 install 只做 skipWaiting，等页面加载完、用户空闲后，
   由页面用 postMessage 通知这里统一「预热」。那时浏览器 HTTP 缓存还热着
   （max-age=600 没过），预热几乎零成本。

   策略：
   - HTML 页面：网络优先，失败或超 3.5 秒回退缓存（保证内容永远是最新的）
   - 带 ?v=N 的资源：缓存优先。版本号变了 URL 就变了，所以缓存优先是安全的
   - 其余静态资源：缓存优先 + 后台更新（stale-while-revalidate），
     但缓存里的响应未满 6 小时就直接用，不发校验请求 —— 否则第二次打开
     要为几十个图片 / 字体各发一次 304，白等几百毫秒
   - 第三方（百度统计等）：不拦截
   - 同文件换版本后自动清掉旧版本，缓存不会无限增长
   ============================================================ */
const CACHE = 'beiyiovo-static-v1';
/* 已经被换掉、不再引用的资源：激活时顺手从缓存里清掉。
   下面这批是转 WebP 之前的原图（合计约 5 MB），老访客的缓存里还留着。 */
const LEGACY = [
  'assets/media/bgm/we-never.mp3',
  'assets/media/ep01-cover.jpg',
  'assets/media/interview-30.jpg',
  'assets/media/iot-ai.jpg',
  'assets/media/iot-api.jpg',
  'assets/media/iot-dashboard.jpg',
  'assets/media/letter-30.jpg',
  'assets/media/loading-30.jpg',
  'assets/media/mp-about.jpg',
  'assets/media/mp-device.jpg',
  'assets/media/mp-history.jpg',
  'assets/media/mp-live.jpg',
  'assets/media/oa-cover.jpg',
  'assets/media/p1-algo.png',
  'assets/media/p1-app-history.png',
  'assets/media/p1-app-main.png',
  'assets/media/p1-block.png',
  'assets/media/p1-device-hero.jpg',
  'assets/media/p1-device.jpg',
  'assets/media/p1-flow.png',
  'assets/media/p1-measure.jpg',
  'assets/media/p1-pcb.jpg',
  'assets/media/p1-system.jpg',
  'assets/media/p2-app.png',
  'assets/media/p2-cover.jpg',
  'assets/media/p2-oled.png',
  'assets/media/p2-schematic.jpg',
  'assets/media/sf-1.png',
  'assets/media/sf-2.png',
  'assets/media/sf-3.png',
  'assets/media/sf-4.png',
  'assets/media/sf-arch.jpg',
  'assets/media/sf-cover.jpg'
];
/* 未版本化资源多久之后才需要后台校验一次 */
const REVALIDATE_AFTER = 6 * 60 * 60 * 1000;
/* HTML 网络优先的等待上限：超过就先给缓存，别让整页卡在网络请求上 */
const HTML_TIMEOUT = 3500;

self.addEventListener('install', function (e) {
  /* 不做预缓存，立刻进入 active，避免和首屏抢带宽 */
  e.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () {
      return caches.open(CACHE).then(function (c) {
        return Promise.all(LEGACY.map(function (u) {
          return c.delete(new URL(u, self.location.origin).href);
        }));
      });
    }).then(function () { return self.clients.claim(); })
  );
});

/* 同一个文件换了 ?v=N 之后，把旧版本从缓存里删掉 */
function pruneOldVersions(cache, url) {
  let u;
  try { u = new URL(url); } catch (e) { return Promise.resolve(); }
  if (!u.searchParams.has('v')) return Promise.resolve();
  return cache.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      let ku;
      try { ku = new URL(k.url); } catch (e) { return null; }
      if (ku.pathname !== u.pathname) return null;
      if (ku.searchParams.get('v') === u.searchParams.get('v')) return null;
      return cache.delete(k);
    }));
  });
}

function put(req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return res;
  const copy = res.clone();
  /* 写缓存失败（配额满了、无痕模式、body 已被读过）不该冒到控制台，
     也不该影响这一次响应 —— 缓存只是加速，不是这条链路上的必要步骤。 */
  caches.open(CACHE).then(function (c) {
    return c.put(req, copy).then(function () { return pruneOldVersions(c, req.url); });
  }).catch(function () {});
  return res;
}

/* 缓存里的响应是否还「够新」：按响应头里的 Date 算，没到时间就不必联网校验 */
function freshEnough(res) {
  const date = res.headers.get('date');
  if (!date) return false;
  const t = Date.parse(date);
  return !isNaN(t) && (Date.now() - t) < REVALIDATE_AFTER;
}

/* 离线兜底页：网络和缓存都拿不到这一页时给出它。
   不引用任何外部资源（此时网络本来就不通），样式全部内联。 */
function offlinePage() {
  const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>离线 · 赖振雄的作品集</title><style>' +
    'html,body{margin:0;height:100%}' +
    'body{display:grid;place-items:center;background:#05070c;color:#eef3fa;' +
    'font:400 16px/1.8 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;' +
    'padding:24px;text-align:center}' +
    'h1{margin:0 0 6px;font-size:1.5rem;font-weight:600;letter-spacing:.02em}' +
    'p{margin:0 0 4px;color:#9fb0c6}' +
    '.en{color:#6b7d93;font-size:.86rem}' +
    'button{margin-top:22px;padding:10px 22px;border:1px solid rgba(150,180,220,.3);border-radius:999px;' +
    'background:transparent;color:#eef3fa;font:inherit;cursor:pointer}' +
    'button:hover{border-color:#5fd8f5;color:#5fd8f5}' +
    '</style></head><body><div>' +
    '<h1>网络连接已断开</h1>' +
    '<p>这一页还没有缓存过，所以现在打不开。</p>' +
    '<p class="en">You are offline, and this page has not been cached yet.</p>' +
    '<p class="en">Pages you have already opened are still available.</p>' +
    '<button type="button" onclick="location.reload()">重试 · Retry</button>' +
    '</div></body></html>';
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* 不拦截第三方（百度统计等）与非同源请求 */
  if (url.origin !== self.location.origin) return;

  /* 媒体的分段请求（Range）不拦截：缓存里存的是完整响应，
     直接返回给 Range 请求会让音频解码失败、首次点击播不出声。
     音频走浏览器自己的 HTTP 缓存，Range 由它正确处理。 */
  if (req.headers.has('range')) return;

  /* 视频 / 音频整文件也不进缓存：播放一律走 Range，上面那行已经放行，
     就算有浏览器整文件取，4.9 MB 存进去也用不上（下次播放仍走 Range 走网络），
     白占 Cache Storage。m4a 同理 —— 音频已经从 mp3 换成 m4a，
     漏掉这个后缀会让 SW 拦下 Range 请求，音频直接播不出来。 */
  if (/\.(mp4|mp3|m4a)$/i.test(url.pathname)) return;

  const isHtml = req.mode === 'navigate' ||
                 (req.headers.get('accept') || '').indexOf('text/html') > -1;

  if (isHtml) {
    /* 网络优先：保证页面内容永远最新；断网时回退缓存。
       缓存键去掉查询串，避免带时间戳 / 分享参数的 URL 各存一份。
       网络超过 HTML_TIMEOUT 还没回来就先给缓存：纯网络优先遇到 GitHub Pages 抽风时，
       整页会一直卡住 —— 跨文档视图过渡期间浏览器显示的是上一页的截图，
       新文档迟迟不到，看上去就是「点了没反应 / 进不去」。
       网络和缓存都没有时给一张离线页：什么都不给的话这个 Promise 永远不 settle，
       标签页会一直转圈，连浏览器自己的「无法访问此网站」都不会出现。 */
    const key = new Request(url.origin + url.pathname);
    e.respondWith(new Promise(function (resolve) {
      let settled = false;
      function take(res) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res || offlinePage());
      }
      function fromCache() {
        caches.match(key, { ignoreSearch: true }).then(take, function () { take(null); });
      }
      const timer = setTimeout(fromCache, HTML_TIMEOUT);
      fetch(req).then(function (res) {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { return c.put(key, copy); }).catch(function () {});
        }
        take(res);
      }).catch(fromCache);
    }));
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

  /* 其余：缓存优先，同时后台更新（缓存够新就跳过更新） */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit && freshEnough(hit)) return hit;
      const net = fetch(req).then(function (res) { return put(req, res); })
                           .catch(function () { return hit; });
      return hit || net;
    })
  );
});

/* 预热：页面空闲后把资源缓存下来。已在缓存里的跳过，不重复下载。
   用 waitUntil 把它算进 SW 的生命周期，否则浏览器随时可能在这个 Promise
   落地之前把 SW 停掉，预热就只做了一半。 */
self.addEventListener('message', function (e) {
  const data = e.data || {};
  if (data.type !== 'warm' || !Array.isArray(data.urls)) return;
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.keys().then(function (keys) {
        const have = {};
        keys.forEach(function (k) { have[k.url] = 1; });
        return Promise.all(data.urls.map(function (u) {
          let abs;
          try { abs = new URL(u, self.location.origin).href; } catch (err) { return null; }
          if (have[abs]) return null;
          /* 用默认缓存策略：命中浏览器 HTTP 缓存时不会真的走网络 */
          return c.add(new Request(u)).catch(function () {});
        }));
      });
    }).catch(function () {})
  );
});
