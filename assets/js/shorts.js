/* ============================================================
   shorts.js — 视频放映：悬停预热 → 点击弹层播放

   每支片子两个档：原画质的 data-src，和压到 170~190 kbps 的 data-src-lite。
   - 链路慢（省流量 / 2G / 3G / downlink 低于 1.2 Mbps）直接用低码率档，否则用原画质档；
     播放中途链路掉下来，connection 的 change 事件会重新判一次。
   - 播放中连续 2 秒进度没往前走，或者 1.5 秒里播不到真实时间的一半，就当场切到
     低码率档、从同一时间点接着播 —— 校园网那种「先突发后限速」的链路靠这一手兜住。
   - 悬停预热只是把 src 挂到弹层里的 video 上让浏览器先缓冲，不是另开一路下载，
     所以不会翻倍占带宽；点开时直接播。同一时刻只有一个 video 在下，不会几支片子抢带宽。
   ============================================================ */
(function () {
  'use strict';
  var d = document;
  var modal = d.getElementById('vmodal');
  var video = d.getElementById('vmVideo');
  var frame = video && video.closest ? video.closest('.vm-frame') : null;
  var titleEl = d.getElementById('vmTitle');
  var descEl = d.getElementById('vmDesc');
  if (!modal || !video) return;

  var DWELL = 320;      // 停在卡片上多久才开下
  var STUCK = 7;        // 连续多少次（每次 300ms）进度没动就降档
  var SLOW_WIN = 1.5;   // 判定「播不动」的观察窗口（秒）
  var SLOW_RATIO = 0.5; // 窗口内播不到真实时间的一半，同样算跟不上

  var trigger = null;
  var current = null;
  var loaded = null;    // video 上现在挂着的 src
  var downgraded = false;
  var watchTimer = 0;

  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  function isSlow() {
    return !!conn && (
      conn.saveData ||
      /^(slow-2g|2g|3g)$/.test(conn.effectiveType || '') ||
      (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.2)
    );
  }
  var slow = isSlow();
  /* 页面开着的时候链路掉下来，connection 会发 change —— 重新判一次 */
  if (conn && conn.addEventListener) conn.addEventListener('change', function () { slow = isSlow(); });

  function pick(card) {
    var lite = card.getAttribute('data-src-lite');
    return (slow && lite) ? lite : card.getAttribute('data-src');
  }

  function setLoading(on) {
    if (frame) frame.classList.toggle('is-loading', on);
  }

  /* 把 src 挂到弹层的 video 上让它先缓冲。挂的是同一个 src 就不重设 ——
     重设会把进度打回 0，正在播的片子也会被掐掉。 */
  function warm(src) {
    if (!src || loaded === src) return;
    loaded = src;
    video.preload = 'auto';
    video.src = src;
    video.load();
  }

  /* 播不动就换低码率档，从同一时间点接着播 */
  function downgrade() {
    clearInterval(watchTimer);
    if (!current || downgraded) return;
    var lite = current.getAttribute('data-src-lite');
    if (!lite || loaded === lite) return;
    downgraded = true;
    var at = video.currentTime;
    loaded = lite;
    video.src = lite;
    video.load();
    video.addEventListener('loadedmetadata', function once() {
      video.removeEventListener('loadedmetadata', once);
      try { video.currentTime = at; } catch (e) {}
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    });
  }

  /* 两条判据：进度完全不动连续 2 秒，或者 1.5 秒里播不到真实时间的一半。
     后者才是慢链路上的常态 —— 高码率档不会卡死，只会一顿一顿地往前爬，
     currentTime 每次都在变，只看「有没有动」是发现不了的。 */
  function watch() {
    clearInterval(watchTimer);
    var winT = -1, winWall = 0, stuck = 0;
    watchTimer = setInterval(function () {
      if (!current || video.paused) { winT = -1; stuck = 0; return; }
      var t = video.currentTime, now = performance.now();
      if (winT < 0) { winT = t; winWall = now; return; }
      var dT = t - winT, dW = (now - winWall) / 1000;
      if (dT < -0.5) { winT = t; winWall = now; stuck = 0; return; }  // 往回拖了进度条
      if (dT <= 0) { if (++stuck >= STUCK) downgrade(); return; }
      stuck = 0;
      if (dW < SLOW_WIN) return;
      if (dT / dW < SLOW_RATIO) { downgrade(); return; }
      winT = t; winWall = now;
    }, 300);
  }

  /* ---------- 弹层 ---------- */
  function open(card) {
    if (!card.getAttribute('data-src')) return;
    current = card;
    trigger = d.activeElement;
    downgraded = false;

    var h3 = card.querySelector('.vmeta h3');
    var p = card.querySelector('.vmeta p');
    titleEl.textContent = h3 ? h3.textContent : '';
    descEl.textContent = p ? p.textContent : '';

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    d.body.classList.add('vm-open');

    var ratio = card.getAttribute('data-ratio') || '16/9';
    var parts = ratio.split('/');
    var r = (parseFloat(parts[0]) || 16) / (parseFloat(parts[1]) || 9);
    video.style.aspectRatio = ratio;
    video.style.width = 'min(100%, calc(72vh * ' + r.toFixed(4) + '))';
    video.style.height = 'auto';

    var want = pick(card);
    if (loaded !== want) warm(want);
    else { try { video.currentTime = 0; } catch (e) {} }

    setLoading(true);
    var pr = video.play();
    if (pr && pr.catch) pr.catch(function () { setLoading(false); });
    watch();

    var close = modal.querySelector('.vm-close');
    if (close) close.focus();
  }

  function close() {
    if (!modal.classList.contains('open')) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    d.body.classList.remove('vm-open');
    clearInterval(watchTimer);
    setLoading(false);
    video.pause();
    current = null;
    if (trigger && trigger.focus) trigger.focus();
  }

  /* 片子还在缓冲的时候给个转圈；开始播、暂停、出错都收掉 */
  video.addEventListener('waiting', function () { setLoading(true); });
  video.addEventListener('playing', function () { setLoading(false); });
  video.addEventListener('pause', function () { setLoading(false); });
  video.addEventListener('error', function () { setLoading(false); });

  d.querySelectorAll('.vcard').forEach(function (card) {
    var hit = card.querySelector('.vcard-hit');
    if (!hit) return;
    hit.addEventListener('click', function () { open(card); });

    var timer = 0;
    var arm = function () {
      clearTimeout(timer);
      timer = setTimeout(function () { warm(pick(card)); }, DWELL);
    };
    var disarm = function () { clearTimeout(timer); };
    hit.addEventListener('pointerenter', arm);
    hit.addEventListener('pointerleave', disarm);
    hit.addEventListener('focus', arm);
    hit.addEventListener('blur', disarm);
  });

  modal.querySelectorAll('[data-close]').forEach(function (el) {
    el.addEventListener('click', close);
  });
  modal.addEventListener('click', function (e) {
    if (e.target === modal) close();
  });
  d.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });

  /* 语言切换时，若弹层开着，同步标题与描述 */
  window.__onLangChange = function () {
    if (!current) return;
    var h3 = current.querySelector('.vmeta h3');
    var p = current.querySelector('.vmeta p');
    if (h3) titleEl.textContent = h3.textContent;
    if (p) descEl.textContent = p.textContent;
  };
})();
