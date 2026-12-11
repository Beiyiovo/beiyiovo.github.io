/* ============================================================
   cosmic.js — 首页宇宙交互层（原生，无依赖）
   1) WebGL 星云着色器        2) Canvas 星流 / 曲速 / 爆炸
   3) 滚动驱动的 Hero 解体      4) 可拖拽的行星轨道
   5) 作品档案跟随预览          6) 自定义光标 / 轨迹彗星
   降级：?static=1 或 prefers-reduced-motion → 静态终态
   ============================================================ */
(function () {
  'use strict';

  var d = document;
  var root = d.documentElement;
  var body = d.body;
  var STATIC = location.search.indexOf('static=1') > -1;
  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var animated = !STATIC && !reduced;
  var fine = false;
  try { fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (e) {}

  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  var mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, has: false };
  var vw = window.innerWidth, vh = window.innerHeight;
  var scrollY = window.scrollY;
  var heroVisible = true;

  /* ==========================================================
     0 · 入场与滚动显现
     ========================================================== */
  var rvList = Array.prototype.slice.call(d.querySelectorAll('.rv'));
  var rvPending = rvList.slice();
  function scanReveal() {
    if (!rvPending.length) return;
    var h = window.innerHeight || 800;
    for (var i = rvPending.length - 1; i >= 0; i--) {
      var el = rvPending[i];
      var r = el.getBoundingClientRect();
      if (r.top < h * 0.94 && r.bottom > -60) {
        el.classList.add('in');
        rvPending.splice(i, 1);
      }
    }
  }
  if (!animated) {
    rvList.forEach(function (el) { el.classList.add('in'); });
    rvPending = [];
  } else {
    scanReveal();
    d.addEventListener('scroll', scanReveal, { passive: true });
    window.addEventListener('resize', scanReveal);
    setInterval(scanReveal, 320);
  }

  /* ==========================================================
     1 · 时钟
     ========================================================== */
  var clockEl = d.getElementById('hudClock');
  function tickClock() {
    if (!clockEl) return;
    var t = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    clockEl.textContent = p(t.getHours()) + ':' + p(t.getMinutes()) + ':' + p(t.getSeconds());
  }
  tickClock();
  /* 首屏离屏或标签页在后台时不再每秒改 DOM */
  setInterval(function () { if (heroVisible && !d.hidden) tickClock(); }, 1000);

  /* ==========================================================
     2 · WebGL 星云
     ========================================================== */
  var neb = d.getElementById('nebula');
  var gl = null, glState = null, glOk = false;
  /* 渲染分辨率系数：自适应画质降档时会调低（见主循环） */
  var nebScale = 0.62;

  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform vec2 uMouse;',
    'uniform float uWarp;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
    'float noise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i), b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0)), e = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, e, f.x), f.y);',
    '}',
    'float fbm(vec2 p){',
    '  float v = 0.0, a = 0.5;',
    '  for (int i = 0; i < 5; i++) {',
    '    v += a * noise(p);',
    '    p = p * 2.03 + vec2(1.7, 9.2);',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    'void main(){',
    '  vec2 p = (gl_FragCoord.xy - 0.5 * uRes.xy) / min(uRes.x, uRes.y);',
    '  float t = uTime * 0.035;',
    '  vec2 q = p * 1.6;',
    '  float w1 = fbm(q * 1.25 + vec2(t * 0.9, -t * 0.5));',
    '  float w2 = fbm(q * 1.02 + vec2(-t * 0.6, t * 0.45) + w1 * 1.15);',
    '  vec2 warp = vec2(w1, w2) - 0.5;',
    '  vec2 sp = p + warp * (0.62 + uWarp * 0.45) + uMouse * 0.12;',
    '  float n  = fbm(sp * 2.1 + warp * 1.3 + vec2(t * 0.5, 0.0));',
    '  float n2 = fbm(sp * 4.4 - warp * 1.9 + vec2(0.0, t * 0.7));',
    '  float cloud = smoothstep(0.40, 0.94, n * 0.86 + n2 * 0.33);',
    '  float r = length(p * vec2(0.82, 1.12));',
    '  cloud *= smoothstep(1.45, 0.12, r);',
    '  vec3 c1 = vec3(0.055, 0.11, 0.42);',
    '  vec3 c2 = vec3(0.42, 0.18, 0.82);',
    '  vec3 c3 = vec3(1.00, 0.40, 0.24);',
    '  vec3 c4 = vec3(0.24, 0.82, 1.00);',
    '  vec3 col = mix(c1, c2, smoothstep(0.22, 0.78, n));',
    '  col = mix(col, c3, pow(smoothstep(0.52, 1.0, n2), 2.0) * 0.62);',
    '  col = mix(col, c4, smoothstep(0.55, 1.0, w1) * 0.32);',
    '  float glow = 0.55 + 0.45 * smoothstep(0.9, 0.0, r);',
    '  gl_FragColor = vec4(col * cloud * 1.25 * glow, cloud * 0.95);',
    '}'
  ].join('\n');

  function initGL() {
    if (!animated || !neb) return;
    try {
      gl = neb.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('no webgl');
      var vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }');
      gl.compileShader(vs);
      var fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, FRAG);
      gl.compileShader(fs);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || 'frag');
      var prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(prog);
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      glState = {
        uRes: gl.getUniformLocation(prog, 'uRes'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uMouse: gl.getUniformLocation(prog, 'uMouse'),
        uWarp: gl.getUniformLocation(prog, 'uWarp')
      };
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      glOk = true;
      resizeGL();
    } catch (err) {
      glOk = false;
      neb.style.display = 'none';
      var fb = d.querySelector('.cosmos-fallback');
      if (fb) fb.style.display = 'block';
    }
  }

  function resizeGL() {
    if (!glOk) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var scale = dpr * (vw < 760 ? nebScale * 0.8 : nebScale);
    neb.width = Math.max(2, Math.round(vw * scale));
    neb.height = Math.max(2, Math.round(vh * scale));
    gl.viewport(0, 0, neb.width, neb.height);
    gl.uniform2f(glState.uRes, neb.width, neb.height);
  }

  /* ==========================================================
     3 · 星流 / 曲速 / 爆炸
     ========================================================== */
  var cv = d.getElementById('starfield');
  var ctx = cv ? cv.getContext('2d') : null;
  var stars = [], sprite = null, bursts = [], shock = null;
  var starW = 0, starH = 0;
  var DRAW = true;
  /* 实际绘制的星点比例：自适应画质降档时调低 */
  var starLimit = 1;

  function makeSprite() {
    var s = 48;
    var c = d.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var rad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    rad.addColorStop(0, 'rgba(255,255,255,1)');
    rad.addColorStop(0.18, 'rgba(220,240,255,0.92)');
    rad.addColorStop(0.45, 'rgba(140,200,255,0.32)');
    rad.addColorStop(1, 'rgba(90,140,255,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, s, s);
    return c;
  }

  function initStars() {
    if (!ctx) return;
    var n = vw < 760 ? 260 : (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 ? 420 : 640);
    stars = [];
    for (var i = 0; i < n; i++) {
      stars.push({
        x: Math.random() * 2400 - 1200,
        y: Math.random() * 1600 - 800,
        z: Math.random() * 1200 + 40,
        b: Math.random() * 0.7 + 0.3,
        warm: Math.random() < 0.12,
        size: Math.random() < 0.08 ? 2.2 : 1
      });
    }
    sprite = makeSprite();
  }

  function resizeStars() {
    if (!cv) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    starW = vw; starH = vh;
    cv.width = Math.round(vw * dpr);
    cv.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnBurst(n, power) {
    if (!ctx) return;
    var cx = starW * 0.5, cy = starH * 0.47;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var v = (Math.random() * 0.8 + 0.2) * power;
      bursts.push({
        x: cx, y: cy,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.92,
        life: 0, max: 60 + Math.random() * 70,
        r: Math.random() * 1.4 + 0.5,
        warm: Math.random() < 0.55
      });
    }
    shock = { r: 0, life: 0, max: 70 };
  }

  function drawStars(dt, speed, warp, camX, camY) {
    if (!ctx || !DRAW) return;
    ctx.clearRect(0, 0, starW, starH);
    ctx.globalCompositeOperation = 'lighter';
    var cx = starW / 2, cy = starH * 0.47;
    var count = Math.round(stars.length * starLimit);

    for (var i = 0; i < count; i++) {
      var s = stars[i];
      var pz = s.z;
      s.z -= speed;
      if (s.z < 24) {
        s.z = 1200 + Math.random() * 300;
        s.x = Math.random() * 2400 - 1200;
        s.y = Math.random() * 1600 - 800;
        pz = s.z;
      }
      var f = 420 / s.z;
      var sx = cx + (s.x + camX) * f;
      var sy = cy + (s.y + camY) * f;
      if (sx < -60 || sx > starW + 60 || sy < -60 || sy > starH + 60) continue;
      var depth = 1 - clamp(s.z / 1200, 0, 1);
      var alpha = clamp(0.18 + depth * depth * 0.95, 0, 0.9) * s.b;
      var size = clamp((0.7 + depth * 2.2) * s.size * (1 + warp * 0.7), 0.6, 4.2);

      if (warp > 0.06 && i % 2 === 0) {
        var pf = 420 / pz;
        var px = cx + (s.x + camX) * pf;
        var py = cy + (s.y + camY) * pf;
        var ta = alpha * (0.35 + warp * 0.5);
        ctx.strokeStyle = s.warm ? 'rgba(255,205,160,' + ta + ')' : 'rgba(170,215,255,' + ta + ')';
        ctx.lineWidth = Math.max(0.7, size * 0.7);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }

      var dr = size * 6;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite, sx - dr / 2, sy - dr / 2, dr, dr);
    }
    ctx.globalAlpha = 1;

    /* 碎片 */
    for (var j = bursts.length - 1; j >= 0; j--) {
      var b = bursts[j];
      b.life += dt * 60;
      b.x += b.vx; b.y += b.vy;
      b.vx *= 0.972; b.vy *= 0.972;
      b.vy += 0.006;
      var lp = b.life / b.max;
      if (lp >= 1) { bursts.splice(j, 1); continue; }
      var ba = (1 - lp) * 0.9;
      ctx.globalAlpha = ba;
      var br = b.r * 9;
      ctx.drawImage(sprite, b.x - br / 2, b.y - br / 2, br, br);
    }
    ctx.globalAlpha = 1;

    /* 冲击波 */
    if (shock) {
      shock.life += dt * 60;
      var sp = shock.life / shock.max;
      if (sp >= 1) { shock = null; }
      else {
        shock.r = 30 + sp * Math.max(starW, starH) * 0.55;
        ctx.strokeStyle = 'rgba(255,225,190,' + (1 - sp) * 0.5 + ')';
        ctx.lineWidth = (1 - sp) * 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, shock.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(150,190,255,' + (1 - sp) * 0.22 + ')';
        ctx.lineWidth = (1 - sp) * 8;
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ==========================================================
     4 · Hero 滚动 / 核心反应
     ========================================================== */
  var hero = d.querySelector('.cosmos-hero');
  var sticky = d.querySelector('.cosmos-sticky');
  var heroCopy = d.querySelector('.hero-copy');
  var heroFoot = d.querySelector('.hero-foot');
  var coreWrap = d.getElementById('coreWrap');
  var coreOrb = d.getElementById('coreOrb');
  var huds = Array.prototype.slice.call(d.querySelectorAll('.hud'));
  var heroProgress = 0;

  /* 点击宇宙：爆炸 + 冲击波 */
  function bindCoreBurst() {
    if (!sticky || !animated) return;
    sticky.addEventListener('click', function (e) {
      if (e.target.closest('a, button, .orb-')) return;
      spawnBurst(120, 7);
      if (coreOrb) {
        coreOrb.style.transition = 'transform .12s ease-out';
        coreOrb.style.transform = 'scale(0.94)';
        setTimeout(function () { coreOrb.style.transform = 'scale(1)'; }, 120);
      }
    });
  }

  /* ==========================================================
     5 · 行星轨道
     ========================================================== */
  var orbitData = [
    {
      no: '01', kind: 'THESIS · 2026', href: 'projects/health-assistant.html',
      zh: { t: '四参数生理监测终端 + 微信小程序', d: '一块底板，两条上行链路，两个从零手写的客户端。心率、血氧、体温、步数，56 组真机实测。' },
      en: { t: 'Four-parameter Health Monitor + Mini Program', d: 'One carrier board, two uplinks, two clients written from scratch. 56 real-device trials across four vital signs.' },
      tags: ['STM32F103', 'ESP32-C3', 'Android', 'Mini Program']
    },
    {
      no: '02', kind: 'OPEN SOURCE · 2026', href: 'projects/iot-llm-platform.html',
      zh: { t: 'IoT 设备接入与智能诊断平台', d: '设备接入、告警防抖、诊断带降级。Java 21 + Spring Boot 3 + MQTT，异常时自动退回规则诊断。' },
      en: { t: 'IoT Access and AI Diagnosis Platform', d: 'Device onboarding, debounced alerts, diagnosis with a graceful fallback. Java 21, Spring Boot 3, MQTT.' },
      tags: ['Java 21', 'Spring Boot 3', 'MQTT', 'LLM']
    },
    {
      no: '03', kind: 'COMMISSIONED · 2026', href: 'projects/infusion-monitor.html',
      zh: { t: '输液状态无线监测装置', d: '称重加红外滴速双路监测；13 段固件迭代后，标定复核到 ±0.1 g，比指标严二十倍。' },
      en: { t: 'Infusion Status Monitor', d: 'Weighing plus infrared drop-rate sensing. After 13 firmware builds, calibration re-checked to ±0.1 g.' },
      tags: ['STM32', 'HX711', 'IR drop rate', 'Android']
    },
    {
      no: '04', kind: 'AI PAIRING · 2026', href: 'projects/smart-fridge.html',
      zh: { t: 'SmartFridge 智能冰箱 App', d: '从零到可运行，全程 AI 结对；92 秒录屏把整个开发过程留在页面上。' },
      en: { t: 'SmartFridge — Food Management App', d: 'Built end to end with an AI pair; a 92-second screen recording documents the whole session.' },
      tags: ['Android', 'Java', 'VibeCoding']
    },
    {
      no: '05', kind: 'INTERNSHIP · 2026', href: 'https://github.com/Beiyiovo/leave-management',
      zh: { t: 'OA 请假管理系统', d: '四周实习，一个人交付；表设计、分层接口、页面联调，15 条用例全部执行。' },
      en: { t: 'OA Leave Management System', d: 'Four weeks, one person, end to end: schema, layered APIs, page integration, 15 test cases executed.' },
      tags: ['Java 21', 'Spring Boot 3', 'MySQL']
    },
    {
      no: '06', kind: 'TOOLCHAIN · 2026', href: 'lab.html',
      zh: { t: 'AI 实验室 · 模型、Agent 与实验', d: '模型按场景分工，Agent 常驻流程；本站的星云、轨道与动效，也是这套流程的产物。' },
      en: { t: 'AI Lab — models, agents, experiments', d: 'Models split by strength, agents in the pipeline. The nebula and orbits on this page came out of that pipeline too.' },
      tags: ['Claude', 'DeepSeek', 'Agent', 'GPT · Gemini']
    }
  ];
  var orbit = {
    el: d.getElementById('orbStage'),
    items: [],
    angle: 0,
    vel: 0,
    dragging: false,
    moved: false,
    startX: 0,
    hovered: false,
    cur: -1,
    visible: true,
    w: 0, h: 0
  };
  var info = {
    box: d.getElementById('orbInfo'),
    no: d.getElementById('oiNo'),
    kind: d.getElementById('oiKind'),
    title: d.getElementById('oiTitle'),
    desc: d.getElementById('oiDesc'),
    tags: d.getElementById('oiTags'),
    link: d.getElementById('oiLink')
  };

  function lang() { return root.dataset.lang === 'en' ? 'en' : 'zh'; }

  function renderInfo(i, animate) {
    var it = orbitData[i];
    if (!it || !info.box) return;
    var L = lang();
    info.no.textContent = it.no;
    info.kind.textContent = it.kind;
    info.title.textContent = it[L].t;
    info.desc.textContent = it[L].d;
    info.tags.innerHTML = it.tags.map(function (t) { return '<span>' + t + '</span>'; }).join('');
    info.link.setAttribute('href', it.href);
    if (it.href.indexOf('http') === 0) {
      info.link.setAttribute('target', '_blank');
      info.link.setAttribute('rel', 'noopener');
    } else {
      info.link.removeAttribute('target');
      info.link.removeAttribute('rel');
    }
    if (animate) {
      info.box.classList.remove('swap');
      void info.box.offsetWidth;
      info.box.classList.add('swap');
    }
  }

  function setCurrent(i) {
    if (i === orbit.cur) return;
    orbit.cur = i;
    orbit.items.forEach(function (el, k) { el.classList.toggle('is-on', k === i); });
    renderInfo(i, true);
  }

  function initOrbit() {
    if (!orbit.el) return;
    orbit.items = Array.prototype.slice.call(orbit.el.querySelectorAll('.orb-planet'));
    var radii = [0.22, 0.33, 0.43];
    var angles = [184, 288, 24, 88, 248, 316];
    orbit.items.forEach(function (el, i) {
      var ring = i < 2 ? 0 : (i < 4 ? 1 : 2);
      el.__ring = radii[ring];
      el.__a = angles[i];
      el.style.transformOrigin = '50% 31px';
      el.addEventListener('mouseenter', function () { orbit.hovered = true; setCurrent(i); });
      el.addEventListener('mouseleave', function () { orbit.hovered = false; });
      el.addEventListener('focus', function () { setCurrent(i); });
    });
    renderInfo(0, false);
    measureOrbit();
    updateOrbit(0);

    /* 轨道离屏后不再逐帧改 6 个行星的 transform —— 滚动其它区域时零开销 */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        orbit.visible = en[0].isIntersecting;
      }, { rootMargin: '200px' }).observe(orbit.el);
    }

    if (!fine) return;
    orbit.el.addEventListener('pointerdown', function (e) {
      orbit.dragging = true; orbit.moved = false;
      orbit.startX = e.clientX; orbit.px = e.clientX;
      orbit.vel = 0;
      try { orbit.el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    orbit.el.addEventListener('pointermove', function (e) {
      if (!orbit.dragging) return;
      var dx = e.clientX - orbit.px;
      orbit.px = e.clientX;
      if (Math.abs(e.clientX - orbit.startX) > 5) orbit.moved = true;
      orbit.angle += dx * 0.28;
      orbit.vel = dx * 0.28;
    });
    var end = function () {
      orbit.dragging = false;
      setTimeout(function () { orbit.moved = false; }, 40);
    };
    orbit.el.addEventListener('pointerup', end);
    orbit.el.addEventListener('pointercancel', end);
    orbit.el.addEventListener('click', function (e) {
      if (orbit.moved) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  function measureOrbit() {
    if (!orbit.el) return;
    var r = orbit.el.getBoundingClientRect();
    orbit.w = r.width; orbit.h = r.height;
  }

  function updateOrbit(dt) {
    if (!orbit.el || !orbit.items.length) return;
    if (!orbit.w) measureOrbit();
    var cx = orbit.w / 2, cy = orbit.h / 2;

    if (animated) {
      if (!orbit.dragging) {
        orbit.angle += orbit.vel;
        orbit.vel *= 0.94;
        var base = orbit.hovered ? 0.035 : 0.10;
        orbit.angle += base * dt * 60;
      }
    }

    for (var i = 0; i < orbit.items.length; i++) {
      var el = orbit.items[i];
      var a = (el.__a + orbit.angle) * Math.PI / 180;
      var rx = orbit.w * el.__ring;
      var ry = orbit.h * el.__ring * 0.82;
      var x = cx + Math.cos(a) * rx;
      var y = cy + Math.sin(a) * ry;
      var depth = Math.sin(a);
      var sc = 0.84 + 0.16 * (depth + 1) / 2;
      if (el.classList.contains('is-on')) sc *= 1.1;
      /* 只用 transform 定位：改 left/top 会触发布局，滚动时整页掉帧 */
      el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)' +
                           ' translate(-50%,-31px) scale(' + sc.toFixed(3) + ')';
      el.style.opacity = (0.56 + 0.44 * (depth + 1) / 2).toFixed(2);
      el.style.zIndex = String(10 + Math.round(depth * 10));
    }
  }

  /* ==========================================================
     6 · 作品档案跟随预览
     ========================================================== */
  (function catPreview() {
    var box = d.querySelector('.cat-preview');
    if (!box || !fine) return;
    var img = box.querySelector('img');
    var label = box.querySelector('.cp-label');
    var rows = Array.prototype.slice.call(d.querySelectorAll('.cat-row'));
    if (!rows.length) return;
    var tx = 0, ty = 0, x = 0, y = 0, on = false;
    var current = '';

    /* 预览图预加载：鼠标移上去之前就把 6 张小图下完，
       否则第一次悬停要等原图（合计约 900 KB）下载，切换会卡顿。
       小图在 assets/media/preview/，合计约 110 KB。 */
    var preloaded = false;
    function preload() {
      if (preloaded) return;
      preloaded = true;
      rows.forEach(function (row) {
        var src = row.getAttribute('data-img');
        if (!src) return;
        var i = new Image();
        i.decoding = 'async';
        i.src = src;
      });
    }
    var sec = d.getElementById('projects');
    if (sec && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (ents, obs) {
        if (ents[0].isIntersecting) { preload(); obs.disconnect(); }
      }, { rootMargin: '700px 0px' }).observe(sec);
    } else {
      preload();
    }

    rows.forEach(function (row) {
      row.addEventListener('mouseenter', function () {
        var src = row.getAttribute('data-img');
        if (!src) return;
        /* 同一张图不重复赋值，避免闪烁 */
        if (src !== current) {
          current = src;
          img.classList.remove('swap');
          img.src = src;
          /* 强制重排后加回动画类，让换图有淡入而不是硬切 */
          void img.offsetWidth;
          img.classList.add('swap');
        }
        label.textContent = row.getAttribute('data-label') || '';
        on = true;
        box.classList.add('on');
        kick();
      });
      row.addEventListener('mouseleave', function () {
        on = false;
        box.classList.remove('on');
      });
    });

    d.addEventListener('pointermove', function (e) {
      if (!on) return;
      tx = e.clientX + 210;
      ty = e.clientY;
      kick();
    }, { passive: true });

    /* 跟随只在悬停期间跑，鼠标不动或移开就停 —— 不再整页常驻一个 rAF */
    var raf = 0;
    function kick() { if (!raf) raf = requestAnimationFrame(loop); }
    function loop() {
      raf = 0;
      x = lerp(x, tx, 0.12);
      y = lerp(y, ty, 0.12);
      var w = 330, h = 216;
      var px = clamp(x, w / 2 + 12, vw - w / 2 - 12);
      var py = clamp(y, h / 2 + 12, vh - h / 2 - 12);
      box.style.transform = 'translate(' + (px - w / 2).toFixed(1) + 'px,' + (py - h / 2).toFixed(1) + 'px)';
      if (on && (Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5)) raf = requestAnimationFrame(loop);
    }
  })();

  /* ==========================================================
     7 · 自定义光标
     ========================================================== */
  (function cursor() {
    if (!fine) return;
    var dot = d.querySelector('.cx-dot');
    var ring = d.querySelector('.cx-ring');
    if (!dot || !ring) return;
    var tx = vw / 2, ty = vh / 2, dx = tx, dy = ty, rx = tx, ry = ty;
    var label = '', state = 0, raf = 0, ready = false;

    d.addEventListener('pointermove', function (e) {
      tx = e.clientX; ty = e.clientY;
      if (!ready) { ready = true; body.classList.add('cursor-ready'); }
      var t = e.target.closest('[data-cursor], a, button, .cat-row, .orb-planet');
      var nextLabel = '', nextState = 0;
      if (t) {
        nextState = 1;
        if (t.classList.contains('cat-row')) { nextLabel = 'VIEW'; nextState = 2; }
        var c = t.getAttribute && t.getAttribute('data-cursor');
        if (c === 'hot') { nextLabel = t.getAttribute('data-label') || 'ENTER'; nextState = 2; }
      }
      if (nextState !== state) {
        state = nextState;
        ring.classList.toggle('grow', state === 1);
        ring.classList.toggle('hot', state === 2);
      }
      if (nextLabel !== label) { label = nextLabel; ring.setAttribute('data-label', label); }
      if (!raf) raf = requestAnimationFrame(loop);
    }, { passive: true });

    d.addEventListener('mouseleave', function () { body.classList.remove('cursor-ready'); });
    d.addEventListener('mouseenter', function () { if (ready) body.classList.add('cursor-ready'); });

    /* 收敛后停掉循环：鼠标静止时不再每帧写两个 transform */
    function loop() {
      raf = 0;
      dx = lerp(dx, tx, 0.55); dy = lerp(dy, ty, 0.55);
      rx = lerp(rx, tx, 0.16); ry = lerp(ry, ty, 0.16);
      dot.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      ring.style.transform = 'translate(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px)';
      if (Math.abs(tx - dx) > 0.3 || Math.abs(ty - dy) > 0.3 ||
          Math.abs(tx - rx) > 0.3 || Math.abs(ty - ry) > 0.3) {
        raf = requestAnimationFrame(loop);
      }
    }
  })();

  /* ==========================================================
     8 · 轨迹彗星
     ========================================================== */
  (function trace() {
    var panel = d.getElementById('tracePanel');
    var path = d.getElementById('traceLive');
    var dot = d.getElementById('traceDot');
    if (!panel || !path || !dot) return;
    var len = 0, done = false;

    function final() {
      path.style.strokeDasharray = 'none';
      path.style.strokeDashoffset = 0;
      dot.style.opacity = 0;
    }

    function run() {
      if (done) return;
      done = true;
      len = path.getTotalLength();
      if (!animated) { final(); return; }
      path.style.strokeDasharray = len + ' ' + len;
      path.style.strokeDashoffset = len;
      dot.style.opacity = 1;
      var t0 = performance.now();
      var dur = 2600;
      function frame(t) {
        var p = clamp((t - t0) / dur, 0, 1);
        var e = 1 - Math.pow(1 - p, 3);
        path.style.strokeDashoffset = String(len * (1 - e));
        var pt = path.getPointAtLength(len * e);
        var r = panel.getBoundingClientRect();
        dot.style.left = (pt.x / 1200 * r.width) + 'px';
        dot.style.top = (pt.y / 470 * r.height) + 'px';
        if (p < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }

    if (!('IntersectionObserver' in window)) { final(); return; }
    var io = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { run(); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(panel);
    window.addEventListener('resize', function () { if (done && !animated) final(); });
  })();

  /* ==========================================================
     9 · 语言切换重渲染
     ========================================================== */
  var prevLang = window.__onLangChange;
  window.__onLangChange = function (l) {
    if (typeof prevLang === 'function') { try { prevLang(l); } catch (e) {} }
    if (orbit.cur >= 0) renderInfo(orbit.cur, false);
  };

  /* ==========================================================
     10 · 主循环
     ========================================================== */
  var last = performance.now();
  var camX = 0, camY = 0;
  var coreHover = 0;
  var lastMx = 999, lastMy = 999;

  /* 首屏离屏：停掉 WebGL / 星流 / 星球，并给 CSS 无限动画加暂停类 */
  if (sticky && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (en) {
      heroVisible = en[0].isIntersecting;
      if (hero) hero.classList.toggle('is-off', !heroVisible);
    }, { threshold: 0 }).observe(sticky);
  }
  /* 轨道核心、技术滚动带、页脚名字的无限动画同理：离屏就暂停 */
  [['orbStage', '.orb-core'], ['feed', '.feed'], ['footName', '.foot-name']].forEach(function (pair) {
    var el = pair[0] === 'orbStage' ? orbit.el : d.querySelector(pair[1]);
    if (!el || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(function (en) {
      el.classList.toggle('is-off', !en[0].isIntersecting);
    }, { rootMargin: '120px' }).observe(el);
  });

  d.addEventListener('pointermove', function (e) {
    mouse.x = e.clientX / vw;
    mouse.y = e.clientY / vh;
    mouse.has = true;
  }, { passive: true });
  d.addEventListener('scroll', function () { scrollY = window.scrollY; }, { passive: true });

  /* ---------- 自适应画质 ----------
     弱显卡（集显 / 手机 / 软件渲染）上，首屏同时跑 bloom 后处理 + 全屏星云着色器 +
     640 颗星点会掉帧。按实测帧率逐级降档，只降不升，避免来回抖动。 */
  var quality = 0, qAcc = 0, qFrames = 0, qSkip = 2;
  var NEB_SCALE = [0.62, 0.5, 0.42, 0.34];
  var STAR_LIMIT = [1, 0.72, 0.5, 0.34];
  function applyQuality() {
    nebScale = NEB_SCALE[quality];
    starLimit = STAR_LIMIT[quality];
    resizeGL();
    if (planet && planet.setQuality) planet.setQuality(quality);
  }

  function frame(now) {
    var raw = (now - last) / 1000;
    var dt = Math.min(0.05, raw);
    last = now;
    mouse.sx = lerp(mouse.sx, mouse.x, 0.06);
    mouse.sy = lerp(mouse.sy, mouse.y, 0.06);

    var p = animated ? clamp(scrollY / Math.max(1, vh * 0.72), 0, 1) : 0;
    heroProgress = p;
    var warp = Math.pow(p, 1.35) * 0.85;

    if (heroVisible && animated) {
      var speed = 1.25;
      camX = lerp(camX, (mouse.sx - 0.5) * 90, 0.05);
      camY = lerp(camY, (mouse.sy - 0.5) * 60, 0.05);
      drawStars(dt, speed, warp, camX, camY);

      if (glOk) {
        gl.uniform1f(glState.uTime, now / 1000);
        gl.uniform2f(glState.uMouse, (mouse.sx - 0.5), (mouse.sy - 0.5));
        gl.uniform1f(glState.uWarp, warp);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      /* 每 1.5 秒评估一次帧率，低于 40 就降一档 */
      qAcc += raw; qFrames++;
      if (qAcc >= 1.5) {
        var fps = qFrames / qAcc;
        qAcc = 0; qFrames = 0;
        if (qSkip > 0) qSkip--;
        else if (fps < 40 && quality < 3) { quality++; applyQuality(); qSkip = 1; }
      }
    }

    /* 星球只做轻微鼠标视差，不随滚动缩放；数值没变就不写 DOM */
    if (coreWrap && heroVisible) {
      var mxp = Math.round((mouse.sx - 0.5) * 14 * 10) / 10;
      var myp = Math.round((mouse.sy - 0.5) * 10 * 10) / 10;
      if (mxp !== lastMx || myp !== lastMy) {
        lastMx = mxp; lastMy = myp;
        coreWrap.style.transform = 'translate3d(' + mxp + 'px,' + myp + 'px,0)';
      }
    }

    if (planet && heroVisible) planet.draw(now);

    if (orbit.visible) updateOrbit(dt);

    requestAnimationFrame(frame);
  }

  /* ==========================================================
     11 · 尺寸 / 可见性
     ========================================================== */
  function onResize() {
    vw = window.innerWidth; vh = window.innerHeight;
    resizeGL(); resizeStars();
    measureOrbit();
  }
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(onResize, 160); });

  d.addEventListener('visibilitychange', function () {
    DRAW = !d.hidden;
    if (!d.hidden) last = performance.now();
  });

  /* 3D 星球（three.js 异步加载，完成后再挂到首屏） */
  var planetCanvas = d.getElementById('planetCanvas');
  var planet = null;
  var wantPlanet = !!(planetCanvas && window.Planet3D && animated);
  /* 3D 星球建不起来（无 WebGL / 显卡被禁用 / 减少动效）时，模式按钮没有东西可切，
     留着它只会让人点了一个永远没反应的按钮。 */
  function dropPlanet() {
    if (planetCanvas) planetCanvas.style.display = 'none';
    var b = d.querySelector('.star-mode');
    if (b) b.style.display = 'none';
  }
  if (planetCanvas && !wantPlanet) dropPlanet();

  /* 启动 */
  initStars();
  resizeStars();
  initOrbit();
  bindCoreBurst();
  requestAnimationFrame(frame);

  /* 两个 WebGL 上下文都放到首帧画完之后再建：getContext 是同步的 GPU 调用，
     在软件渲染或核显上单是星云这一个就能吃掉一秒多，放在首帧之前会把标题和正文一起压在后面。
     frame() 里有 glOk 和 planet 的守卫，晚一帧建好只是背景晚一点亮，不影响任何交互。 */
  requestAnimationFrame(function () {
    setTimeout(function () {
      initGL();
      if (!wantPlanet) return;
      window.Planet3D.create(planetCanvas).then(function (p) {
        planet = p;
        window.__planet = p;
        coreWrap.classList.add('has-3d');
        if ('ResizeObserver' in window) new ResizeObserver(function () { p.resize(); }).observe(planetCanvas);
        p.resize();
      }).catch(dropPlanet);
    }, 0);
  });

  /* 首次点火：从中心炸开 */
  if (animated) {
    setTimeout(function () { spawnBurst(90, 5.2); }, 420);
    setTimeout(function () { spawnBurst(70, 9.5); }, 1200);
  }

  window.COSMOS = { animated: animated, warp: function () { return heroProgress; } };
})();
