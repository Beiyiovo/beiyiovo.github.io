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
  var MUSIC_SRC = '../assets/media/noel/last-christmas.mp3';
  var MUSIC_ABS = new URL(MUSIC_SRC, document.baseURI).href;
  /* 和 sw.js / bgm.js 同名，SW 更新时不会把这里写的缓存清掉 */
  var CACHE = 'beiyiovo-static-v1';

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
  S.snowLevel = SNOW[0];
  el.btnSnow.addEventListener('click', function () {
    snowIdx = (snowIdx + 1) % SNOW.length;
    el.snowLabel.textContent = T.snow[snowIdx];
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
     整首 10.5 MB 只下一份：页面加载完就以最低优先级取成 Blob（同时写进
     Cache Storage，老访客直接命中、不联网），点「开始」时从内存播 ——
     零缓冲，播到一半不会卡。预热没完成就点：先等这一份下载，绝不同时另开
     一路流式下载（两路并行会把带宽对半分，音频缓冲一断就是卡顿）；等满
     4 秒还没下完，才放弃预热改成边下边播。 */
  var audio = null, musicState = 0, musicBusy = false;
  var blobUrl = null, warmP = null, warmAbort = null;
  var WAIT = 4000;

  function warm() {
    if (warmP) return warmP;
    var store = 'caches' in window;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    warmAbort = ctrl;
    var p = (store ? caches.match(MUSIC_ABS) : Promise.resolve(null))
      .then(function (res) {
        return res || fetch(MUSIC_ABS, ctrl ? { priority: 'low', signal: ctrl.signal } : { priority: 'low' });
      })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('music ' + (res && res.status));
        if (store) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { return c.put(MUSIC_ABS, copy); }).catch(function () {});
        }
        return res.blob();
      })
      .then(function (blob) {
        if (!blob || blob.size < 100000) throw new Error('music short read');
        blobUrl = URL.createObjectURL(blob);
        return blobUrl;
      });
    warmP = p;
    /* 失败后清掉，好让下一次点击重新试；预热失败本身不该报 unhandled rejection */
    p.catch(function () { if (warmP === p) warmP = null; });
    p.catch(function () {});
    return p;
  }

  /* 放弃预热：掐掉那一路下载，好让随后的流式播放独占带宽 */
  function abortWarm() {
    try { if (warmAbort) warmAbort.abort(); } catch (e) {}
    warmAbort = null;
    warmP = null;
  }

  function play(src, done) {
    if (!audio) audio = new Audio();
    /* src 相同就不重设：重设会把进度打回 0 */
    if (audio.src !== src) audio.src = src;
    audio.loop = true;
    audio.volume = 0.5;
    audio.preload = 'auto';

    var settled = false;
    /* 兜底：play() 的 Promise 偶尔会一直挂着。超过 25 秒没结果就放开 busy，
       否则按钮会永久停在「载入中」。 */
    var guard = setTimeout(function () {
      if (settled) return;
      settled = true;
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
      audio = null;
      done(false);
    }, 25000);

    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      done(ok);
    }

    var p;
    try { p = audio.play(); } catch (e) { p = null; }
    /* 老浏览器：play() 不返回 Promise，按同步成功处理 */
    if (!p || typeof p.then !== 'function') { finish(true); return; }
    p.then(function () { finish(true); }, function () { finish(false); });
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
    setMusic(2);

    var settled = false;
    function finish(ok) {
      if (settled) return;
      settled = true;
      musicBusy = false;
      if (!ok) {
        /* 出错的 media 元素要整个丢掉：同一个元素带着坏 src 再点，也可能继续失败 */
        try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
        audio = null;
      }
      setMusic(ok ? 1 : 0);
    }

    /* 整首已经在内存里，或者已经有一个播过的元素：直接播，零网络 */
    if (blobUrl) { play(blobUrl, finish); return; }
    if (audio && audio.src) { play(audio.src, finish); return; }

    /* 预热还在跑：等这一份下载，不另开一路 */
    var decided = false;
    var guard = setTimeout(function () {
      if (decided) return;
      decided = true;
      abortWarm();
      play(MUSIC_ABS, finish);
    }, WAIT);

    warm().then(function (url) {
      if (decided) return;
      decided = true;
      clearTimeout(guard);
      play(url, finish);
    }, function () {
      if (decided) return;
      decided = true;
      clearTimeout(guard);
      /* 下载彻底失败才退回流式播放 */
      play(MUSIC_ABS, finish);
    });
  }
  el.btnSound.addEventListener('click', toggleMusic);
  d.addEventListener('visibilitychange', function () {
    if (!audio || musicState !== 1) return;
    if (d.hidden) audio.pause();
    else audio.play().catch(function () {});
  });
  /* 音乐不等 load：页面一出来就在后台把整首拉进内存（低优先级，不抢首屏）。
     门是「点一下再开始」，等用户点下去那一刻多半已经下完，所以是秒播。 */
  if (!STATIC) setTimeout(warm, 300);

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
    d.body.classList.remove('is-gated');
    S.t = 0;
    N.sparks.length = 0;
    N.shape.parts.length = 0;
    N.resetBursts();
    S.paused = false;
    if (withMusic) {
      if (musicState !== 1) toggleMusic();
    } else if (!blobUrl && musicState !== 1) {
      /* 选了静音就别白下 10.8 MB；之后点音乐开关会重新预热 */
      abortWarm();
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
