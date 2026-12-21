/* ============================================================
   NOËL — ui：DOM 接线、交互、音乐、双语、主循环
   依赖 window.NOEL（assets/js/noel/noel-scene.js）
   ============================================================ */
(function () {
  'use strict';

  var N = window.NOEL;
  if (!N) return;
  var S = N.S, TL = N.TL, STAGES = N.STAGES, clamp = N.clamp, lerp = N.lerp;
  var $ = function (id) { return document.getElementById(id); };
  var d = document, root = d.documentElement;
  var el = {
    cv: $('stage'),
    stageNum: $('stageNum'), stageTitle: $('stageTitle'), stageEn: $('stageEn'), stageDesc: $('stageDesc'),
    stageView: $('stageView'), finaleView: $('finaleView'), yearLabel: $('yearLabel'),
    specLine: $('specLine'), countdown: $('countdown'),
    stepper: $('stepper'), steps: [].slice.call(d.querySelectorAll('.step')), btnSkip: $('btnSkip'),
    dock: $('dock'), btnReplay: $('btnReplay'), themes: $('themes'),
    btnSnow: $('btnSnow'), snowLabel: $('snowLabel'), btnWish: $('btnWish'), hint: $('hint'),
    btnRestore: $('btnRestore'), btnSound: $('btnSound'), soundLabel: $('soundLabel'), btnPhoto: $('btnPhoto'),
    gate: $('gate'), btnStart: $('btnStart'), btnStartMute: $('btnStartMute'),
  };
  if (!el.cv) return;

  var params = new URLSearchParams(location.search);
  var STATIC = params.get('static') === '1';
  var MUSIC_SRC = '../assets/media/noel/last-christmas.m4a';

  /* ---------- 双语 ---------- */
  var LANG_KEY = 'site-lang', lang = 'zh';
  try { lang = localStorage.getItem(LANG_KEY) || 'zh'; } catch (e) {}
  if (lang !== 'en') lang = 'zh';

  var TXT = {
    zh: {
      title: 'NOËL · 一棵圣诞树的绘制过程',
      snow: ['雪 · 轻', '雪 · 密', '雪 · 关'],
      music: ['音乐', '音乐 · 开', '音乐 · 载入中'],
      spec: function (n) { return '松针 ' + n.needles + ' · 灯 ' + n.lights + ' · 装饰 ' + n.orns + ' · 礼物 ' + n.gifts + ' · 全程 ' + n.sec + ' 秒'; },
      countdown: function (days) { return days === 0 ? '今天是圣诞节' : '距圣诞节 ' + days + ' 天'; },
      days: '天',
    },
    en: {
      title: 'NOËL — how a Christmas tree gets drawn',
      snow: ['Snow · light', 'Snow · dense', 'Snow · off'],
      music: ['Music', 'Music · on', 'Music · loading'],
      spec: function (n) { return n.needles + ' needles · ' + n.lights + ' lamps · ' + n.orns + ' baubles · ' + n.gifts + ' gifts · ' + n.sec + ' s'; },
      countdown: function (days) { return days === 0 ? 'Today is Christmas Day' : days + ' days to Christmas'; },
      days: 'd',
    },
  };
  var T = TXT[lang];

  d.querySelectorAll('[data-i18n]').forEach(function (n) {
    if (n.getAttribute('data-zh') === null) n.setAttribute('data-zh', n.innerHTML);
  });

  var counts = (function () {
    var num = function (v) { return v.toLocaleString('en-US'); };
    return {
      needles: num(N.tree.n), lights: num(N.lights.length),
      orns: num(N.orns.length), gifts: num(N.gifts.length), sec: String(TL.end),
    };
  })();

  function renderDynamic() {
    var s = STAGES[Math.max(0, curStage)];
    if (s) {
      el.stageNum.textContent = s.num;
      el.stageTitle.textContent = s.name;
      el.stageEn.textContent = s.en;
      el.stageDesc.textContent = lang === 'en' ? s.descEn : s.desc;
    }
    el.snowLabel.textContent = T.snow[snowIdx];
    el.soundLabel.textContent = T.music[musicState];
    el.specLine.textContent = T.spec(counts);
    renderCountdown();
    d.title = T.title;
  }
  function applyLang(next) {
    if (next !== 'zh' && next !== 'en') return;
    lang = next; T = TXT[lang];
    root.dataset.lang = lang;
    root.lang = lang === 'en' ? 'en' : 'zh-CN';
    d.querySelectorAll('[data-i18n]').forEach(function (n) {
      var v = n.getAttribute(lang === 'en' ? 'data-en' : 'data-zh');
      if (v !== null) n.innerHTML = v;
    });
    d.querySelectorAll('.ls-btn').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-lang-set') === lang ? 'true' : 'false');
    });
    renderDynamic();
  }
  d.querySelectorAll('.ls-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      var next = b.getAttribute('data-lang-set');
      if (next === lang) return;
      try { localStorage.setItem(LANG_KEY, next); } catch (e) {}
      applyLang(next);
    });
  });

  /* ---------- countdown ---------- */
  var daysToXmas = (function () {
    var now = new Date(), y = now.getFullYear();
    var target = new Date(y, 11, 25);
    if (now.getTime() > new Date(y, 11, 26).getTime()) target = new Date(y + 1, 11, 25);
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return { year: target.getFullYear(), days: Math.round((target - today) / 864e5) };
  })();
  function renderCountdown() {
    el.yearLabel.textContent = String(daysToXmas.year);
    el.countdown.textContent = T.countdown(daysToXmas.days);
  }

  /* ---------- stage / view ---------- */
  var curStage = -1, view = 'stage', dockOn = false, stageTimer = 0, hintTimer = 0;
  var lastP = new Array(STAGES.length).fill(-1);

  function stageAt(t) {
    for (var i = STAGES.length - 1; i >= 0; i--) if (t >= STAGES[i].t0) return i;
    return 0;
  }
  function applyStage(i, instant) {
    if (i === curStage) return;
    curStage = i;
    var fill = function () {
      var s = STAGES[i];
      el.stageNum.textContent = s.num;
      el.stageTitle.textContent = s.name;
      el.stageEn.textContent = s.en;
      el.stageDesc.textContent = lang === 'en' ? s.descEn : s.desc;
      el.stageView.classList.remove('is-out');
    };
    clearTimeout(stageTimer);
    if (instant) fill();
    else { el.stageView.classList.add('is-out'); stageTimer = setTimeout(fill, 340); }
    el.steps.forEach(function (b, k) {
      b.classList.toggle('is-active', k === i);
      b.classList.toggle('is-done', k < i);
    });
  }
  function setView(v) {
    if (v === view) return;
    view = v;
    if (v === 'finale') {
      el.finaleView.classList.remove('is-hidden');
      void el.finaleView.offsetWidth;
      el.finaleView.classList.add('is-in');
      el.stageView.classList.add('is-hidden');
    } else {
      el.finaleView.classList.remove('is-in');
      el.finaleView.classList.add('is-hidden');
      el.stageView.classList.remove('is-hidden');
    }
  }
  function setDock(on) {
    if (on === dockOn) return;
    dockOn = on;
    el.dock.classList.toggle('is-on', on);
    clearTimeout(hintTimer);
    if (on) { el.hint.classList.add('is-on'); hintTimer = setTimeout(function () { el.hint.classList.remove('is-on'); }, 9000); }
    else el.hint.classList.remove('is-on');
    el.btnSkip.classList.toggle('is-off', on);
  }
  function seek(t) {
    S.t = clamp(t, 0, TL.end);
    /* 手工挂上去的装饰在回到点亮之前清掉，否则它们会一直留在树上 */
    if (S.t < TL.finale) {
      for (var i = N.orns.length - 1; i >= 0; i--) if (N.orns[i].born > -1) N.orns.splice(i, 1);
    }
    setDock(S.t >= TL.dock);
    if (S.t < TL.finale) setView('stage');
    applyStage(stageAt(S.t), true);
  }
  function replay() {
    N.sparks.length = 0;
    N.shape.parts.length = 0;
    N.resetBursts();
    seek(0);
  }

  /* ---------- themes ---------- */
  function syncSwatches() {
    [].slice.call(el.themes.children).forEach(function (c, i) {
      c.classList.toggle('is-on', N.THEME_KEYS[i] === S.theme);
    });
  }
  N.THEME_KEYS.forEach(function (k) {
    var b = d.createElement('button');
    b.type = 'button';
    b.className = 'swatch' + (k === S.theme ? ' is-on' : '');
    b.style.setProperty('--c1', N.THEMES[k].sw[0]);
    b.style.setProperty('--c2', N.THEMES[k].sw[1]);
    b.title = N.THEMES[k].name;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', N.THEMES[k].name);
    b.addEventListener('click', function () {
      if (!N.setTheme(k)) return;
      syncSwatches();
    });
    el.themes.appendChild(b);
  });

  /* ---------- snow ---------- */
  var SNOW = [0.55, 1, 0], snowIdx = 0;
  function syncSnow() {
    S.snowLevel = SNOW[snowIdx];
    el.snowLabel.textContent = T.snow[snowIdx];
    el.btnSnow.setAttribute('aria-pressed', snowIdx === 2 ? 'false' : 'true');
  }
  syncSnow();
  el.btnSnow.addEventListener('click', function () {
    snowIdx = (snowIdx + 1) % SNOW.length;
    syncSnow();
  });

  /* ---------- buttons ---------- */
  el.btnReplay.addEventListener('click', replay);
  el.btnSkip.addEventListener('click', function () { seek(TL.ign - 0.3); });
  el.btnWish.addEventListener('click', function () { N.wish(); });
  el.steps.forEach(function (b, k) {
    b.addEventListener('click', function () { seek(STAGES[k].t0 + (k ? 0.02 : 0)); });
  });
  var setPhoto = function (on) { d.body.classList.toggle('photo', on); };
  el.btnPhoto.addEventListener('click', function () { setPhoto(!d.body.classList.contains('photo')); });
  el.btnRestore.addEventListener('click', function () { setPhoto(false); });

  /* ---------- music：Last Christmas ----------
     曲子已压到 98 kbps（3.3 MB，原 325 kbps / 10.8 MB），播起来只占 12 KB/s。
     页面一出来就把 audio 的 preload 打开，让浏览器自己边下边缓冲；点「开始演示」
     那一刻通常已经缓冲好几秒，play() 立刻就响。
     不再「整首取成 Blob 再播」：那套在 40 KB/s 的链路上要等 4 分钟才下完，
     按钮就一直停在「载入中」。选「静音开始」则把 src 摘掉，不白下 3.3 MB。 */
  var audio = new Audio();
  audio.loop = true;
  audio.volume = 0.5;
  audio.preload = 'auto';
  var armed = false, musicState = 0, musicBusy = false, decided = false;

  function armMusic() {
    if (armed) return;
    armed = true;
    audio.src = MUSIC_SRC;
    audio.load();
  }
  function disarmMusic() {
    if (!armed || musicState === 1) return;
    armed = false;
    try { audio.removeAttribute('src'); audio.load(); } catch (e) {}
  }

  function setMusic(state) {
    musicState = state;
    el.btnSound.classList.toggle('is-on', state === 1);
    el.btnSound.classList.toggle('is-loading', state === 2);
    el.btnSound.setAttribute('aria-pressed', state === 1 ? 'true' : 'false');
    el.soundLabel.textContent = T.music[state];
  }

  function toggleMusic() {
    if (musicBusy) return;
    if (musicState === 1) {
      audio.pause();
      setMusic(0);
      return;
    }
    musicBusy = true;
    /* 250 毫秒内就响的话不闪「载入中」，免得按钮抖一下 */
    var shown = setTimeout(function () { setMusic(2); }, 250);
    /* 兜底：play() 的 Promise 偶尔会一直挂着（比如解码器卡住）。
       超过 25 秒没结果就放开，否则按钮会永久停在「载入中」。 */
    var guard = setTimeout(function () { finish(false); }, 25000);

    function finish(ok) {
      if (!musicBusy) return;
      musicBusy = false;
      clearTimeout(shown);
      clearTimeout(guard);
      if (!ok) {
        /* 出错的 media 元素要整个丢掉：同一个元素带着坏 src 再点，也可能继续失败 */
        try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
        armed = false;
      }
      setMusic(ok ? 1 : 0);
    }

    armMusic();
    var p;
    try { p = audio.play(); } catch (e) { p = null; }
    /* 老浏览器：play() 不返回 Promise，按同步成功处理 */
    if (!p || typeof p.then !== 'function') { finish(true); return; }
    p.then(function () { finish(true); }, function () { finish(false); });
  }
  el.btnSound.addEventListener('click', toggleMusic);
  d.addEventListener('visibilitychange', function () {
    if (musicState !== 1) return;
    if (d.hidden) audio.pause();
    else audio.play().catch(function () {});
  });
  /* 音乐不等 load：门是「点一下再开始」，先把 src 挂上让浏览器后台缓冲。
     300 毫秒内就点了「静音开始」的话，decided 已经置位，别再白下 3.3 MB。 */
  if (!STATIC) setTimeout(function () { if (!decided) armMusic(); }, 300);

  /* ---------- pointer ---------- */
  var drag = null;
  el.cv.addEventListener('pointerdown', function (e) {
    el.cv.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    S.yawVel = 0;
    S.dragging = true;
    el.cv.classList.add('is-drag');
  });
  el.cv.addEventListener('pointermove', function (e) {
    var sz = N.size();
    S.mx = (e.clientX / sz.w) * 2 - 1; S.my = (e.clientY / sz.h) * 2 - 1;
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    drag.moved = true;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    S.userYaw += dx * 0.0085;
    S.yawVel = lerp(S.yawVel, dx * 0.0085 * 60, 0.5);
    S.pitchT = clamp(S.pitchT + dy * 0.0012, 0.02, 0.42);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  var endDrag = function (e) {
    if (!drag) return;
    var moved = drag.moved;
    drag = null;
    S.dragging = false;
    el.cv.classList.remove('is-drag');
    if (!moved && e.type === 'pointerup') N.tap(e.clientX, e.clientY);
  };
  el.cv.addEventListener('pointerup', endDrag);
  el.cv.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'escape') setPhoto(false);
    else if (k === 'h') setPhoto(!d.body.classList.contains('photo'));
    else if (k === 'm') toggleMusic();
  });

  /* ---------- gate：点一下再开始，音乐和动画同时起 ---------- */
  var gated = false;
  function openGate() {
    gated = true;
    S.paused = true;
    d.body.classList.add('is-gated');
  }
  function start(withMusic) {
    if (!gated) return;
    gated = false;
    decided = true;
    d.body.classList.remove('is-gated');
    S.t = 0;
    N.sparks.length = 0;
    N.shape.parts.length = 0;
    N.resetBursts();
    S.paused = false;
    if (withMusic) {
      if (musicState !== 1) toggleMusic();
    } else {
      /* 选了静音就别白下 3.3 MB；之后点音乐开关会重新挂上 src。
         门开着时先点过右上角音乐的话，这里把正在放的也停掉 */
      if (musicState === 1) toggleMusic();
      disarmMusic();
    }
    setTimeout(function () { try { el.btnStart.blur(); } catch (e) {} }, 0);
  }
  el.btnStart.addEventListener('click', function () { start(true); });
  el.btnStartMute.addEventListener('click', function () { start(false); });

  /* ---------- boot ---------- */
  N.mount({ stage: el.cv, bg: $('bg') });
  window.addEventListener('resize', N.layout);

  if (STATIC) {
    S.t = TL.end; S.paused = true;
  } else {
    if (params.has('t')) S.t = clamp(parseFloat(params.get('t')) || 0, 0, TL.end);
    if (params.has('freeze')) S.paused = true;
    if (params.get('theme') && N.THEMES[params.get('theme')]) { N.setTheme(params.get('theme')); syncSwatches(); }
    /* 带 ?t= 的深链（实验室按钮）直接放行，不挡门；否则等一次点击 */
    if (!params.has('t') && !params.has('freeze')) openGate();
  }
  applyStage(stageAt(S.t), true);
  setDock(S.t >= TL.dock);
  if (S.t >= TL.finale) setView('finale');
  applyLang(lang);

  var last = performance.now();
  function frame(now) {
    var raw = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, raw), step = Math.min(0.25, raw);
    last = now;
    N.tick(dt, step);

    setView(S.t >= TL.finale ? 'finale' : 'stage');
    if (view === 'stage') applyStage(stageAt(S.t), false);
    setDock(S.t >= TL.dock);
    for (var i = 0; i < STAGES.length; i++) {
      var p = Math.round(clamp((S.t - STAGES[i].t0) / (STAGES[i].t1 - STAGES[i].t0)) * 200) / 200;
      if (p !== lastP[i]) { lastP[i] = p; el.steps[i].style.setProperty('--p', p); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
