/* ============================================================
   NOËL — scene：主题、时间轴、树的几何、精灵、投影、绘制
   ------------------------------------------------------------
   自包含，不依赖站点其它脚本；对外只挂一个 window.NOEL。
   两个用法：
     1) 完整演示（projects/christmas-tree.html）：mount({ stage, bg })
     2) 实验室首屏预览（assets/js/noel-preview.js）：mount({ stage, preview: true })
        只画成品状态、不跑时间轴、按容器尺寸布局，不画背景层。
   ============================================================ */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const E = {
    inOutSine: t => 0.5 - 0.5 * Math.cos(Math.PI * t),
    outCubic: t => 1 - Math.pow(1 - t, 3),
    outQuart: t => 1 - Math.pow(1 - t, 4),
    outBack: t => { const s = 1.9, u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; },
  };
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(1225);
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  /* ---------- themes ----------
     树身是银白星尘，不是绿松针：needle 是从冷灰蓝到纯白的四档，
     越靠近树表越亮；叠加用 lighter，密度高的地方自然烧成一片白光。 */
  const THEMES = {
    gold: {
      name: '流金', accent: '#e9c98a', sw: ['#0b1a2e', '#f2d79a'],
      aur: ['rgb(34 110 100)', 'rgb(96 62 130)', 'rgb(190 132 54)'],
      needle: [[92, 110, 140], [148, 168, 198], [206, 222, 242], [255, 255, 255]],
      sil: [[8, 14, 26], [16, 24, 40]],
      snow: [232, 242, 255], ribbon: [244, 248, 255], glow: [206, 224, 255], star: [250, 252, 255],
      lights: [[255, 222, 160], [255, 246, 224], [255, 200, 132]],
      orns: [[214, 48, 60], [240, 190, 88], [104, 196, 128], [246, 246, 240]],
      bell: [238, 192, 104], bow: [206, 46, 60], flake: [238, 246, 255],
      gifts: [[176, 30, 48], [236, 240, 244], [226, 178, 92], [22, 84, 62]],
    },
    frost: {
      name: '冰雪', accent: '#bfe2ff', sw: ['#0c2238', '#dff3ff'],
      aur: ['rgb(40 96 150)', 'rgb(70 80 160)', 'rgb(120 170 210)'],
      needle: [[74, 118, 156], [130, 176, 212], [196, 226, 246], [255, 255, 255]],
      sil: [[6, 16, 30], [12, 28, 46]],
      snow: [240, 250, 255], ribbon: [232, 246, 255], glow: [150, 208, 255], star: [240, 250, 255],
      lights: [[206, 236, 255], [255, 255, 255], [150, 208, 255]],
      orns: [[206, 230, 250], [112, 164, 220], [250, 252, 255], [64, 104, 178]],
      bell: [198, 226, 250], bow: [96, 150, 216], flake: [240, 250, 255],
      gifts: [[60, 108, 180], [240, 246, 252], [150, 200, 236], [26, 62, 96]],
    },
    rose: {
      name: '玫瑰', accent: '#f3b6c4', sw: ['#2a1426', '#f6b8c6'],
      aur: ['rgb(120 60 90)', 'rgb(90 60 120)', 'rgb(200 110 130)'],
      needle: [[132, 96, 118], [186, 150, 170], [228, 206, 220], [255, 250, 252]],
      sil: [[20, 12, 20], [34, 22, 32]],
      snow: [255, 236, 242], ribbon: [255, 240, 246], glow: [255, 176, 200], star: [255, 246, 248],
      lights: [[255, 190, 206], [255, 236, 240], [255, 160, 186]],
      orns: [[232, 120, 150], [250, 228, 222], [212, 158, 118], [255, 196, 210]],
      bell: [244, 196, 168], bow: [232, 96, 132], flake: [255, 244, 248],
      gifts: [[214, 96, 128], [250, 238, 232], [212, 158, 118], [70, 46, 66]],
    },
    classic: {
      name: '经典', accent: '#f0c36a', sw: ['#0c1f24', '#d8263c'],
      aur: ['rgb(30 104 84)', 'rgb(70 60 140)', 'rgb(180 120 50)'],
      needle: [[98, 118, 132], [156, 178, 190], [214, 230, 236], [255, 255, 255]],
      sil: [[8, 16, 22], [16, 28, 34]],
      snow: [232, 244, 255], ribbon: [248, 252, 255], glow: [255, 206, 150], star: [255, 248, 226],
      lights: [[255, 96, 96], [255, 210, 96], [120, 208, 255], [140, 255, 156], [255, 156, 228]],
      orns: [[206, 36, 54], [240, 190, 80], [72, 168, 112], [246, 246, 240]],
      bell: [240, 194, 96], bow: [212, 40, 56], flake: [240, 248, 255],
      gifts: [[196, 30, 48], [240, 240, 236], [58, 128, 220], [232, 186, 80]],
    },
  };
  const THEME_KEYS = Object.keys(THEMES);
  const cloneTheme = T => ({
    needle: T.needle.map(c => c.slice()), sil: T.sil.map(c => c.slice()),
    snow: T.snow.slice(), ribbon: T.ribbon.slice(), glow: T.glow.slice(), star: T.star.slice(),
    bell: T.bell.slice(), bow: T.bow.slice(), flake: T.flake.slice(),
    lights: T.lights.map(c => c.slice()), orns: T.orns.map(c => c.slice()), gifts: T.gifts.map(c => c.slice()),
  });
  const P = cloneTheme(THEMES.gold);
  let PF = null, PT = null;

  /* ---------- timeline (seconds) ---------- */
  const TL = {
    trunk: [0.8, 1.6], stroke: [1.6, 6.6], foliage: [6.6, 12.6], lights: [12.6, 16.8],
    ornaments: [16.8, 21.4], starDraw: [21.5, 22.6], ign: 22.8, finale: 23.5, dock: 24.2, end: 27.5,
  };
  const STAGES = [
    { t0: 0, t1: 6.6, num: '01', name: '一笔成形', en: 'One Stroke',
      desc: '一支金色的笔从树根出发，一口气盘旋而上，先画出树的骨架。',
      descEn: 'A gold pen leaves the roots and spirals to the top in one stroke, laying down the skeleton.' },
    { t0: 6.6, t1: 12.6, num: '02', name: '枝叶生长', en: 'Evergreen',
      desc: '松针沿着螺旋线层层舒展，自下而上，织出一座冬日森林。',
      descEn: 'Needles unfold along the spiral, tier by tier from the bottom up.' },
    { t0: 12.6, t1: 16.8, num: '03', name: '点亮灯串', en: 'Lights On',
      desc: '暖灯逐盏亮起，像把星星一颗一颗挂回树上。',
      descEn: 'Lamps come on one by one, like hanging the stars back on the tree.' },
    { t0: 16.8, t1: 21.4, num: '04', name: '挂上装饰', en: 'Ornaments',
      desc: '红与金的圆球、系着丝带的礼物，依次落位。',
      descEn: 'Red and gold baubles, then ribboned gifts, drop into place.' },
    { t0: 21.4, t1: 27.5, num: '05', name: '星光加冕', en: 'The Star',
      desc: '最后点亮树顶的那一颗星。',
      descEn: 'Finally the star on top lights up.' },
  ];

  /* ---------- tree geometry (units of tree height, y up) ---------- */
  const NSTRIDE = 12; // x y z | dx dy dz | len | shade | jitter | attachY | delay | kind
  /* 枝梢下垂量。太大底边就圆成一只碗，太小又像一根擀面杖。 */
  const DROOP = 0.06;
  const tree = (() => {
    const TIERS = 9, tiers = [], nd = [], branches = [];
    for (let i = 0; i < TIERS; i++) {
      const t = i / (TIERS - 1);
      const yBot = 0.02 + 0.80 * Math.pow(t, 0.92);
      const h = lerp(0.26, 0.155, t);
      /* 逐层收窄不走一条光滑直线：每层比平均值宽一点或窄一点，
         轮廓才有树的样子，不然就是一颗圆锥。 */
      const r = lerp(0.36, 0.075, Math.pow(t, 0.9)) * (0.95 + 0.10 * (0.5 + 0.5 * Math.sin(i * 2.4 + 0.7)));
      const K = Math.round(lerp(15, 7, t));
      const off = i * 2.399963;
      const ay = yBot + h * 0.62;
      const droopK = DROOP * (1 - 0.55 * t);
      tiers.push({ yBot, ay, r, K, off, delay: t, droopK });
      for (let k = 0; k < K; k++) {
        const phi = off + ((k + (rnd() - 0.5) * 0.55) / K) * TAU;
        /* 枝条长短不一：整圈齐刷刷地一样长，底边就是一条圆弧 */
        const rB = r * (0.80 + rnd() * 0.30);
        /* 挂件要落在真实的枝条上，所以把每根枝条的方位和长度记下来 */
        branches.push({ tier: i, phi, rB });
        const M = Math.round(lerp(330, 128, t) * (0.8 + rnd() * 0.4));
        const delay = clamp(t * 0.86 + (k / K) * 0.07 + rnd() * 0.03);
        const c = Math.cos(phi), s = Math.sin(phi);
        for (let j = 0; j < M; j++) {
          const u = Math.pow(rnd(), 0.72);
          const spread = rB * 0.36 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.06)), 0.7) * (1 - 0.3 * u) + 0.004;
          const side = rnd() * 2 - 1;
          const lat = side * spread * Math.pow(rnd(), 0.55);
          const radial = rB * u + (rnd() - 0.5) * 0.012;
          const droop = droopK * u * u;
          const y = ay - (ay - yBot) * (1 - Math.pow(1 - u, 1.5)) - droop + (rnd() - 0.5) * 0.02 * (0.35 + u) - Math.abs(lat) * 0.22;
          let kind = 0;
          let dx = c - s * side * 0.75 + (rnd() - 0.5) * 0.6;
          let dy = -0.15 - rnd() * 0.55 + (1 - u) * 0.25;
          let dz = s + c * side * 0.75 + (rnd() - 0.5) * 0.6;
          if (u > 0.3 && dy > -0.2 && rnd() < 0.62) { kind = 1; dy = 0.12 + rnd() * 0.3; }
          const dl = Math.hypot(dx, dy, dz) || 1;
          /* 极短：画出来是一粒星尘，不是一根松针 */
          const len = 0.0025 + rnd() * 0.0035;
          const shade = clamp(0.12 + u * 0.62 + (rnd() - 0.5) * 0.36);
          nd.push(c * radial - s * lat, y, s * radial + c * lat, dx / dl, dy / dl, dz / dl, len, shade, rnd(), ay, delay, kind);
        }
      }
    }
    return { tiers, branches, nd: new Float32Array(nd), n: nd.length / NSTRIDE };
  })();

  function envelope(y) {
    if (y <= 0.02) return 0.36;
    if (y <= 0.82) return lerp(0.36, 0.075, Math.pow(Math.pow((y - 0.02) / 0.80, 1 / 0.92), 0.9));
    return lerp(0.075, 0.004, clamp((y - 0.82) / 0.105));
  }

  /* 树在高度 y 处的真实外缘半径。envelope 只是各层的平均轮廓，
     树的表面其实是一层一层铺开的：在 tier 底部以外的高度上它比 envelope 窄得多，
     照着 envelope 挂东西等于把挂件悬在半空。 */
  const SURF = (() => {
    const N = 96, Y0 = -0.08, Y1 = 0.9, out = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const y = lerp(Y0, Y1, i / N);
      let best = 0;
      for (const tr of tree.tiers) {
        const A = tr.ay - tr.yBot, B = tr.droopK;
        const f = u => tr.ay - A * (1 - Math.pow(1 - u, 1.5)) - B * u * u;
        if (y > f(0) || y < f(1)) continue;
        let lo = 0, hi = 1;
        for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (f(m) > y) lo = m; else hi = m; }
        best = Math.max(best, tr.r * (lo + hi) / 2);
      }
      out[i] = best;
    }
    return { N, Y0, Y1, out };
  })();
  function surf(y) {
    const k = clamp((y - SURF.Y0) / (SURF.Y1 - SURF.Y0)) * SURF.N, i = Math.min(SURF.N - 1, k | 0);
    return lerp(SURF.out[i], SURF.out[i + 1], k - i);
  }

  const garland = (() => {
    const N = 1100, TURNS = 7.5, pts = new Float32Array((N + 1) * 3);
    for (let i = 0; i <= N; i++) {
      const p = i / N;
      const y0 = lerp(0.04, 0.905, p);
      const th = p * TURNS * TAU + 0.6;
      /* 朝向观察者的那半圈（z 最小）往下垂一点：丝带是挂上去的，不是缠上去的。
         幅度只有每圈爬升量的十分之一左右，够把直线压成弧线，又不会变成波浪。 */
      const low = 0.5 + 0.5 * Math.cos(th - 1.5 * Math.PI);
      const y = y0 - 0.016 * (1 - 0.5 * p) * low;
      const rr = (envelope(y0) * 1.035 + 0.006) * clamp(p / 0.035);
      pts[i * 3] = Math.cos(th) * rr; pts[i * 3 + 1] = y; pts[i * 3 + 2] = Math.sin(th) * rr;
    }
    return { N, pts };
  })();

  const lights = [];
  for (let i = 8; i < garland.N; i += 9) {
    const o = i * 3;
    lights.push({ x: garland.pts[o], y: garland.pts[o + 1] - 0.004, z: garland.pts[o + 2], c: lights.length, ph: rnd() * TAU, sp: 1.1 + rnd() * 2.4, r: 0.0085 + rnd() * 0.004, delay: i / garland.N, lit: false });
  }
  /* 挂件：0 彩球 / 1 金铃铛 / 2 蝴蝶结 / 3 雪花。铃铛最大最显眼，彩球小而密 */
  const ORN_KIND = [0, 0, 1, 0, 2, 0, 0, 3, 0, 1];
  const orns = [];
  for (const br of tree.branches) {
    if (rnd() > 0.34) continue;
    const tr = tree.tiers[br.tier];
    /* 挂在枝梢内侧：u 是沿这根枝条从树心走到枝梢的进度，高度和松针走同一条曲线。
       原来按层算一个平均角度和最大半径挂上去，位置正好落在两根枝条之间的空当里，
       看上去就是浮在树外的一层贴图。 */
    const u = 0.66 + rnd() * 0.18;
    const y = tr.ay - (tr.ay - tr.yBot) * (1 - Math.pow(1 - u, 1.5)) - tr.droopK * u * u - rnd() * 0.006;
    const rr = br.rB * u * 0.97;
    const kind = ORN_KIND[orns.length % ORN_KIND.length];
    const base = kind === 1 ? 0.0122 : kind === 0 ? 0.0064 : 0.0076;
    orns.push({
      x: Math.cos(br.phi) * rr, y, z: Math.sin(br.phi) * rr,
      r: base + rnd() * 0.003, kind, c: orns.length, ph: rnd() * TAU,
      delay: clamp(tr.delay * 0.8 + rnd() * 0.2), born: -9, seen: false, veil: [],
    });
  }
  /* 每只挂件身边扫过的几粒星尘：完全不被遮的挂件像贴纸，整层松针压上来又糊成一团灰，
     只留这几粒才刚好。落在挂件边缘和外侧，不盖住它的颜色。
     用独立的随机序列，不打扰松针和挂件本身的布局。 */
  const veilRnd = mulberry32(77);
  function makeVeil() {
    const v = [];
    for (let j = 0; j < 6; j++) {
      const a = veilRnd() * TAU, d = 0.5 + veilRnd() * 0.75;
      v.push([Math.cos(a) * d, Math.sin(a) * d * 0.9 - 0.1, veilRnd()]);
    }
    return v;
  }
  orns.forEach(o => { o.veil = makeVeil(); });
  const gifts = [
    { a: 0.9, d: 0.50, w: 0.105, h: 0.075, dp: 0.085, rot: 0.4, c: 0, delay: 0.55 },
    { a: 2.5, d: 0.46, w: 0.075, h: 0.11, dp: 0.075, rot: 1.1, c: 1, delay: 0.68 },
    { a: 4.2, d: 0.52, w: 0.09, h: 0.06, dp: 0.09, rot: -0.5, c: 2, delay: 0.8 },
    { a: 5.5, d: 0.44, w: 0.06, h: 0.045, dp: 0.06, rot: 0.2, c: 3, delay: 0.9 },
  ];
  gifts.forEach(g => { g.x = Math.cos(g.a) * g.d; g.z = Math.sin(g.a) * g.d; g.seen = false; });

  const flakes = [];
  for (let i = 0; i < 340; i++) flakes.push({ x: rnd(), y: rnd(), z: rnd(), r: 0.7 + rnd() * 1.5, sp: 0.018 + rnd() * 0.035, ph: rnd() * TAU });
  flakes.forEach((f, i) => { f.i = i; });
  const stars = [];
  for (let i = 0; i < 260; i++) stars.push({ x: rnd(), y: Math.pow(rnd(), 1.4) * 0.88, r: 0.4 + rnd() * 1.2, ph: rnd() * TAU, sp: 0.4 + rnd() * 1.7, c: rnd() });

  /* ---------- sprites ---------- */
  const spr = { lights: [], orns: [], glow: null, star: null, white: null, soft: null };
  /* 换主题的 1.3 秒里每帧都要重画这十几个精灵。原来每帧新建 canvas，
     一次换色就是九百多张画布的垃圾，中间必有一次 GC 卡顿。尺寸是固定的，
     所以直接复用同一批画布重画 —— 粒子里存的是画布引用，会跟着主题一起变色，
     比留下一串旧色火花更一致。 */
  function sprite(cv, s) {
    if (!cv) cv = document.createElement('canvas');
    if (cv.width !== s || cv.height !== s) cv.width = cv.height = s;
    else cv.getContext('2d').clearRect(0, 0, s, s);
    return cv;
  }
  function makeGlow(c, core = 0.8, cv) {
    const s = 64; cv = sprite(cv, s);
    const g = cv.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, rgb(mix3(c, [255, 255, 255], core), 1));
    gr.addColorStop(0.16, rgb(mix3(c, [255, 255, 255], 0.35), 0.85));
    gr.addColorStop(0.42, rgb(c, 0.28));
    gr.addColorStop(1, rgb(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    return cv;
  }
  function makeOrn(c, cv) {
    const s = 96; cv = sprite(cv, s);
    const g = cv.getContext('2d'), cx = s / 2, cy = s / 2, r = s * 0.42;
    let gr = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
    gr.addColorStop(0, rgb(mix3(c, [255, 255, 255], 0.72)));
    gr.addColorStop(0.28, rgb(mix3(c, [255, 255, 255], 0.18)));
    gr.addColorStop(0.7, rgb(c));
    gr.addColorStop(1, rgb(mix3(c, [0, 0, 0], 0.62)));
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    gr = g.createRadialGradient(cx + r * 0.3, cy + r * 0.45, r * 0.1, cx, cy, r);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.72, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,238,206,.3)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.88)';
    g.beginPath(); g.ellipse(cx - r * 0.36, cy - r * 0.42, r * 0.17, r * 0.1, -0.6, 0, TAU); g.fill();
    g.fillStyle = rgb(mix3(c, [214, 178, 110], 0.85));
    g.fillRect(cx - r * 0.2, cy - r * 1.16, r * 0.4, r * 0.2);
    return cv;
  }
  /* 金铃铛：钟形铃身 + 铃口 + 铃舌 + 顶上一个小蝴蝶结 */
  function makeBell(c, cv) {
    const s = 128; cv = sprite(cv, s);
    const g = cv.getContext('2d'), cx = s / 2, top = s * 0.20, bot = s * 0.74, w = s * 0.30;
    const body = new Path2D();
    body.moveTo(cx - w * 0.30, top);
    body.bezierCurveTo(cx - w * 0.98, top + s * 0.10, cx - w * 0.80, bot - s * 0.20, cx - w * 1.08, bot);
    body.lineTo(cx + w * 1.08, bot);
    body.bezierCurveTo(cx + w * 0.80, bot - s * 0.20, cx + w * 0.98, top + s * 0.10, cx + w * 0.30, top);
    body.closePath();
    const gr = g.createLinearGradient(cx - w, 0, cx + w, 0);
    gr.addColorStop(0, rgb(mix3(c, [0, 0, 0], 0.58)));
    gr.addColorStop(0.3, rgb(mix3(c, [255, 255, 255], 0.42)));
    gr.addColorStop(0.62, rgb(c));
    gr.addColorStop(1, rgb(mix3(c, [0, 0, 0], 0.62)));
    g.fillStyle = gr; g.fill(body);
    g.fillStyle = rgb(mix3(c, [0, 0, 0], 0.48));
    g.beginPath(); g.ellipse(cx, bot, w * 1.08, s * 0.05, 0, 0, TAU); g.fill();
    g.fillStyle = rgb(mix3(c, [0, 0, 0], 0.3));
    g.beginPath(); g.arc(cx, bot + s * 0.062, s * 0.05, 0, TAU); g.fill();
    g.fillStyle = rgb(P.bow);
    g.beginPath(); g.ellipse(cx - s * 0.078, top - s * 0.012, s * 0.08, s * 0.042, -0.5, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(cx + s * 0.078, top - s * 0.012, s * 0.08, s * 0.042, 0.5, 0, TAU); g.fill();
    g.fillStyle = rgb(mix3(P.bow, [255, 255, 255], 0.45));
    g.beginPath(); g.arc(cx, top - s * 0.004, s * 0.03, 0, TAU); g.fill();
    return cv;
  }
  /* 蝴蝶结：两个环 + 两条飘带 + 中间的结 */
  function makeBow(c, cv) {
    const s = 96; cv = sprite(cv, s);
    const g = cv.getContext('2d'), cx = s / 2, cy = s * 0.42;
    g.fillStyle = rgb(mix3(c, [0, 0, 0], 0.3));
    g.beginPath(); g.moveTo(cx - s * 0.03, cy); g.lineTo(cx - s * 0.17, cy + s * 0.38); g.lineTo(cx - s * 0.04, cy + s * 0.33); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(cx + s * 0.03, cy); g.lineTo(cx + s * 0.17, cy + s * 0.38); g.lineTo(cx + s * 0.04, cy + s * 0.33); g.closePath(); g.fill();
    g.fillStyle = rgb(c);
    g.beginPath(); g.moveTo(cx, cy);
    g.bezierCurveTo(cx - s * 0.44, cy - s * 0.30, cx - s * 0.44, cy + s * 0.30, cx, cy); g.fill();
    g.beginPath(); g.moveTo(cx, cy);
    g.bezierCurveTo(cx + s * 0.44, cy - s * 0.30, cx + s * 0.44, cy + s * 0.30, cx, cy); g.fill();
    g.fillStyle = rgb(mix3(c, [255, 255, 255], 0.4));
    g.beginPath(); g.arc(cx, cy, s * 0.078, 0, TAU); g.fill();
    return cv;
  }
  /* 雪花：六臂，每臂两对侧枝 */
  function makeFlake(c, cv) {
    const s = 96; cv = sprite(cv, s);
    const g = cv.getContext('2d'), cx = s / 2, cy = s / 2, R = s * 0.42;
    g.strokeStyle = rgb(c, 0.95); g.lineWidth = s * 0.036; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + ca * R, cy + sa * R); g.stroke();
      [[0.5, 0.25], [0.76, 0.18]].forEach(([r, len]) => {
        for (const sg of [-1, 1]) {
          const b = a + (sg * Math.PI) / 3;
          g.beginPath();
          g.moveTo(cx + ca * R * r, cy + sa * R * r);
          g.lineTo(cx + ca * R * r + Math.cos(b) * R * len, cy + sa * R * r + Math.sin(b) * R * len);
          g.stroke();
        }
      });
    }
    return cv;
  }
  function refreshSprites() {
    spr.lights = P.lights.map((c, i) => makeGlow(c, 0.8, spr.lights[i]));
    spr.orns = P.orns.map((c, i) => makeOrn(c, spr.orns[i]));
    spr.glow = makeGlow(P.glow, 0.8, spr.glow);
    spr.star = makeGlow(P.star, 0.9, spr.star);
    spr.bell = makeBell(P.bell, spr.bell);
    spr.bow = makeBow(P.bow, spr.bow);
    spr.flake = makeFlake(P.flake, spr.flake);
    if (!spr.white) {
      spr.white = makeGlow([255, 250, 240], 1);
      const s = 32, cv = document.createElement('canvas');
      cv.width = cv.height = s;
      const g = cv.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      spr.soft = cv;
    }
  }
  refreshSprites();

  /* ---------- scene state & projection ---------- */
  let stage = null, bg = null, sctx = null, bctx = null, preview = false;
  const calm = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
  const S = {
    t: 0, time: 0, paused: false,
    autoYaw: 0, userYaw: 0, yawVel: 0, yaw: 0, pitch: 0.12, pitchT: 0.12,
    mx: 0, my: 0, px: 0, py: 0,
    theme: 'gold', mix: 1, snowLevel: 1, starPulse: 0, ign: 0, ignited: false, dragging: false,
  };
  let W = 0, H = 0, DPR = 1, cx = 0, baseY = 0, TH = 0, TR = 0, F = 1;
  const MAX_PX = 3840 * 2160;
  let cY = 1, sY = 0, cP = 1, sP = 0;
  let oX = 0, oY = 0, oZ = 0, oS = 1;

  function layout() {
    if (preview) {
      const r = stage.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
    } else {
      W = window.innerWidth; H = window.innerHeight;
    }
    DPR = Math.min(window.devicePixelRatio || 1, preview ? 1.5 : 2);
    /* 5K / 超宽屏上按 DPR 2 铺满，单张画布就要五六十 MB 显存，每帧清一次也贵。
       把总像素封在 4K 以内，超了就等比降 DPR —— 树是粒子和线条，降到 1.5 看不出差别。 */
    if (W * H * DPR * DPR > MAX_PX) DPR = Math.max(1, Math.sqrt(MAX_PX / (W * H)));
    const wide = !preview && W >= 900 && W / H > 1.25;
    if (wide) {
      /* 树高收到 0.69H：树顶星星要留出上方空间，点亮时聚成的雪花才不会被视口上沿切掉 */
      TH = Math.min(H * 0.69, W * 0.40);
      cx = W * 0.665; baseY = H * 0.84;
    } else if (preview) {
      /* 0.78 而不是 0.86：礼物环半径最大 0.52·TH，加上箱角和透视放大，
         树自转到最左侧时箱角会落到 cx - 0.586·TH。0.86 时这个值刚好越过
         预览框左边界，礼物会被切掉一条边。 */
      TH = Math.min(H * 0.74, W * 0.78);
      /* 0.87 而不是 0.90：礼物在树前面，离镜头最近的那只箱角会落到基线以下
         约 0.125·TH，基线压得太低它就贴到预览框的下沿了。 */
      cx = W * 0.5; baseY = H * 0.87;
    } else {
      TH = Math.min(H * 0.44, W * 0.9);
      cx = W * 0.5; baseY = H * 0.76;
    }
    TR = TH * 0.36; F = TH * 2.6;
    stage.width = Math.round(W * DPR); stage.height = Math.round(H * DPR);
    if (bg) {
      const bd = Math.min(DPR, 1.5);
      bg.width = Math.round(W * bd); bg.height = Math.round(H * bd);
    }
  }
  function proj(x, y, z) {
    const xr = x * cY + z * sY, zr = -x * sY + z * cY;
    const yr = y * cP - zr * sP, zz = y * sP + zr * cP;
    oS = F / (F + zz);
    oX = cx + xr * oS; oY = baseY - yr * oS; oZ = zz;
  }

  /* ---------- particles ---------- */
  const sparks = [];
  const GX = new Float32Array(garland.N + 1), GY = new Float32Array(garland.N + 1), GZ = new Float32Array(garland.N + 1);
  const NB = 5, NS = 6;
  const needlePaths = [];

  /* 雪花轮廓（单位半径）：六条主臂 + 每臂三对侧枝，按线段长度均匀取点 */
  const SNOWFLAKE = (() => {
    const segs = [];
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
      segs.push([ca * 0.2, sa * 0.2, ca, sa]);
      [[0.44, 0.26], [0.66, 0.19], [0.86, 0.12]].forEach(([r, len]) => {
        for (const sgn of [-1, 1]) {
          const b = a + sgn * Math.PI / 3;
          segs.push([ca * r, sa * r, ca * r + Math.cos(b) * len, sa * r + Math.sin(b) * len]);
        }
      });
    }
    let total = 0;
    for (const s of segs) total += Math.hypot(s[2] - s[0], s[3] - s[1]);
    const N = 360, step = total / N, out = [];
    let acc = step * 0.5;
    for (const s of segs) {
      const L = Math.hypot(s[2] - s[0], s[3] - s[1]);
      while (acc < L) {
        const k = acc / L;
        out.push(s[0] + (s[2] - s[0]) * k, s[1] + (s[3] - s[1]) * k);
        acc += step;
      }
      acc -= L;
    }
    return new Float32Array(out);
  })();
  const shape = { parts: [], rot: 0 };

  function emit(x, y, n, sprite, speed, size, opt = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.25 + Math.random() * 0.75);
      sparks.push({
        x, y, vx: Math.cos(a) * v + (opt.vx || 0), vy: Math.sin(a) * v + (opt.vy || 0),
        g: opt.g ?? 60, drag: opt.drag ?? 1.4, life: 0, max: (opt.life ?? 1) * (0.5 + Math.random() * 0.7),
        size: size * (0.5 + Math.random()), sprite,
      });
    }
    if (sparks.length > 900) sparks.splice(0, sparks.length - 900);
  }
  function drawSparks(dt) {
    if (!sparks.length) return;
    const c = sctx;
    c.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dt;
      if (p.life >= p.max) { sparks.splice(i, 1); continue; }
      p.vy += p.g * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt;
      const k = 1 - p.life / p.max, sz = p.size * (0.35 + 0.65 * k);
      c.globalAlpha = k * k;
      c.drawImage(p.sprite, p.x - sz, p.y - sz, sz * 2, sz * 2);
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  /* 星光点亮 / 点星星许愿：粒子从树顶出发，聚成一片雪花，停留片刻后散成雪落下。
     SNOWFLAKE 的点按「第一条臂 → 第六条臂」顺序排列，只能整份全用 ——
     截取前一段会整条臂地丢，雪花就只剩一半。 */
  function burstSnowflake() {
    shape.parts.length = 0;
    proj(0, TH, 0);
    const sx = oX, sy = oY;
    for (let j = 0; j < SNOWFLAKE.length / 2; j++) {
      const a = Math.random() * TAU, r = Math.random() * TH * 0.05;
      shape.parts.push({
        ux: SNOWFLAKE[j * 2], uy: SNOWFLAKE[j * 2 + 1],
        sx: sx + Math.cos(a) * r, sy: sy + Math.sin(a) * r,
        wx: (Math.random() - 0.5) * TH * 0.55, wy: (Math.random() - 0.5) * TH * 0.55,
        t: -Math.random() * 0.4,
        form: 0.85 + Math.random() * 0.6,
        hold: 2.4 + Math.random() * 0.9,
        out: 1.5 + Math.random() * 0.9,
        ph: Math.random() * TAU,
        size: TH * (0.006 + Math.random() * 0.005),
        sprite: Math.random() < 0.55 ? spr.star : spr.glow,
        falling: false, fx: 0, fy: 0, vx: 0, vy: 0,
      });
    }
  }
  function drawShape(dt) {
    if (!shape.parts.length) return;
    const c = sctx, R = TH * 0.26;
    const os = F / (F + TH * sP);
    const ox = cx, oy = baseY - TH * cP * os;
    shape.rot += dt * 0.05;
    const cr = Math.cos(shape.rot), sr = Math.sin(shape.rot);
    c.globalCompositeOperation = 'lighter';
    for (let i = shape.parts.length - 1; i >= 0; i--) {
      const p = shape.parts[i];
      p.t += dt;
      if (p.t < 0) continue;
      const tx = ox + (p.ux * cr - p.uy * sr) * R, ty = oy + (p.ux * sr + p.uy * cr) * R;
      let x, y, a;
      if (p.t < p.form) {
        const k = E.outCubic(p.t / p.form), sw = Math.sin(Math.PI * k);
        x = lerp(p.sx, tx, k) + p.wx * sw;
        y = lerp(p.sy, ty, k) + p.wy * sw;
        a = 0.3 + 0.7 * k;
      } else if (p.t < p.form + p.hold) {
        x = tx + Math.sin(p.t * 1.7 + p.ph) * R * 0.006;
        y = ty + Math.cos(p.t * 1.3 + p.ph) * R * 0.006;
        a = 1 - 0.25 * ((p.t - p.form) / p.hold);
      } else {
        if (!p.falling) { p.falling = true; p.vx = (Math.random() - 0.5) * TH * 0.05; p.vy = -TH * 0.02; }
        const k = (p.t - p.form - p.hold) / p.out;
        if (k >= 1) { shape.parts.splice(i, 1); continue; }
        p.vy += TH * 0.09 * dt;
        const d = Math.max(0, 1 - 0.9 * dt);
        p.vx *= d; p.vy *= d;
        p.fx += p.vx * dt; p.fy += p.vy * dt;
        x = tx + p.fx; y = ty + p.fy;
        a = 1 - k;
      }
      const sz = p.size * (0.6 + 0.4 * a);
      c.globalAlpha = clamp(a);
      c.drawImage(p.sprite, x - sz, y - sz, sz * 2, sz * 2);
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  /* 时间轴倒退（重播 / 点步骤条往回跳）时，把一次性触发标记清掉 */
  let prevT = 0;
  function resetBursts() {
    for (const l of lights) l.lit = false;
    for (const o of orns) o.seen = false;
    for (const g of gifts) g.seen = false;
    S.ignited = false;
  }

  /* ---------- theme ---------- */
  function stepTheme(dt) {
    if (S.mix >= 1) return;
    S.mix = Math.min(1, S.mix + dt / 1.3);
    const k = E.inOutSine(S.mix);
    for (const f of ['snow', 'ribbon', 'glow', 'star', 'bell', 'bow', 'flake']) P[f] = mix3(PF[f], PT[f], k);
    for (const f of ['needle', 'sil', 'lights', 'orns', 'gifts']) P[f] = PF[f].map((c, i) => mix3(c, PT[f][i], k));
    refreshSprites();
  }
  const hex3 = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function setTheme(k) {
    if (k === S.theme || !THEMES[k]) return false;
    PF = cloneTheme(P); PT = THEMES[k]; S.theme = k; S.mix = 0;
    const a = hex3(THEMES[k].accent), r = document.documentElement.style;
    r.setProperty('--accent', THEMES[k].accent);
    r.setProperty('--accent-2', rgb(mix3(a, [255, 255, 255], 0.55)));
    r.setProperty('--accent-3', rgb(mix3(a, [0, 0, 0], 0.35)));
    THEMES[k].aur.forEach((c, i) => r.setProperty('--aur' + (i + 1), c));
    return true;
  }

  /* ---------- background ---------- */
  function hill(c, seed, shift, c1, c2, base, a1, f1, p1, a2, f2) {
    const g = c.createLinearGradient(0, H * (base - 0.06), 0, H);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    c.fillStyle = g; c.beginPath(); c.moveTo(-12, H + 12);
    for (let x = -12; x <= W + 12; x += 12) {
      const h = (x + shift) / W;
      c.lineTo(x, H * (base + a1 * Math.sin(h * f1 + p1) + a2 * Math.sin(h * f2 + seed * 2.1)));
    }
    c.lineTo(W + 12, H + 12); c.closePath(); c.fill();
  }

  function drawBg() {
    if (!bctx) return;
    const c = bctx, k = bg.width / W, time = S.time;
    const hash = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, W, H);
    const px = S.px * 12, py = S.py * 7;
    for (const s of stars) {
      const a = 0.22 + 0.6 * (0.5 + 0.5 * Math.sin(time * s.sp + s.ph));
      c.fillStyle = `rgba(255,${(232 + s.c * 20) | 0},${(208 + s.c * 46) | 0},${a})`;
      const x = s.x * W - px * (0.4 + s.r * 0.5), y = s.y * H - py;
      if (s.r > 1.25) { c.beginPath(); c.arc(x, y, s.r * 0.75, 0, TAU); c.fill(); }
      else c.fillRect(x, y, s.r * 1.2, s.r * 1.2);
    }
    const cyc = Math.floor(time / 11), ph = (time % 11) / 11;
    if (!calm && ph < 0.1) {
      const kk = ph / 0.1, ang = 0.45 + 0.35 * hash(cyc + 3), len = TH * 0.55;
      const x1 = (0.1 + 0.72 * hash(cyc)) * W + Math.cos(ang) * len * kk, y1 = (0.05 + 0.24 * hash(cyc + 7)) * H + Math.sin(ang) * len * kk;
      const x0 = x1 - Math.cos(ang) * len * 0.34, y0 = y1 - Math.sin(ang) * len * 0.34;
      const sg = c.createLinearGradient(x0, y0, x1, y1);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(1, `rgba(255,250,235,${(0.8 * Math.sin(Math.PI * kk)).toFixed(3)})`);
      c.strokeStyle = sg; c.lineWidth = 1.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }
    const hx = cx - px * 0.6, hy = baseY - TH * 0.6 - py * 0.6, mr = TH * 0.5;
    const lit = 0.5 + 0.5 * S.ign;
    const g = c.createRadialGradient(hx, hy, 0, hx, hy, mr * 1.75);
    g.addColorStop(0, rgb(mix3(P.glow, [255, 255, 255], 0.25), 0.15 * lit));
    g.addColorStop(0.3, rgb(P.glow, 0.085 * lit));
    g.addColorStop(0.65, rgb(P.glow, 0.03 * lit));
    g.addColorStop(1, rgb(P.glow, 0));
    c.fillStyle = g; c.beginPath(); c.arc(hx, hy, mr * 1.75, 0, TAU); c.fill();
    c.lineWidth = 1;
    c.strokeStyle = rgb(P.ribbon, 0.17); c.beginPath(); c.arc(hx, hy, TH * 0.585, 0, TAU); c.stroke();
    c.strokeStyle = rgb(P.ribbon, 0.08); c.beginPath(); c.arc(hx, hy, TH * 0.7, 0, TAU); c.stroke();
    c.save(); c.translate(hx, hy); c.rotate(-0.3);
    c.strokeStyle = rgb(P.ribbon, 0.13); c.beginPath(); c.ellipse(0, 0, TH * 0.78, TH * 0.2, 0, 0, TAU); c.stroke();
    const oa = time * 0.16;
    c.fillStyle = rgb(P.star, 0.9); c.beginPath(); c.arc(Math.cos(oa) * TH * 0.78, Math.sin(oa) * TH * 0.2, 2, 0, TAU); c.fill();
    c.restore();
    hill(c, 0, px * 1.4, 'rgba(13,27,42,.92)', 'rgba(5,11,20,.98)', 0.905, 0.034, 5.1, 1.3, 0.018, 11.7);
    hill(c, 1, px * 2.2, 'rgba(8,18,30,.96)', 'rgba(3,7,13,1)', 0.952, 0.028, 4.2, 4.0, 0.014, 9.3);
  }

  /* ---------- stage ---------- */
  function drawStage(dt) {
    const c = sctx, t = S.t, time = S.time;
    if (t < prevT - 1e-6) resetBursts();
    prevT = t;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.clearRect(0, 0, W, H);
    cY = Math.cos(S.yaw); sY = Math.sin(S.yaw); cP = Math.cos(S.pitch); sP = Math.sin(S.pitch);

    const pTrunk = clamp((t - TL.trunk[0]) / (TL.trunk[1] - TL.trunk[0]));
    const pStroke = E.inOutSine(clamp((t - TL.stroke[0]) / (TL.stroke[1] - TL.stroke[0])));
    const pFol = clamp((t - TL.foliage[0]) / (TL.foliage[1] - TL.foliage[0]));
    const pLit = clamp((t - TL.lights[0]) / (TL.lights[1] - TL.lights[0]));
    const pOrn = clamp((t - TL.ornaments[0]) / (TL.ornaments[1] - TL.ornaments[0]));
    const pDraw = clamp((t - TL.starDraw[0]) / (TL.starDraw[1] - TL.starDraw[0]));
    const pIgn = clamp((t - TL.ign) / 1.8);
    S.ign = pIgn;
    const aura = 0.22 * E.outCubic(pFol) + 0.78 * E.outCubic(pLit);

    if (pTrunk > 0) { drawAura(aura); drawGround(aura); drawRipples(pFol); }
    drawSnow(0, t);
    drawGifts(pOrn, 0, dt);
    drawTrunk(pTrunk, pFol);
    if (pFol > 0) { drawSilhouette(pFol); drawOrns(pOrn, 0, time, dt); drawFoliage(pFol); }
    if (pStroke > 0) {
      projectGarland();
      drawGarland(pStroke, lerp(0.96, 0.95, pFol), lerp(0.5, 0.34, pFol), clamp(TH / 520, 1, 2));
    }
    if (pLit > 0) drawLights(pLit, time, dt);
    drawOrns(pOrn, 1, time, dt);
    /* 礼物摆在树前面，得最后画，否则挂件会盖在礼物盒上 */
    drawGifts(pOrn, 1, dt);
    if (pDraw > 0) drawStar(pDraw, pIgn, time);
    if (pIgn > 0 && !S.ignited) {
      S.ignited = true;
      /* 只有正常播放经过点亮那一刻才炸开；直接跳到成品（?t=27.5 / 实验室预览）不触发 */
      if (pIgn < 1 && !preview) burstSnowflake();
    }
    if (pIgn > 0 && dt > 0 && Math.random() < dt * 7) {
      const y = 0.04 + Math.random() * 0.9, r = envelope(y) * (0.7 + Math.random() * 0.5), a = Math.random() * TAU;
      proj(Math.cos(a) * r * TH, y * TH, Math.sin(a) * r * TH);
      emit(oX, oY, 1, Math.random() < 0.6 ? spr.glow : spr.star, TH * 0.012, TH * 0.005, { g: -TH * 0.012, vy: -TH * 0.02, life: 2.4, drag: 0.5 });
    }
    drawSparks(dt);
    drawShape(dt);
    drawSnow(1, t);
    if (pTrunk > 0 && pStroke < 1) drawPen(pTrunk, pStroke, dt, time);
  }

  function drawAura(a) {
    const c = sctx, gx = cx, gy = baseY - TH * 0.46, gr = TH * 0.78;
    const g = c.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, rgb(P.glow, 0.15 * a)); g.addColorStop(0.5, rgb(P.glow, 0.05 * a)); g.addColorStop(1, rgb(P.glow, 0));
    c.fillStyle = g; c.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }

  function drawGround(a) {
    const c = sctx, gy = baseY + 0.085 * TH, rx = TR * 2.1, ry = rx * Math.max(0.1, sP) * 1.25;
    c.save(); c.translate(cx, gy); c.scale(1, ry / rx);
    let g = c.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx * 1.3);
    g.addColorStop(0, 'rgba(214,230,255,.19)'); g.addColorStop(0.55, 'rgba(200,220,255,.07)'); g.addColorStop(1, 'rgba(214,230,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx * 1.3, 0, TAU); c.fill();
    g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgb(P.glow, 0.2 * a)); g.addColorStop(0.4, rgb(P.glow, 0.07 * a)); g.addColorStop(1, rgb(P.glow, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill();
    c.restore();
  }

  /* 地面同心涟漪：一圈一圈从树下向外扩散的星尘环 */
  function drawRipples(a) {
    if (a <= 0) return;
    const c = sctx, gy = baseY + 0.085 * TH, flat = Math.max(0.1, sP) * 1.2;
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    c.setLineDash([0.1, clamp(TH / 150, 3, 9)]);
    c.lineWidth = clamp(TH / 300, 1.2, 2.6);
    for (let k = 0; k < 4; k++) {
      const ph = (S.time * 0.11 + k * 0.25) % 1;
      const rx = TR * (0.7 + ph * 3.1);
      c.globalAlpha = (1 - ph) * 0.6 * a;
      c.strokeStyle = rgb(P.snow, 0.9);
      c.beginPath(); c.ellipse(cx, gy, rx, rx * flat, 0, 0, TAU); c.stroke();
    }
    c.setLineDash([]);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  /* 树干是一根真正的圆柱：只投影轴线上的两点拿到透视系数，宽度由半径乘透视系数得到。
     四个角点都摆在 z=0 平面上的话，屏幕宽度会被乘上一个 cos(yaw)，
     树一转就瘪成一根木棍。 */
  function drawTrunk(p, pFol) {
    if (p <= 0) return;
    const c = sctx, y0 = -0.085, y1 = lerp(y0, 0.045, E.outCubic(p)), r0 = 0.021, r1 = 0.0145;
    proj(0, y0 * TH, 0); const ax = oX, ay = oY, as = oS;
    proj(0, y1 * TH, 0); const bx = oX, by = oY, bs = oS;
    const ra = r0 * TH * as, rb = r1 * TH * bs, rya = ra * sP, ryb = rb * sP;
    const body = () => {
      c.beginPath();
      c.moveTo(ax - ra, ay);
      c.ellipse(ax, ay, ra, rya, 0, Math.PI, 0, true);
      c.lineTo(bx + rb, by);
      c.ellipse(bx, by, rb, ryb, 0, 0, Math.PI, true);
      c.closePath();
    };
    /* 落地的影子：没有它，圆柱像是插在画面里而不是站在地上 */
    c.globalAlpha = 0.55 * p; c.fillStyle = 'rgb(2,5,10)';
    c.beginPath(); c.ellipse(ax, ay, ra * 2.1, rya * 2.1, 0, 0, TAU); c.fill();
    const g = c.createLinearGradient(ax - ra, 0, ax + ra, 0);
    g.addColorStop(0, '#1b1009'); g.addColorStop(0.32, '#6a4729'); g.addColorStop(0.52, '#8b6239'); g.addColorStop(1, '#170d07');
    c.globalAlpha = 0.35 + 0.65 * pFol; c.fillStyle = g;
    body(); c.fill();
    if (pFol < 1) {
      c.globalAlpha = 1 - pFol; c.strokeStyle = rgb(P.ribbon, 0.9); c.lineWidth = clamp(TH / 520, 1, 2); c.lineJoin = 'round';
      body(); c.stroke();
    }
    c.globalAlpha = 1;
  }

  function drawSilhouette(pF) {
    const c = sctx;
    for (const tr of tree.tiers) {
      const g = clamp((pF - tr.delay * 0.86) / 0.14);
      if (g <= 0) continue;
      const rb = tr.r * TH * 0.8 * E.outCubic(g), rt = Math.max(0.8, rb * 0.05);
      proj(0, tr.yBot * TH, 0); const bx = oX, by = oY, bs = oS;
      proj(0, tr.ay * TH, 0); const tx = oX, ty = oY, ts = oS;
      const rbx = rb * bs, rby = rbx * sP, rtx = rt * ts, rty = rtx * sP;
      /* 两条侧边走弧线：枝条是先伸出去再往下垂的，直线边会在枝梢外面露出一条硬棱 */
      const my = lerp(by, ty, 0.5) + (by - ty) * 0.24;
      const gr = c.createLinearGradient(0, ty, 0, by + rby);
      gr.addColorStop(0, rgb(P.sil[0])); gr.addColorStop(1, rgb(P.sil[1]));
      c.globalAlpha = 0.42 * g; c.fillStyle = gr;
      c.beginPath();
      c.moveTo(bx - rbx, by);
      c.ellipse(bx, by, rbx, rby, 0, Math.PI, 0, true);
      c.quadraticCurveTo(lerp(bx + rbx, tx + rtx, 0.5) + (rbx - rtx) * 0.2, my, tx + rtx, ty);
      c.ellipse(tx, ty, rtx, rty, 0, 0, Math.PI, true);
      c.quadraticCurveTo(lerp(bx - rbx, tx - rtx, 0.5) - (rbx - rtx) * 0.2, my, bx - rbx, by);
      c.closePath(); c.fill();
    }
    c.globalAlpha = 1;
  }

  function drawFoliage(pF) {
    const c = sctx, nd = tree.nd, n = tree.n, NBK = NB * (NS + 1);
    for (let i = 0; i < NBK; i++) needlePaths[i] = new Path2D();
    const lw = clamp(TH / 620, 0.75, 1.5), invR = 1 / (TR * 1.2), full = pF >= 1;
    for (let i = 0; i < n; i++) {
      const o = i * NSTRIDE;
      let e = 1, L = nd[o + 6] * TH;
      if (!full) {
        const g = (pF - nd[o + 10] * 0.78) / 0.22;
        if (g <= 0) continue;
        e = g >= 1 ? 1 : 1 - (1 - g) * (1 - g) * (1 - g);
        if (g < 1) L *= g;
      }
      const ay = nd[o + 9];
      const x = nd[o] * e * TH, y = (ay + (nd[o + 1] - ay) * e) * TH, z = nd[o + 2] * e * TH;
      let xr = x * cY + z * sY, zr = -x * sY + z * cY;
      let yr = y * cP - zr * sP;
      const zz = y * sP + zr * cP, s = F / (F + zz);
      const px = cx + xr * s, py = baseY - yr * s;
      const band = clamp((zz * invR * 0.5 + 0.5) * NB + nd[o + 8] * 0.999, 0, NB - 1) | 0;
      const x2 = x + nd[o + 3] * L, y2 = y + nd[o + 4] * L, z2 = z + nd[o + 5] * L;
      xr = x2 * cY + z2 * sY; zr = -x2 * sY + z2 * cY; yr = y2 * cP - zr * sP;
      const p = needlePaths[band * (NS + 1) + (nd[o + 11] ? NS : Math.min(NS - 1, (nd[o + 7] * NS) | 0))];
      p.moveTo(px, py); p.lineTo(cx + xr * s, baseY - yr * s);
    }
    c.lineCap = 'round';
    /* 星尘：叠加混合，密度高的地方自然烧成一片白光 */
    c.globalCompositeOperation = 'lighter';
    for (let b = 0; b < NB; b++) {
      const da = lerp(0.24, 1, b / (NB - 1));
      c.globalAlpha = da * 0.6; c.lineWidth = lw;
      for (let k = 0; k < NS; k++) {
        const f = (k / (NS - 1)) * 3, i0 = Math.min(2, Math.floor(f));
        c.strokeStyle = rgb(mix3(P.needle[i0], P.needle[i0 + 1], f - i0));
        c.stroke(needlePaths[b * (NS + 1) + k]);
      }
      c.globalAlpha = da * 0.95; c.lineWidth = lw * 1.15; c.strokeStyle = rgb(P.snow, 0.9);
      c.stroke(needlePaths[b * (NS + 1) + NS]);
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  function projectGarland() {
    const N = garland.N, p = garland.pts;
    for (let i = 0; i <= N; i++) {
      const x = p[i * 3] * TH, y = p[i * 3 + 1] * TH, z = p[i * 3 + 2] * TH;
      const xr = x * cY + z * sY, zr = -x * sY + z * cY;
      const yr = y * cP - zr * sP, zz = y * sP + zr * cP, s = F / (F + zz);
      GX[i] = cx + xr * s; GY[i] = baseY - yr * s; GZ[i] = zz;
    }
  }

  function drawGarland(p, aFront, aBack, width) {
    const c = sctx, N = garland.N, n = p * N, last = Math.floor(n);
    if (last < 1) return;
    c.lineCap = 'round'; c.lineJoin = 'round';
    let i = 0;
    while (i < last) {
      const front = GZ[i] <= 0;
      c.beginPath(); c.moveTo(GX[i], GY[i]);
      let j = i + 1;
      while (j <= last && (GZ[j] <= 0) === front) j++;
      /* 逐点连过去。原来只连首尾两点，等于把每半圈螺旋压成一条直线，
         整条丝带就成了锯齿折线；沿着投影点走才是真正的盘旋曲线。 */
      for (let k = i + 1; k < j; k++) c.lineTo(GX[k], GY[k]);
      if (j > last && n > last) c.lineTo(lerp(GX[last], GX[last + 1], n - last), lerp(GY[last], GY[last + 1], n - last));
      const a = front ? aFront : aBack;
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgb(P.ribbon, a * 0.2); c.lineWidth = width * 5; c.stroke();
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = rgb(P.ribbon, a); c.lineWidth = width; c.stroke();
      i = Math.max(j - 1, i + 1);
    }
  }

  function drawLights(pL, time, dt) {
    const c = sctx, n = P.lights.length;
    c.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const on = clamp((pL - l.delay * 0.9) / 0.1);
      if (on <= 0) continue;
      proj(l.x * TH, l.y * TH, l.z * TH);
      const front = oZ <= 0;
      if (!l.lit) {
        l.lit = true;
        /* 亮起来的那一帧炸开一小簇金粉；跳到成品时不触发（on 已是 1） */
        if (on < 1 && dt > 0) emit(oX, oY, front ? 6 : 2, spr.glow, TH * 0.05, TH * 0.007, { g: TH * 0.07, life: 0.9, drag: 1.6 });
      }
      const tw = 0.58 + 0.42 * Math.sin(time * l.sp + l.ph);
      const flash = on < 1 ? 1 + (1 - on) * 1.8 : 1;
      const size = l.r * TH * oS * (0.75 + 0.55 * tw) * flash;
      c.globalAlpha = clamp((front ? 1 : 0.3) * on * tw);
      c.drawImage(spr.lights[l.c % n], oX - size, oY - size, size * 2, size * 2);
      if (front) {
        c.globalAlpha = clamp(on * tw); c.fillStyle = '#fff';
        c.beginPath(); c.arc(oX, oY, Math.max(0.7, size * 0.08), 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  /* pass 0 = 转到树后的挂件（画在枝叶之前，隔着整棵树只剩一点颜色）；
     pass 1 = 正面的挂件（画在枝叶之后，用影子、光晕和扫过的几粒星尘把自己嵌进树里）。 */
  function drawOrns(pO, pass, time, dt) {
    const c = sctx, n = P.orns.length, lw = clamp(TH / 620, 0.75, 1.5);
    for (const o of orns) {
      proj(o.x * TH, o.y * TH, o.z * TH);
      const front = oZ <= 0;
      if ((pass === 1) !== front) continue;
      const g = o.born > -1 ? clamp((time - o.born) / 0.5) : clamp((pO - o.delay * 0.82) / 0.18);
      if (g <= 0) continue;
      if (!o.seen) {
        o.seen = true;
        if (g < 1 && dt > 0) emit(oX, oY, front ? 5 : 2, spr.star, TH * 0.06, TH * 0.006, { g: TH * 0.1, life: 0.8, drag: 1.8 });
      }
      const R = o.r * TH * oS * E.outBack(g), D = R / 0.42, bob = Math.sin(time * 1.4 + o.ph) * 0.0016 * TH;
      const sp = o.kind === 1 ? spr.bell : o.kind === 2 ? spr.bow : o.kind === 3 ? spr.flake : spr.orns[o.c % n];
      /* 越往里越暗：背面的挂件隔着整棵树，只剩一点颜色 */
      const fade = lerp(1, 0.3, clamp(oZ / TR * 0.5 + 0.5));
      if (front) {
        /* 枝叶落在挂件上的影子：没有它，挂件像一张贴纸浮在树面上 */
        c.globalAlpha = 0.24 * fade * clamp(g); c.fillStyle = 'rgb(3,7,14)';
        c.beginPath(); c.ellipse(oX, oY + D * 0.42, D * 0.78, D * 0.48, 0, 0, TAU); c.fill();
        /* 一圈冷光晕：让挂件和周围的星尘说同一种光 */
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.24 * fade * clamp(g);
        c.drawImage(spr.soft, oX - D * 1.6, oY - D * 1.6, D * 3.2, D * 3.2);
        c.globalCompositeOperation = 'source-over';
      }
      c.globalAlpha = fade;
      if (o.kind === 1) {
        /* 铃铛挂在铃顶那一端，轻轻摆 */
        c.save(); c.translate(oX, oY + bob - D * 0.6);
        c.rotate(Math.sin(time * 1.1 + o.ph) * 0.16);
        c.drawImage(sp, -D, -D * 0.4, D * 2, D * 2);
        c.restore();
      } else if (o.kind >= 2) {
        /* 蝴蝶结和雪花是薄片，贴在枝面上：转到树侧时跟着变窄，而不是永远正对镜头 */
        const side = clamp(Math.abs(oX - cx) / oS / (Math.hypot(o.x, o.z) * TH));
        c.save(); c.translate(oX, oY + bob); c.scale(lerp(1, 0.46, side * side), 1);
        c.drawImage(sp, -D, -D, D * 2, D * 2);
        c.restore();
      } else {
        c.drawImage(sp, oX - D, oY + bob - D, D * 2, D * 2);
      }
      if (front) {
        /* 枝梢扫过挂件的几粒星尘：整层松针压上来会把颜色冲成一团灰，
           只留这几粒才刚好 —— 看得出它被枝叶碰着，又看得清它是什么。 */
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.55 * fade * clamp(g);
        c.strokeStyle = rgb(P.snow, 0.9); c.lineWidth = lw; c.lineCap = 'round';
        c.beginPath();
        for (const [vx, vy, vs] of o.veil) {
          const x0 = oX + vx * D, y0 = oY + bob + vy * D, l = D * 0.22 * (0.6 + vs);
          c.moveTo(x0, y0); c.lineTo(x0 + l * 0.55, y0 + l * 0.5);
        }
        c.stroke();
        c.globalCompositeOperation = 'source-over';
      }
    }
    c.globalAlpha = 1;
  }

  function drawGifts(pO, pass, dt) {
    const c = sctx;
    const mid = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
    for (const gf of gifts) {
      proj(gf.x * TH, 0, gf.z * TH);
      if ((pass === 1) !== (oZ <= 0)) continue;
      const g = clamp((pO - gf.delay) / 0.12);
      if (g <= 0) continue;
      if (!gf.seen) {
        gf.seen = true;
        if (g < 1 && dt > 0) {
          proj(gf.x * TH, 0, gf.z * TH);
          emit(oX, oY, 12, spr.soft, TH * 0.09, TH * 0.012, { g: -TH * 0.02, life: 1.1, drag: 2.2 });
        }
      }
      const sc = E.outBack(g), y0 = -0.085 + (1 - E.outCubic(g)) * 0.12;
      const w = gf.w * sc, d = gf.dp * sc, h = gf.h * sc;
      const ca = Math.cos(gf.rot), sa = Math.sin(gf.rot);
      proj(gf.x * TH, -0.085 * TH, gf.z * TH);
      c.fillStyle = `rgba(0,0,0,${0.32 * g})`;
      c.beginPath(); c.ellipse(oX, oY + TH * 0.004, w * TH * 0.78 * oS, w * TH * 0.78 * oS * Math.max(0.12, sP), 0, 0, TAU); c.fill();
      const loc = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
      const bot = [], top = [];
      for (const [lx, lz] of loc) {
        const x = (gf.x + lx * ca - lz * sa) * TH, z = (gf.z + lx * sa + lz * ca) * TH;
        proj(x, y0 * TH, z); bot.push([oX, oY]);
        proj(x, (y0 + h) * TH, z); top.push([oX, oY]);
      }
      const base = P.gifts[gf.c % P.gifts.length], rib = P.ribbon;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, ex = loc[j][0] - loc[i][0], ez = loc[j][1] - loc[i][1];
        const nl = Math.hypot(ex, ez) || 1;
        const nx0 = (ez * ca + ex * sa) / nl, nz0 = (ez * sa - ex * ca) / nl;
        const nxr = nx0 * cY + nz0 * sY, nzr = -nx0 * sY + nz0 * cY;
        if (nzr >= 0) continue;
        const shade = 0.5 - 0.5 * nxr;
        c.fillStyle = rgb(mix3(base, [0, 0, 0], 0.6 - 0.45 * shade));
        c.beginPath(); c.moveTo(bot[i][0], bot[i][1]); c.lineTo(bot[j][0], bot[j][1]); c.lineTo(top[j][0], top[j][1]); c.lineTo(top[i][0], top[i][1]); c.closePath(); c.fill();
        c.fillStyle = rgb(mix3(rib, [0, 0, 0], 0.5 - 0.4 * shade));
        c.beginPath();
        const a = mid(bot[i], bot[j], 0.37), b = mid(bot[i], bot[j], 0.63), e = mid(top[i], top[j], 0.63), f = mid(top[i], top[j], 0.37);
        c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.lineTo(f[0], f[1]); c.closePath(); c.fill();
      }
      c.fillStyle = rgb(mix3(base, [255, 255, 255], 0.16));
      c.beginPath(); c.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < 4; i++) c.lineTo(top[i][0], top[i][1]);
      c.closePath(); c.fill();
      c.strokeStyle = rgb(rib, 0.95); c.lineWidth = Math.max(1, TH * 0.006);
      c.beginPath();
      c.moveTo((top[0][0] + top[1][0]) / 2, (top[0][1] + top[1][1]) / 2); c.lineTo((top[2][0] + top[3][0]) / 2, (top[2][1] + top[3][1]) / 2);
      c.moveTo((top[1][0] + top[2][0]) / 2, (top[1][1] + top[2][1]) / 2); c.lineTo((top[3][0] + top[0][0]) / 2, (top[3][1] + top[0][1]) / 2);
      c.stroke();
      proj(gf.x * TH, (y0 + h) * TH, gf.z * TH);
      const bx = oX, by = oY, br = TH * 0.014 * sc;
      c.fillStyle = rgb(mix3(rib, [255, 255, 255], 0.25));
      c.beginPath(); c.ellipse(bx - br * 0.9, by - br * 0.5, br, br * 0.55, -0.5, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(bx + br * 0.9, by - br * 0.5, br, br * 0.55, 0.5, 0, TAU); c.fill();
      c.beginPath(); c.arc(bx, by - br * 0.3, br * 0.42, 0, TAU); c.fill();
    }
  }

  function drawStar(pDraw, pIgn, time) {
    const c = sctx;
    proj(0, 1.0 * TH, 0);
    const sx = oX, sy = oY, R = 0.068 * TH * (1 + 0.25 * S.starPulse);
    const rot = -Math.PI / 2 + Math.sin(time * 0.7) * 0.07;
    const V = [];
    /* 八芒星：四个长角 + 四个短角 */
    for (let i = 0; i < 16; i++) {
      const a = rot + (i * Math.PI) / 8, rr = i % 2 ? R * 0.34 : (i % 4 === 0 ? R : R * 0.66);
      V.push([sx + Math.cos(a) * rr, sy + Math.sin(a) * rr]);
    }
    if (pIgn > 0) {
      const pulse = 1 + 0.06 * Math.sin(time * 2.1) + 0.6 * S.starPulse;
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(sx, sy, 0, sx, sy, R * 6.5 * pulse);
      g.addColorStop(0, rgb(P.star, 0.4 * pIgn)); g.addColorStop(0.22, rgb(P.star, 0.15 * pIgn)); g.addColorStop(1, rgb(P.star, 0));
      c.fillStyle = g; c.beginPath(); c.arc(sx, sy, R * 6.5 * pulse, 0, TAU); c.fill();
      const fw = R * 5.6 * pulse * E.outCubic(pIgn), fh = R * 0.85, fv = fw * 0.72;
      c.globalAlpha = 0.5 * pIgn;
      c.drawImage(spr.star, sx - fw, sy - fh, fw * 2, fh * 2);
      c.drawImage(spr.star, sx - fh, sy - fv, fh * 2, fv * 2);
      c.globalAlpha = 1;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + time * 0.07, len = R * (k % 2 ? 3.4 : 6.4) * pulse * E.outCubic(pIgn), wd = R * (k % 2 ? 0.045 : 0.07);
        const ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len, nx = Math.cos(a + Math.PI / 2) * wd, ny = Math.sin(a + Math.PI / 2) * wd;
        const lg = c.createLinearGradient(sx, sy, ex, ey);
        lg.addColorStop(0, rgb(P.star, 0.42 * pIgn)); lg.addColorStop(1, rgb(P.star, 0));
        c.fillStyle = lg; c.beginPath(); c.moveTo(sx + nx, sy + ny); c.lineTo(ex, ey); c.lineTo(sx - nx, sy - ny); c.closePath(); c.fill();
      }
      if (pIgn < 1) {
        const k = E.outCubic(pIgn), fr = R * (1 + 5 * k), fa = (1 - pIgn) * (1 - pIgn) * 0.55;
        c.strokeStyle = rgb(P.star, (1 - pIgn) * 0.9); c.lineWidth = 1.5;
        c.beginPath(); c.arc(sx, sy, R * (1 + 9 * k), 0, TAU); c.stroke();
        const fg = c.createRadialGradient(sx, sy, 0, sx, sy, fr);
        fg.addColorStop(0, `rgba(255,250,235,${fa})`); fg.addColorStop(0.5, `rgba(255,250,235,${fa * 0.35})`); fg.addColorStop(1, 'rgba(255,250,235,0)');
        c.fillStyle = fg; c.beginPath(); c.arc(sx, sy, fr, 0, TAU); c.fill();
      }
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = clamp(pIgn * 1.5);
      for (let i = 0; i < 16; i++) {
        const j = (i + 1) % 16;
        c.fillStyle = rgb(i % 2 ? mix3(P.star, [150, 96, 36], 0.5) : mix3(P.star, [255, 255, 255], 0.5));
        c.beginPath(); c.moveTo(sx, sy); c.lineTo(V[i][0], V[i][1]); c.lineTo(V[j][0], V[j][1]); c.closePath(); c.fill();
      }
      c.globalAlpha = 1;
    }
    const segs = pDraw * 16, whole = Math.floor(segs), f = segs - whole;
    c.strokeStyle = rgb(P.star, lerp(0.95, 0.55, pIgn)); c.lineWidth = clamp(TH / 420, 1, 2); c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(V[0][0], V[0][1]);
    for (let i = 1; i <= whole; i++) c.lineTo(V[i % 16][0], V[i % 16][1]);
    if (f > 0 && whole < 16) { const a = V[whole % 16], b = V[(whole + 1) % 16]; c.lineTo(lerp(a[0], b[0], f), lerp(a[1], b[1], f)); }
    c.stroke();
  }

  function drawSnow(pass, t) {
    const amt = lerp(0.3, 1, clamp((t - TL.ign) / 2.5)) * Math.min(1, S.snowLevel * 1.6);
    if (amt <= 0) return;
    const c = sctx, count = 110 + 230 * S.snowLevel;
    for (const f of flakes) {
      if (f.i >= count) continue;
      const front = f.z > 0.5;
      if ((pass === 1) !== front) continue;
      if (front && f.z > 0.86) {
        const r = 5 + (f.z - 0.86) * 46;
        c.globalAlpha = 0.2 * amt; c.drawImage(spr.soft, f.x * W - r, f.y * H - r, r * 2, r * 2);
      } else {
        const r = front ? 1.3 + (f.z - 0.5) * 2.6 : 0.6 + f.z * 1.1;
        c.globalAlpha = (front ? 0.55 + (f.z - 0.5) * 0.7 : 0.2 + f.z * 0.5) * amt;
        c.fillStyle = '#fff'; c.beginPath(); c.arc(f.x * W, f.y * H, r, 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  function drawPen(pTrunk, pStroke, dt, time) {
    const c = sctx;
    let hx, hy;
    if (pStroke > 0) {
      const f = pStroke * garland.N, i = Math.min(garland.N - 1, Math.floor(f));
      hx = lerp(GX[i], GX[i + 1], f - i); hy = lerp(GY[i], GY[i + 1], f - i);
    } else {
      proj(0, lerp(-0.085, 0.045, E.outCubic(pTrunk)) * TH, 0); hx = oX; hy = oY;
    }
    const r = TH * 0.04;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.4; c.drawImage(spr.glow, hx - r * 3.4, hy - r * 3.4, r * 6.8, r * 6.8);
    c.globalAlpha = 1; c.drawImage(spr.white, hx - r, hy - r, r * 2, r * 2);
    const L = r * (2.4 + 0.6 * Math.sin(time * 11));
    c.strokeStyle = rgb(P.star, 0.85); c.lineWidth = 1; c.lineCap = 'round';
    c.beginPath(); c.moveTo(hx - L, hy); c.lineTo(hx + L, hy); c.moveTo(hx, hy - L); c.lineTo(hx, hy + L); c.stroke();
    c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 2; i++) emit(hx, hy, 1, Math.random() < 0.5 ? spr.glow : spr.star, TH * 0.07, TH * 0.006, { g: TH * 0.09, life: 0.9, drag: 1.6 });
  }

  /* ---------- interaction ---------- */
  function wish() {
    S.starPulse = 1;
    proj(0, TH, 0);
    emit(oX, oY, 46, spr.star, TH * 0.42, TH * 0.016, { g: TH * 0.1, life: 1.6, drag: 1.1 });
    emit(oX, oY, 18, spr.glow, TH * 0.2, TH * 0.03, { g: 0, life: 1.2, drag: 2 });
    burstSnowflake();
  }
  /* 点一下画布：点在星星上是许愿，点在树身上挂一个装饰。返回 'wish' / 'orn' / null */
  function tap(x, y) {
    proj(0, TH, 0);
    if (S.t > TL.starDraw[1] && Math.hypot(x - oX, y - oY) < 0.09 * TH) { wish(); return 'wish'; }
    if (S.t < TL.foliage[1]) return null;
    const ry = (baseY - y) / TH, rx = x - cx;
    if (ry < -0.02 || ry > 0.94) return null;
    const r = surf(ry) * TH * 0.98;
    if (Math.abs(rx) > r) return null;
    const phi = S.yaw - Math.acos(clamp(rx / r, -1, 1)), rr = surf(ry) * 0.97;
    orns.push({
      x: Math.cos(phi) * rr, y: ry - 0.012, z: Math.sin(phi) * rr,
      r: 0.008 + Math.random() * 0.004, kind: 0, c: (Math.random() * P.orns.length) | 0,
      ph: Math.random() * TAU, delay: 0, born: S.time, seen: true, veil: makeVeil(),
    });
    emit(x, y, 14, spr.glow, TH * 0.16, TH * 0.012, { g: TH * 0.12, life: 1.1 });
    return 'orn';
  }

  /* ---------- per-frame advance ---------- */
  function tick(dt, step) {
    S.time += step;
    if (!S.paused) S.t = Math.min(TL.end, S.t + step);
    if (!calm && !S.dragging) S.autoYaw += 0.16 * dt;
    S.userYaw += S.yawVel * dt;
    S.yawVel *= Math.exp(-dt * 2.4);
    S.pitch += (S.pitchT - S.pitch) * Math.min(1, dt * 5);
    S.px += (S.mx - S.px) * Math.min(1, dt * 2.5);
    S.py += (S.my - S.py) * Math.min(1, dt * 2.5);
    S.yaw = S.autoYaw + S.userYaw + S.px * 0.18;
    S.starPulse *= Math.exp(-dt * 2.4);
    for (const f of flakes) {
      f.y += f.sp * (0.5 + f.z) * dt;
      f.x += (0.006 + Math.sin(S.time * 0.5 + f.ph) * 0.012) * (0.4 + f.z) * dt;
      if (f.y > 1.03) { f.y = -0.03; f.x = Math.random(); }
      if (f.x > 1.03) f.x -= 1.06; else if (f.x < -0.03) f.x += 1.06;
    }
    stepTheme(dt);
    drawBg();
    drawStage(dt);
  }

  /* ---------- mount ---------- */
  function mount(opts) {
    stage = opts.stage;
    sctx = stage.getContext('2d');
    bg = opts.bg || null;
    bctx = bg ? bg.getContext('2d') : null;
    preview = !!opts.preview;
    layout();
  }

  window.NOEL = {
    TAU, clamp, lerp, E, rgb, mix3, calm,
    THEMES, THEME_KEYS, TL, STAGES, P, S,
    tree, lights, orns, gifts, garland, flakes, stars, spr, sparks, shape,
    layout, mount, tick, setTheme, stepTheme, refreshSprites, resetBursts,
    tap, wish, burstSnowflake, emit,
    size: () => ({ w: W, h: H }),
  };
})();
