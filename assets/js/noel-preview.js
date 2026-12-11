/* ============================================================
   noel-preview.js — 实验室首屏右侧的圣诞树实时预览
   ------------------------------------------------------------
   复用 noel-scene.js 的引擎（preview 模式）：只画成品状态、不跑时间轴、
   按容器尺寸布局、不画背景层（背景交给 CSS）。这里只管三件事：

     · 时间轴钉在终点、paused 开着，但 S.time 照常推进 —— 灯才会闪、雪才会落、
       树才会慢慢自转。step 传 0 的话灯串是死的。
     · 滚出视口或标签页切走就停 rAF，回来再续。预览框在首屏，一滚就离开视口，
       不停的话整页滚动的每一帧都在白画这 8,672 根针叶。
     · prefers-reduced-motion 下只画一帧静止画面，不起循环。
   ============================================================ */
(function () {
  'use strict';

  var cv = document.getElementById('noelPreview');
  if (!cv || !window.NOEL) return;

  var N = window.NOEL;
  var calm = false;
  try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var raf = 0, last = 0, onScreen = true;

  N.mount({ stage: cv, preview: true });
  N.S.t = N.TL.end;
  N.S.paused = true;

  function frame(now) {
    var raw = Math.max(0, (now - last) / 1000);
    last = now;
    N.tick(Math.min(0.05, raw), Math.min(0.25, raw));
    raf = requestAnimationFrame(frame);
  }
  function run() {
    if (raf || calm) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function sync() {
    if (onScreen && !document.hidden) run(); else stop();
  }
  function relayout() {
    N.layout();
    if (calm) N.tick(0, 0);
  }

  if (calm) N.tick(0, 0); else sync();

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      sync();
    }).observe(cv);
  }
  document.addEventListener('visibilitychange', sync);

  /* 画布尺寸由 CSS 决定（absolute + inset:0），改 width/height 属性不会反过来
     撑大盒子，所以这里不会和 ResizeObserver 形成回环。 */
  if ('ResizeObserver' in window) {
    new ResizeObserver(relayout).observe(cv);
  } else {
    window.addEventListener('resize', relayout);
  }
})();
