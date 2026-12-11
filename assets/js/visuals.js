/* ============================================================
   visuals.js — 首页专用视觉
   轨迹：星轨 / 光点留痕 + 滚动叙事
   全部可降级：?static=1 / prefers-reduced-motion → 静态终态
   ============================================================ */
(function () {
  'use strict';
  var d = document;
  var S = window.SITE || { animated: true, static: false };
  var animated = S.animated !== false;
  var DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* ==========================================================
     2. 轨迹：星轨 / 光点留痕
     ========================================================== */
  (function trace() {
    var stage = d.getElementById('traceStage');
    var cv = d.getElementById('traceCanvas');
    var reader = d.getElementById('traceReader');
    if (!stage || !cv || !reader) return;

    var nodes = Array.prototype.slice.call(stage.querySelectorAll('.tr-node'));
    if (!nodes.length) return;

    var ctx = cv.getContext('2d');
    var mq = window.matchMedia('(max-width: 900px)');
    var W = 0, H = 0, sized = false;
    var pts = [];         // 样条采样点
    var nodeAt = [];      // 每个节点在采样中的索引
    var nodePos = [];     // 每个节点的画布坐标
    var nodeT = [];       // 归一化进度
    var stars = [];
    var starCount = 0;
    var bg = d.createElement('canvas');
    var bgc = bg.getContext('2d');
    /* 已点亮路径单独缓存：进度不变时不必每帧重描两条 600+ 点的曲线 */
    var litLayer = d.createElement('canvas');
    var litCtx = litLayer.getContext('2d');
    var litProgress = -1;
    var halos = [];       // 每个节点的光晕渐变，按「当前 / 非当前」各备一份
    var visible = false, raf = 0, last = 0;
    var progress = 0, target = 0;
    var activeIndex = 0;
    var t0 = performance.now();

    var COMETS = 4;
    var comets = [];

    /* 星场和彗星只生成一次，坐标按 0..1 存；resize 只做像素换算。
       原来每次 layout 都重新洗牌，拖一下窗口满屏星星就换一批。 */
    var STAR_POOL = 1600;
    for (var si = 0; si < STAR_POOL; si++) {
      stars.push({
        x: Math.random(), y: Math.random(),
        r: Math.random() * 1.1 + 0.25,
        a: Math.random() * 0.45 + 0.1,
        ph: Math.random() * Math.PI * 2,
        sp: 0.4 + Math.random() * 1.4
      });
    }
    for (var ci = 0; ci < COMETS; ci++) {
      comets.push({ p: Math.random(), speed: 0.000045 + Math.random() * 0.00005, len: 26 + Math.random() * 18 });
    }

    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

    function catmullRom(points, per) {
      var out = [];
      var n = points.length;
      for (var i = 0; i < n - 1; i++) {
        var p0 = points[i - 1] || points[i];
        var p1 = points[i];
        var p2 = points[i + 1];
        var p3 = points[i + 2] || p2;
        for (var s = 0; s < per; s++) {
          var t = s / per, t2 = t * t, t3 = t2 * t;
          out.push({
            x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
          });
        }
      }
      out.push({ x: points[n - 1].x, y: points[n - 1].y });
      return out;
    }

    function layout() {
      var r = stage.getBoundingClientRect();
      W = r.width; H = r.height;
      sized = !!(W && H);
      if (!sized) return;
      cv.width = Math.round(W * DPR);
      cv.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

      // 节点像素坐标
      nodePos = nodes.map(function (n) {
        return {
          x: parseFloat(n.dataset.x) / 100 * W,
          y: parseFloat(n.dataset.y) / 100 * H
        };
      });
      nodes.forEach(function (n, i) {
        n.style.left = nodes[i].dataset.x + '%';
        n.style.top = nodes[i].dataset.y + '%';
      });

      pts = catmullRom(nodePos, 110);
      nodeAt = nodePos.map(function (_, i) { return i * 110; });
      nodeT = nodeAt.map(function (idx) { return idx / (pts.length - 1); });

      // 星场：只取池子里的前 starCount 颗，池子本身不重新洗牌
      starCount = Math.min(STAR_POOL, Math.round(W * H / 5200));

      // 背景缓存
      bg.width = Math.round(W * DPR);
      bg.height = Math.round(H * DPR);
      bgc.setTransform(DPR, 0, 0, DPR, 0, 0);
      bgc.clearRect(0, 0, W, H);
      var g1 = bgc.createRadialGradient(W * 0.16, H * 0.22, 0, W * 0.16, H * 0.22, Math.max(W, H) * 0.5);
      g1.addColorStop(0, 'rgba(45,120,190,0.16)');
      g1.addColorStop(1, 'rgba(45,120,190,0)');
      bgc.fillStyle = g1; bgc.fillRect(0, 0, W, H);
      var g2 = bgc.createRadialGradient(W * 0.86, H * 0.7, 0, W * 0.86, H * 0.7, Math.max(W, H) * 0.45);
      g2.addColorStop(0, 'rgba(80,90,220,0.14)');
      g2.addColorStop(1, 'rgba(80,90,220,0)');
      bgc.fillStyle = g2; bgc.fillRect(0, 0, W, H);
      for (var si2 = 0; si2 < starCount; si2++) {
        var s0 = stars[si2];
        bgc.beginPath();
        bgc.arc(s0.x * W, s0.y * H, s0.r, 0, Math.PI * 2);
        bgc.fillStyle = 'rgba(220,240,255,' + (s0.a * 0.7).toFixed(3) + ')';
        bgc.fill();
      }

      // 完整路径的暗底（不随进度变化，直接并进背景缓存）
      bgc.beginPath();
      bgc.moveTo(pts[0].x, pts[0].y);
      for (var q = 1; q < pts.length; q++) bgc.lineTo(pts[q].x, pts[q].y);
      bgc.strokeStyle = 'rgba(130,175,220,0.10)';
      bgc.lineWidth = 1;
      bgc.stroke();

      litLayer.width = Math.round(W * DPR);
      litLayer.height = Math.round(H * DPR);
      litCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
      litProgress = -1;

      halos = nodePos.map(function (p) {
        var mk = function (a) {
          var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 26);
          g.addColorStop(0, 'rgba(95,216,245,' + a + ')');
          g.addColorStop(1, 'rgba(95,216,245,0)');
          return g;
        };
        return { on: mk(0.42), off: mk(0.22) };
      });
    }

    function pointAt(t) {
      var idx = clamp(t, 0, 1) * (pts.length - 1);
      var i = Math.floor(idx);
      var f = idx - i;
      var a = pts[i];
      var b = pts[Math.min(i + 1, pts.length - 1)];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }

    function drawPath(c, limit) {
      var total = pts.length - 1;
      var end = Math.floor(limit * total);
      var grad = c.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, 'rgba(95,216,245,0.30)');
      grad.addColorStop(0.5, 'rgba(110,220,255,0.85)');
      grad.addColorStop(1, 'rgba(150,205,255,1)');

      /* 未走到的部分：虚线，保证整条轨迹随时可读 */
      if (limit < 0.999) {
        c.save();
        c.beginPath();
        c.setLineDash([3, 7]);
        c.lineDashOffset = 0;
        var from = Math.max(0, end);
        c.moveTo(pts[from].x, pts[from].y);
        for (var k = from + 1; k <= total; k++) c.lineTo(pts[k].x, pts[k].y);
        c.strokeStyle = 'rgba(140,190,235,0.22)';
        c.lineWidth = 1;
        c.stroke();
        c.restore();
      }

      if (limit <= 0.002) return;

      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i <= end; i++) c.lineTo(pts[i].x, pts[i].y);
      var lastP = pointAt(limit);
      c.lineTo(lastP.x, lastP.y);
      c.strokeStyle = grad;
      c.lineWidth = 1.25;
      c.stroke();

      c.save();
      c.globalCompositeOperation = 'lighter';
      c.beginPath();
      c.moveTo(pts[0].x, pts[0].y);
      for (var j = 1; j <= end; j++) c.lineTo(pts[j].x, pts[j].y);
      c.lineTo(lastP.x, lastP.y);
      c.strokeStyle = 'rgba(95,216,245,0.14)';
      c.lineWidth = 7;
      c.stroke();
      c.restore();
    }

    function drawComet(c, time, dt) {
      if (!animated) return;
      c.p += c.speed * dt;
      if (c.p > 1.06) c.p = -0.02;
      if (c.p < 0) return;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var N = 20;
      for (var i = 0; i < N; i++) {
        var tt = c.p - (i / N) * (c.len / 400);
        if (tt < 0) break;
        var p = pointAt(tt);
        var k = 1 - i / N;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.6 + k * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(150,235,255,' + (k * k * 0.55).toFixed(3) + ')';
        ctx.fill();
      }
      var head = pointAt(c.p);
      ctx.beginPath();
      ctx.arc(head.x, head.y, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(240,253,255,0.95)';
      ctx.shadowColor = '#8fe9ff';
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.restore();
    }

    function drawDots(time) {
      for (var i = 0; i < nodePos.length; i++) {
        var p = nodePos[i];
        var lit = nodeT[i] <= progress + 0.002;
        var isActive = i === activeIndex;
        var fade = lit ? 1 : 0.32;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        if (lit) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          var halo = halos[i];
          ctx.fillStyle = isActive ? halo.on : halo.off;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 外圈
        ctx.beginPath();
        ctx.arc(p.x, p.y, isActive ? 7 : 5.2, 0, Math.PI * 2);
        ctx.strokeStyle = lit ? 'rgba(150,235,255,0.85)' : 'rgba(120,150,180,' + (0.3 * fade) + ')';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 核心
        ctx.beginPath();
        ctx.arc(p.x, p.y, isActive ? 2.6 : 1.9, 0, Math.PI * 2);
        ctx.fillStyle = lit ? '#eafeff' : 'rgba(150,180,210,0.5)';
        ctx.fill();

        // 呼吸圈
        if (isActive && animated) {
          var ph = (time * 0.0012) % 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 8 + ph * 16, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(95,216,245,' + (0.4 * (1 - ph)).toFixed(3) + ')';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }

    function frame(time) {
      /* 舞台还没尺寸（祖先 display:none、字体没到位等）时 layout 会直接返回，
         这时 pts 是空的，drawPath 会在 pts[0].x 上抛错，raf 也就再没人续 —— 画布永久空白。 */
      if (!visible || !sized) { raf = 0; return; }
      if (animated) scrollProgress();
      var dt = Math.min(48, time - (last || time));
      last = time;

      // 平滑逼近目标进度
      progress += (target - progress) * (animated ? Math.min(1, dt / 80) : 1);
      if (Math.abs(target - progress) < 0.0005) progress = target;

      ctx.clearRect(0, 0, W, H);
      if (bg.width) ctx.drawImage(bg, 0, 0, W, H);

      // 星点微闪
      if (animated) {
        for (var i = 0; i < starCount; i += 5) {
          var s = stars[i];
          var a = s.a * (0.5 + 0.5 * Math.sin(time * 0.001 * s.sp + s.ph));
          ctx.beginPath();
          ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(220,240,255,' + a.toFixed(3) + ')';
          ctx.fill();
        }
      }

      // 已点亮路径：进度变了才重画，否则直接贴缓存
      if (progress !== litProgress) {
        litCtx.clearRect(0, 0, W, H);
        drawPath(litCtx, progress);
        litProgress = progress;
      }
      if (litLayer.width) ctx.drawImage(litLayer, 0, 0, W, H);

      comets.forEach(function (c) { drawComet(c, time, dt); });
      drawDots(time);

      // 进度光头
      if (progress > 0.004 && progress < 0.999) {
        var hp = pointAt(progress);
        var hg = ctx.createRadialGradient(hp.x, hp.y, 0, hp.x, hp.y, 18);
        hg.addColorStop(0, 'rgba(230,252,255,0.9)');
        hg.addColorStop(0.25, 'rgba(120,225,255,0.45)');
        hg.addColorStop(1, 'rgba(120,225,255,0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      updateActive();
      window.__traceProgress = progress;
      raf = requestAnimationFrame(frame);
    }

    function updateActive() {
      var idx = 0;
      for (var i = 0; i < nodeT.length; i++) {
        if (progress >= nodeT[i] - 0.008) idx = i;
      }
      // 末端补足
      if (progress > 0.985) idx = nodeT.length - 1;
      if (idx === activeIndex) {
        nodes.forEach(function (n, i) {
          n.classList.toggle('on', i === idx);
          n.classList.toggle('passed', i < idx);
        });
        return;
      }
      activeIndex = idx;
      nodes.forEach(function (n, i) {
        n.classList.toggle('on', i === idx);
        n.classList.toggle('passed', i < idx);
      });
      renderReader(idx);
    }

    var readerTimer = 0;
    /* 分母由实际节点数生成，以后增删节点不用再手改 HTML */
    var totalEl = reader.querySelector('.tr-total');
    if (totalEl) totalEl.textContent = ('0' + nodes.length).slice(-2);

    function renderReader(idx) {
      var n = nodes[idx];
      if (!n) return;
      var panel = reader.querySelector('.tr-panel');
      var count = reader.querySelector('.tr-count b');
      var date = n.querySelector('.tr-year');
      var h3 = n.querySelector('h3');
      var p = n.querySelector('p');

      clearTimeout(readerTimer);
      panel.classList.add('swap');
      readerTimer = setTimeout(function () {
        if (count) count.textContent = ('0' + (idx + 1)).slice(-2);
        var dEl = reader.querySelector('.tr-date');
        var hEl = reader.querySelector('h3');
        var pEl = reader.querySelector('.tr-panel p');
        if (dEl && date) dEl.textContent = date.textContent;
        if (hEl && h3) hEl.textContent = h3.textContent;
        if (pEl && p) pEl.textContent = p.textContent;
        panel.classList.remove('swap');
      }, 140);
    }

    function scrollProgress() {
      var r = stage.getBoundingClientRect();
      var vh = window.innerHeight || 800;
      var H = r.height;
      /* 进度按节点标签的可见性对齐，而不是按舞台整体：
         p=0：第一个节点（「入学」）的标签刚露出来
         p=1：最后一个节点（「下一站 · 无限进步」）的标签快要离开视口顶部
         这样用户一看到「入学」线就开始走，走到最后一站离场时正好走完。 */
      var first = nodes[0];
      var last = nodes[nodes.length - 1];
      /* 标签上下沿相对舞台顶部：up 侧标签整体在锚点上方（16px 间距 + 约 40px 高），
         down 侧整体在锚点下方 18px */
      var fy = parseFloat(first.dataset.y) / 100 * H;
      var ly = parseFloat(last.dataset.y) / 100 * H;
      var firstLabelTop = first.dataset.side === 'up' ? fy - 56 : fy + 18;
      var lastLabelBottom = last.dataset.side === 'up' ? ly - 16 : ly + 58;

      var y0 = vh - firstLabelTop;      /* 第一个标签刚露头时的 r.top */
      var y1 = -lastLabelBottom;        /* 最后一个标签底部离场时的 r.top */
      var span = Math.max(220, y0 - y1);
      target = clamp((y0 - r.top) / span, 0, 1);
      if (target >= 0.999) progress = 1;
      if (target <= 0.001) progress = 0;
      if (!animated) { progress = 1; target = 1; }
    }

    /* 链式保留前一个钩子 —— app.js 只认一个 __onLangChange，新脚本直接赋值会把
       前面注册的悄悄吞掉（首页上 planet.js 的模式按钮文案就是这样被吞掉的）。 */
    var prevOnLang = window.__onLangChange;
    window.__onLangChange = function (l) {
      if (prevOnLang) { try { prevOnLang(l); } catch (e) {} }
      renderReader(activeIndex);
    };

    function boot() {
      if (mq.matches) {
        cancelAnimationFrame(raf); raf = 0;
        nodes.forEach(function (n) {
          n.classList.add('on');
          n.style.left = ''; n.style.top = '';
        });
        return;
      }
      layout();
      if (!sized) return;
      if (!animated) {
        progress = 1; target = 1;
        visible = true;
        frame(performance.now());
        cancelAnimationFrame(raf);
        return;
      }
      scrollProgress();
      progress = target;
      if (!visible) { visible = true; if (!raf) raf = requestAnimationFrame(frame); }
    }

    window.addEventListener('scroll', function () {
      if (mq.matches) return;
      scrollProgress();
      var r = stage.getBoundingClientRect();
      var near = r.bottom > -120 && r.top < (window.innerHeight || 800) + 120;
      if (near) {
        visible = true;
        if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
      }
    }, { passive: true });

    window.addEventListener('resize', function () {
      clearTimeout(boot._t);
      boot._t = setTimeout(boot, 160);
    });

    /* 舞台从 display:none 变成有尺寸时不会触发 window.resize，
       所以另外盯一下舞台自己的尺寸：尺寸一到就补一次 boot，把死掉的画布救回来。 */
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () {
        if (sized) return;
        clearTimeout(boot._r);
        boot._r = setTimeout(boot, 160);
      }).observe(stage);
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          visible = e.isIntersecting;
          if (visible && !raf && !mq.matches) {
            last = 0;
            raf = requestAnimationFrame(frame);
          }
        });
      }, { rootMargin: '80px' }).observe(stage);
    } else {
      visible = true;
    }

    boot();
  })();
})();
