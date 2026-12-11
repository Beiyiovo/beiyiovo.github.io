/* ============================================================
   dome.js — 3D 球带照片画廊（原生移植，零构建、无 React、无 three.js）
   蓝本：ReactBits DomeGallery（MIT + Commons Clause），算法与 CSS 3D 结构
         移植为原生 JS；瓦片布局 / 拖拽惯性 / 自转 / 点击放大均为本文件实现。

   球面几何：items 以 rotateY(θ) rotateX(φ) translateZ(R) 贴在单位球上，
   .dome-sphere 整体 translateZ(-R) 后再 rotateX/rotateY，
   perspective = 2R —— 最近的一排在屏幕平面，最远一排缩到 0.5 倍。

   降级：?static=1 / prefers-reduced-motion / 无 CSS 3D → 不初始化，
         页面退化为纯照片网格（CSS 兜底），内容完整可点。
   ============================================================ */
(function () {
  'use strict';

  var root = document.getElementById('dome');
  if (!root) return;

  var STATIC = location.search.indexOf('static=1') > -1;
  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* CSS 3D 支持检测：不支持就退化为网格 */
  var no3d = typeof document.body.style.transformStyle !== 'string' &&
             typeof document.body.style.webkitTransformStyle !== 'string';

  /* 降级模式仍然要建瓦片：网格兜底依赖同一批 DOM，只是不要 3D 旋转与交互 */
  var FALLBACK = STATIC || reduced || no3d;

  /* ---------- 项目元数据（文案与 index.html 的 ARCHIVE 列表一致） ---------- */
  var PROJECTS = {
    'health-assistant': {
      href: 'projects/health-assistant.html',
      zh: '四参数生理监测终端 + 微信小程序',
      en: 'Four-parameter Health Monitor + WeChat Mini Program'
    },
    'iot-llm-platform': {
      href: 'projects/iot-llm-platform.html',
      zh: 'IoT 设备接入与智能诊断平台',
      en: 'IoT Access and AI Diagnosis Platform'
    },
    'infusion-monitor': {
      href: 'projects/infusion-monitor.html',
      zh: '输液状态无线监测装置',
      en: 'Infusion Status Monitor'
    },
    'smart-fridge': {
      href: 'projects/smart-fridge.html',
      zh: 'SmartFridge 智能冰箱 App',
      en: 'SmartFridge — Food Management App'
    },
    'shorts': {
      href: 'shorts.html',
      zh: '短片 · AI 结对开发实录',
      en: 'Shorts — AI Pair-Programming Sessions'
    }
  };

  /* ---------- 照片清单：全部来自 assets/media/ 的真实项目素材 ----------
     src  是原图（放大层用）；thumb 是 tools/make_dome_thumbs.py 生成的 420x420
     缩略图（瓦片用）。33 张原图合计约 5.3 MB，缩略图合计约 376 KB。 */
  var PHOTOS = [
    /* 毕设一 · 健康助手 */
    { src: 'assets/media/p1-device-hero.webp', proj: 'health-assistant', tag: 'PCB-01' },
    { src: 'assets/media/p1-device.webp', proj: 'health-assistant', tag: 'BOARD' },
    { src: 'assets/media/p1-pcb.webp', proj: 'health-assistant', tag: 'LAYOUT' },
    { src: 'assets/media/p1-block.webp', proj: 'health-assistant', tag: 'BLOCK' },
    { src: 'assets/media/p1-system.webp', proj: 'health-assistant', tag: 'SYSTEM' },
    { src: 'assets/media/p1-flow.webp', proj: 'health-assistant', tag: 'FLOW' },
    { src: 'assets/media/p1-algo.webp', proj: 'health-assistant', tag: 'ALGO' },
    { src: 'assets/media/p1-measure.webp', proj: 'health-assistant', tag: 'MEASURE' },
    { src: 'assets/media/p1-app-main.webp', proj: 'health-assistant', tag: 'APP' },
    { src: 'assets/media/p1-app-history.webp', proj: 'health-assistant', tag: 'HISTORY' },
    { src: 'assets/media/p1-app-hero.webp', proj: 'health-assistant', tag: 'MINI-APP' },
    { src: 'assets/media/mp-live.webp', proj: 'health-assistant', tag: 'LIVE' },
    { src: 'assets/media/mp-device.webp', proj: 'health-assistant', tag: 'DEVICE' },
    { src: 'assets/media/mp-history.webp', proj: 'health-assistant', tag: 'LOG' },
    { src: 'assets/media/mp-about.webp', proj: 'health-assistant', tag: 'ABOUT' },
    /* 毕设二 · 输液监测 */
    { src: 'assets/media/p2-cover.webp', proj: 'infusion-monitor', tag: '±0.1 G' },
    { src: 'assets/media/p2-app.webp', proj: 'infusion-monitor', tag: 'APP' },
    { src: 'assets/media/p2-oled.webp', proj: 'infusion-monitor', tag: 'OLED' },
    { src: 'assets/media/p2-schematic.webp', proj: 'infusion-monitor', tag: 'SCHEMATIC' },
    /* IoT + LLM 平台 */
    { src: 'assets/media/iot-dashboard.webp', proj: 'iot-llm-platform', tag: 'DASHBOARD' },
    { src: 'assets/media/iot-ai.webp', proj: 'iot-llm-platform', tag: 'DIAGNOSIS' },
    { src: 'assets/media/iot-api.webp', proj: 'iot-llm-platform', tag: 'API' },
    { src: 'assets/media/oa-cover.webp', proj: 'iot-llm-platform', tag: 'OA' },
    /* SmartFridge */
    { src: 'assets/media/sf-cover.webp', proj: 'smart-fridge', tag: '92 SEC' },
    { src: 'assets/media/sf-arch.webp', proj: 'smart-fridge', tag: 'ARCH' },
    { src: 'assets/media/sf-1.webp', proj: 'smart-fridge', tag: 'SCREEN 01' },
    { src: 'assets/media/sf-2.webp', proj: 'smart-fridge', tag: 'SCREEN 02' },
    { src: 'assets/media/sf-3.webp', proj: 'smart-fridge', tag: 'SCREEN 03' },
    { src: 'assets/media/sf-4.webp', proj: 'smart-fridge', tag: 'SCREEN 04' },
    /* 短片 */
    { src: 'assets/media/tunnel-29.webp', proj: 'shorts', tag: 'EP.01' },
    { src: 'assets/media/interview-30.webp', proj: 'shorts', tag: 'EP.02' },
    { src: 'assets/media/letter-30.webp', proj: 'shorts', tag: 'EP.03' },
    { src: 'assets/media/loading-30.webp', proj: 'shorts', tag: 'EP.04' },
    { src: 'assets/media/ep01-cover.webp', proj: 'shorts', tag: 'EP.05' }
  ];

  /* 缩略图路径：assets/media/<name>.<ext> -> assets/media/dome/<name>.webp */
  function thumbOf(src) {
    var base = src.split('/').pop().replace(/\.[a-z0-9]+$/i, '');
    return 'assets/media/dome/' + base + '.webp';
  }

  var sphere = document.getElementById('domeSphere');
  var stage = root.querySelector('.dome-stage');
  if (!sphere || !stage) return;

  /* ---------- 构建球面瓦片 ---------- */
  /* 16 列 × 4 行 = 64 槽位，34 张照片循环铺满：球带连续不露洞，
     转动时任何角度都有内容。行距与列距相等（2*unit），瓦片取弧长的 0.88 倍留缝。 */
  var SEGMENTS = 16;
  var ROWS = [-3, -1, 1, 3];
  var unit = 360 / SEGMENTS / 2;

  function buildItems() {
    var frag = document.createDocumentFragment();
    var idx = 0;
    for (var c = 0; c < SEGMENTS; c++) {
      var offsetX = -(SEGMENTS - 1) + c * 2;   /* -15 .. 15，步长 2 */
      for (var r = 0; r < ROWS.length; r++) {
        var p = PHOTOS[idx % PHOTOS.length];
        idx++;

        var a = document.createElement('a');
        a.className = 'dome-item';
        a.href = PROJECTS[p.proj].href;
        a.setAttribute('data-proj', p.proj);
        a.setAttribute('data-src', p.src);
        a.setAttribute('data-tag', p.tag);
        a.setAttribute('aria-label', PROJECTS[p.proj].zh + ' · ' + p.tag);
        a.style.setProperty('--ox', String(offsetX));
        a.style.setProperty('--oy', String(ROWS[r]));

        var inner = document.createElement('span');
        inner.className = 'dome-img';

        var img = document.createElement('img');
        /* 不能用 loading="lazy"：瓦片的布局位置在 -999px（靠 3D 变换才出现在屏幕上），
           浏览器会把它们判定为远离视口而永不加载。改为由 IntersectionObserver
           在球带接近视口时统一注入 src。 */
        img.setAttribute('data-src', thumbOf(p.src));
        img.alt = '';
        img.decoding = 'async';
        inner.appendChild(img);

        var cap = document.createElement('span');
        cap.className = 'dome-tag';
        cap.textContent = p.tag;
        inner.appendChild(cap);

        a.appendChild(inner);
        frag.appendChild(a);
      }
    }
    sphere.appendChild(frag);
    return idx;
  }

  var count = buildItems();

  /* ---------- 图片注入：球带接近视口时加载，由镜头中心向外依次铺开 ----------
     33 张缩略图合计约 376 KB，不进首屏；也不能靠 loading="lazy"（见上）。
     球带进入视口前 600px 就开始加载，并且按列离镜头中心的角度排序，
     让观众最先看到的正面先出图，而不是从侧面开始填。 */
  var imgsLoaded = false;
  function loadImages() {
    if (imgsLoaded) return;
    imgsLoaded = true;
    var list = [].slice.call(sphere.querySelectorAll('img[data-src]'));
    /* 按所属列的 |offsetX| 升序：0 是正对镜头的那一列 */
    list.sort(function (a, b) {
      var ax = Math.abs(Number(a.parentNode.parentNode.style.getPropertyValue('--ox')) || 0);
      var bx = Math.abs(Number(b.parentNode.parentNode.style.getPropertyValue('--ox')) || 0);
      return ax - bx;
    });
    var i = 0;
    var BATCH = 8;
    (function step() {
      var end = Math.min(i + BATCH, list.length);
      for (; i < end; i++) {
        list[i].src = list[i].getAttribute('data-src');
        list[i].removeAttribute('data-src');
      }
      if (i < list.length) setTimeout(step, 70);
    })();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (ents, obs) {
      if (ents[0].isIntersecting) { loadImages(); obs.disconnect(); }
    }, { rootMargin: '600px 0px' }).observe(root);
  } else {
    loadImages();
  }

  /* 降级：只保留照片网格，不跑 3D 旋转与交互 */
  if (FALLBACK) {
    loadImages();
    root.classList.add('is-fallback');
    return;
  }
  root.classList.add('is-ready');

  /* ---------- 尺寸：半径随容器自适应 ---------- */
  var radius = 520;
  function layout() {
    var cr = stage.getBoundingClientRect();
    var w = Math.max(1, cr.width), h = Math.max(1, cr.height);
    var minDim = Math.min(w, h);
    /* 投影半径 ≈ 0.707 * R（perspective = 2R 时）。取 R = 0.89 * minDim，
       让球带略大于舞台高度，上下由 .dome-fade 淡出。 */
    radius = Math.max(200, minDim * 0.89);
    root.style.setProperty('--radius', Math.round(radius) + 'px');
    root.style.setProperty('--segments', String(SEGMENTS));
  }
  layout();

  /* ---------- 旋转状态 ---------- */
  var rot = { x: -6, y: 0 };
  var vel = { x: 0, y: 0 };
  var dragging = false, moved = false;
  var lastX = 0, lastY = 0, startX = 0, startY = 0;
  var lastT = 0;
  var AUTO_Y = 5.2;          /* 自转：度/秒，约 69 秒一圈 */
  var IDLE_DELAY = 1400;     /* 松手后多久恢复自转（毫秒） */
  var lastInteract = 0;
  var raf = 0;

  function apply() {
    sphere.style.transform =
      'translateZ(' + (-radius) + 'px) rotateX(' + rot.x.toFixed(3) + 'deg) rotateY(' + rot.y.toFixed(3) + 'deg)';
  }

  function tick(now) {
    var dt = lastT ? Math.min((now - lastT) / 1000, 0.08) : 0.016;
    lastT = now;

    if (!dragging) {
      /* 惯性衰减 */
      rot.x += vel.x * dt;
      rot.y += vel.y * dt;
      var damp = Math.pow(0.05, dt);
      vel.x *= damp;
      vel.y *= damp;

      /* 静止一段时间后恢复缓慢自转 */
      if (now - lastInteract > IDLE_DELAY && Math.abs(vel.y) < 1) {
        rot.y += AUTO_Y * dt;
      }
    }
    /* 俯仰限幅，避免翻过头 */
    rot.x = Math.max(-62, Math.min(62, rot.x));
    apply();
    raf = requestAnimationFrame(tick);
  }

  /* ---------- 拖拽 ---------- */
  /* 注意：不能在 stage 上 setPointerCapture —— 指针捕获会把随后的 click 事件
     目标改成 stage 本身，导致点不到瓦片。改为在 window 上监听 move/up。 */
  var downItem = null;
  var lastMoveT = 0;

  function onDown(e) {
    if (e.button != null && e.button !== 0) return;
    dragging = true;
    moved = false;
    lastX = startX = e.clientX;
    lastY = startY = e.clientY;
    vel.x = vel.y = 0;
    lastMoveT = performance.now();
    lastInteract = lastMoveT;
    downItem = e.target && e.target.closest ? e.target.closest('.dome-item') : null;
    root.classList.add('is-dragging');
  }

  function onMove(e) {
    if (!dragging) return;
    var now = performance.now();
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (Math.abs(e.clientX - startX) > 5 || Math.abs(e.clientY - startY) > 5) moved = true;

    /* 灵敏度与半径成反比：球越大，同样像素位移转得越少 */
    var k = 180 / Math.max(240, radius);
    rot.y += dx * k;
    rot.x -= dy * k;
    /* 用真实时间差算角速度（度/秒），并限幅，避免松手后甩飞 */
    var dt = Math.max((now - lastMoveT) / 1000, 1 / 240);
    lastMoveT = now;
    vel.y = Math.max(-260, Math.min(260, (dx * k) / dt));
    vel.x = Math.max(-160, Math.min(160, (-dy * k) / dt));
    lastInteract = now;
  }

  function onUp() {
    if (!dragging) return;
    dragging = false;
    root.classList.remove('is-dragging');
    lastInteract = performance.now();
    /* 停手超过 120ms 说明是「按住不动后松开」，不该带惯性 */
    if (lastInteract - lastMoveT > 120) { vel.x = 0; vel.y = 0; }
  }

  stage.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  /* 拖动后抑制误点击：拖过就不触发链接 */
  sphere.addEventListener('click', function (e) {
    if (moved) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  /* 滚轮不拦截，页面正常滚动 */
  root.addEventListener('dragstart', function (e) { e.preventDefault(); });

  /* ---------- 点击放大：显示项目信息 + 打开完整拆解 ---------- */
  var viewer = document.getElementById('domeViewer');
  var vImg = viewer && viewer.querySelector('.dome-viewer-img');
  var vTitle = viewer && viewer.querySelector('.dome-viewer-title');
  var vTag = viewer && viewer.querySelector('.dome-viewer-tag');
  var vLink = viewer && viewer.querySelector('.dome-viewer-link');
  var vClose = viewer && viewer.querySelector('.dome-viewer-close');
  var lastFocus = null;
  var openedItem = null;

  function lang() { return document.documentElement.dataset.lang === 'en' ? 'en' : 'zh'; }

  function open(item) {
    if (!viewer) return;
    var proj = PROJECTS[item.getAttribute('data-proj')];
    if (!proj) return;
    lastFocus = item;
    openedItem = item;
    var full = item.getAttribute('data-src');
    /* 先用瓦片上的缩略图顶上（原图有 200KB+，慢网下要等几秒），
       原图在后台加载，完成后再换上去 —— 点击后立刻有画面，不会空着。
       onload 里必须核对是不是同一张：连点两张瓦片时，先点的那张原图后到，
       不核对就会把标题、标签已经换成第二张的放大层刷成第一张的图。 */
    var tileImg = item.querySelector('img');
    var thumb = tileImg && (tileImg.getAttribute('src') || tileImg.getAttribute('data-src'));
    if (thumb) vImg.src = thumb;
    if (full && full !== thumb) {
      var pre = new Image();
      pre.onload = function () {
        if (openedItem === item && viewer.classList.contains('is-open')) vImg.src = full;
      };
      pre.src = full;
    }
    vImg.alt = '';
    vTag.textContent = item.getAttribute('data-tag');
    vTitle.textContent = proj[lang()];
    vTitle.setAttribute('data-zh', proj.zh);
    vTitle.setAttribute('data-en', proj.en);
    vLink.href = proj.href;
    viewer.classList.add('is-open');
    viewer.setAttribute('aria-hidden', 'false');
    /* 不锁页面滚动：放大只在球带组件框内发生，页面其余部分保持可见可滚 */
    if (vClose) vClose.focus();
  }

  function close() {
    if (!viewer || !viewer.classList.contains('is-open')) return;
    viewer.classList.remove('is-open');
    viewer.setAttribute('aria-hidden', 'true');
    if (lastFocus) { try { lastFocus.focus(); } catch (e) {} }
  }

  sphere.addEventListener('click', function (e) {
    var item = e.target.closest ? e.target.closest('.dome-item') : null;
    if (!item) return;
    if (moved) return;           /* 拖拽结束，不当作点击 */
    e.preventDefault();
    open(item);
  });

  if (viewer) {
    viewer.addEventListener('click', function (e) {
      /* 点遮罩或关闭按钮关闭；点链接本身照常跳转 */
      if (e.target === viewer || e.target === vClose || (vClose && vClose.contains(e.target))) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });
  }

  /* 语言切换时同步放大层的标题。
     约定：app.js 会调用 window.__onLangChange(lang)，所以这里是「链式覆盖」，
     必须先保存并调用前一个钩子（cosmic.js / visuals.js 也各自挂了钩子）。 */
  var prevOnLang = window.__onLangChange;
  window.__onLangChange = function (l) {
    if (typeof prevOnLang === 'function') { try { prevOnLang(l); } catch (e) {} }
    if (viewer && viewer.classList.contains('is-open')) {
      var zh = vTitle.getAttribute('data-zh'), en = vTitle.getAttribute('data-en');
      vTitle.textContent = (l === 'en' || lang() === 'en') ? en : zh;
    }
  };

  /* ---------- 生命周期 ---------- */
  if ('ResizeObserver' in window) {
    new ResizeObserver(function () { layout(); apply(); }).observe(stage);
  } else {
    window.addEventListener('resize', function () { layout(); apply(); });
  }

  /* 只在进入视口时跑动画，离开视口暂停，避免整页滚动掉帧 */
  var visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (ents) {
      visible = ents[0].isIntersecting;
      if (visible && !raf) { lastT = 0; raf = requestAnimationFrame(tick); }
      else if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
    }, { rootMargin: '200px' }).observe(root);
  }

  apply();
  raf = requestAnimationFrame(tick);
})();
