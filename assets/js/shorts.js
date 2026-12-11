/* ============================================================
   shorts.js — 视频放映：悬停预热 → 点击弹层播放

   每支片子三档：
   - data-src      原画质（H.264，2.5~4.9 MB）
   - data-src-av1  AV1 低码率档（160 kbps，原分辨率或 720p，约 0.6 MB）
   - data-src-lite H.264 低码率档（170~190 kbps，540~640 宽）—— 只给解不了 AV1 的浏览器兜底

   校园网这条链路实测是 200 kbps 硬限速（25 KB/s，不带突发），所以「原画质」在这条链路上
   根本播不动 —— 1351 kbps 的 tunnel-29 要 169 KB/s。硬加码率只会更卡，所以做法是
   在同样的码率预算里换编码器：同样 160 kbps，AV1 720p 比 H.264 360p 清楚一大截。

   - 链路慢（省流量 / 2G / 3G / downlink 低于 2 Mbps）直接用低码率档，否则用原画质档；
     播放中途链路掉下来，connection 的 change 事件会重新判一次。
   - 播放中连续 2 秒进度没往前走，或者 1.5 秒里播不到真实时间的一半，就当场切到
     低码率档、从同一时间点接着播。链路更差的机器靠这一手兜住。
   - 标题右边有画质开关：自动 / 高清 / 流畅。手动选了就不再自动降档。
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
  var qBox = d.getElementById('vmQ');
  if (!modal || !video) return;

  var DWELL = 320;      // 停在卡片上多久才开下
  var STUCK = 7;        // 连续多少次（每次 300ms）进度没动就降档
  var SLOW_WIN = 1.5;   // 判定「播不动」的观察窗口（秒）
  var SLOW_RATIO = 0.5; // 窗口内播不到真实时间的一半，同样算跟不上
  var PLAY_GUARD = 20000; // play() 一直不 settle 的话，转圈最多转这么久

  var trigger = null;
  var current = null;
  var loaded = null;    // video 上现在挂着的 src
  var downgraded = false;
  var watchTimer = 0;
  var playGuard = 0;
  var mode = 'auto';    // auto | hd | smooth

  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  /* 原画质档最重的 tunnel-29 要 1346 kbps，1.5 倍余量就是 2 Mbps。
     实测这台机器访问 github.io 时 downlink 报 1.25、effectiveType 报 3g，
     两边都刚好卡在边界上，所以阈值定在 2，别让判定在临界点上来回跳。 */
  function isSlow() {
    return !!conn && (
      conn.saveData ||
      /^(slow-2g|2g|3g)$/.test(conn.effectiveType || '') ||
      (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 2)
    );
  }
  var slow = isSlow();
  /* 页面开着的时候链路掉下来，connection 会发 change —— 重新判一次 */
  if (conn && conn.addEventListener) conn.addEventListener('change', function () { slow = isSlow(); });

  /* 解不了 AV1 的浏览器（老 Safari、部分安卓 WebView）退回 H.264 低码率档。
     档位是 libsvtav1 编的 av01 High / level 3.1 / 8bit，探测串要跟着写。 */
  var av1 = !!(video.canPlayType && video.canPlayType('video/mp4; codecs="av01.1.05M.08, mp4a.40.2"'));

  function lite(card) {
    return (av1 && card.getAttribute('data-src-av1')) || card.getAttribute('data-src-lite');
  }

  function pick(card) {
    if (mode === 'hd') return card.getAttribute('data-src');
    if (mode === 'smooth') return lite(card);
    return slow ? lite(card) : card.getAttribute('data-src');
  }

  function setLoading(on) {
    if (frame) frame.classList.toggle('is-loading', on);
  }

  /* 三档都播不了：转圈撤掉，换一句说明，别让人对着一个黑框猜发生了什么 */
  function setFailed() {
    if (frame) frame.classList.add('is-error');
  }

  /* 把 src 挂到弹层的 video 上让它先缓冲。挂的是同一个 src 就不重设 ——
     重设会把进度打回 0，正在播的片子也会被掐掉。
     封面必须在 load() 之前挂上：Chrome 只在选完资源、还没有任何画面数据时画 poster，
     等 video 已经在下载了再补 poster 是不会显示的。 */
  function warm(card) {
    var src = pick(card);
    if (!src || loaded === src) return;
    var img = card.querySelector('img');
    if (img) video.poster = img.currentSrc || img.getAttribute('src') || '';
    loaded = src;
    video.preload = 'auto';
    video.src = src;
    video.load();
  }

  /* 换到另一个 src，从同一时间点接着播。resume 为 false 时换完不自动接着放 ——
     暂停着切画质不该把片子叫醒。
     监听器记在 swapOnce 上：上一次换档的 loadedmetadata 如果一直没来（那个文件 404、
     或者弹层已经关了），它会一直挂着，等下一次换档的 metadata 到了才触发，
     把进度改成旧时间点，顺手把已经关掉的弹层叫醒播放。所以每次注册前先摘掉上一次的，
     回调里再确认弹层还开着。 */
  var swapOnce = null;
  function swap(src, at, resume) {
    loaded = src;
    video.src = src;
    video.load();
    if (swapOnce) { video.removeEventListener('loadedmetadata', swapOnce); swapOnce = null; }
    var fn = function () {
      video.removeEventListener('loadedmetadata', fn);
      if (swapOnce === fn) swapOnce = null;
      if (!current) return;
      try { video.currentTime = at; } catch (e) {}
      if (resume === false) return;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    };
    swapOnce = fn;
    video.addEventListener('loadedmetadata', fn);
  }

  /* 播不动就换低码率档，从同一时间点接着播。
     手动选了档位就不自动降档 —— 用户要的就是那一档。 */
  function downgrade() {
    if (!current || downgraded || mode !== 'auto') return;
    clearInterval(watchTimer);
    var low = lite(current);
    if (!low || loaded === low) return;
    downgraded = true;
    swap(low, video.currentTime);
  }

  /* 两条判据：进度完全不动连续 2 秒，或者 1.5 秒里播不到真实时间的一半。
     后者才是慢链路上的常态 —— 高码率档不会卡死，只会一顿一顿地往前爬，
     currentTime 每次都在变，只看「有没有动」是发现不了的。 */
  function watch() {
    clearInterval(watchTimer);
    /* 手动选了档位就没有可降的余地了，看门狗跑着也只是白查 */
    if (mode !== 'auto') return;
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

  /* ---------- 画质开关 ---------- */
  function syncQ() {
    if (!qBox) return;
    qBox.querySelectorAll('[data-q]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-q') === mode ? 'true' : 'false');
    });
    qBox.setAttribute('aria-label', d.documentElement.dataset.lang === 'en' ? 'Quality' : '画质');
  }

  function setMode(next) {
    if (mode === next) return;
    mode = next;
    downgraded = false;
    syncQ();
    if (!current) return;
    var want = pick(current);
    if (loaded !== want) swap(want, video.currentTime, !video.paused);
    watch();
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

    /* 缓冲期间先顶上封面 —— 慢链路从点开到出画面要好几秒，别让人对着黑框干等 */
    var want = pick(card);
    if (loaded !== want) warm(card);
    /* currentTime 本来就是 0 时别去设它：赋值会触发一次 seek，把刚缓冲好的数据丢掉重来 */
    else if (video.currentTime > 0.05) { try { video.currentTime = 0; } catch (e) {} }

    setLoading(true);
    if (frame) frame.classList.remove('is-error');
    /* play() 在弱网下可能一直挂着不 settle（Chrome 的已知行为），转圈就永远转下去。
       给它一个上限，到点先把转圈撤掉。 */
    clearTimeout(playGuard);
    playGuard = setTimeout(function () { setLoading(false); }, PLAY_GUARD);
    var pr = video.play();
    if (pr && pr.catch) pr.catch(function () { clearTimeout(playGuard); setLoading(false); });
    watch();
    syncQ();

    var close = modal.querySelector('.vm-close');
    if (close) close.focus();
  }

  function close() {
    if (!modal.classList.contains('open')) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    d.body.classList.remove('vm-open');
    clearInterval(watchTimer);
    clearTimeout(playGuard);
    setLoading(false);
    if (frame) frame.classList.remove('is-error');
    /* 换档的 loadedmetadata 可能还在路上：弹层关了就不该再让它把片子叫醒 */
    if (swapOnce) { video.removeEventListener('loadedmetadata', swapOnce); swapOnce = null; }
    video.pause();
    current = null;
    if (trigger && trigger.focus) trigger.focus();
  }

  /* 片子还在缓冲的时候给个转圈；开始播、暂停都收掉 */
  video.addEventListener('waiting', function () { setLoading(true); });
  video.addEventListener('playing', function () { clearTimeout(playGuard); setLoading(false); });
  video.addEventListener('pause', function () { clearTimeout(playGuard); setLoading(false); });

  /* 这个文件播不了就换一档：AV1 档挂了退到 H.264 低码率档，并记住这台机器解不动 AV1；
     其它档（原画质）挂了退到当前能拿到的最低码率档。 */
  video.addEventListener('error', function () {
    clearTimeout(playGuard);
    setLoading(false);
    if (!current) return;
    var failed = loaded;
    if (failed === current.getAttribute('data-src-av1')) {
      av1 = false;
      var h264 = current.getAttribute('data-src-lite');
      if (h264 && failed !== h264) { swap(h264, 0); return; }
      setFailed();
      return;
    }
    var low = lite(current);
    if (!low || failed === low) { setFailed(); return; }
    /* 原画质档挂了退到低码率档：实际档位已经变了，「高清」按钮还按着就是在骗人 */
    if (mode === 'hd') { mode = 'smooth'; syncQ(); }
    swap(low, 0);
  });

  d.querySelectorAll('.vcard').forEach(function (card) {
    var hit = card.querySelector('.vcard-hit');
    if (!hit) return;
    hit.addEventListener('click', function () { open(card); });

    var timer = 0;
    var arm = function () {
      clearTimeout(timer);
      timer = setTimeout(function () { warm(card); }, DWELL);
    };
    var disarm = function () { clearTimeout(timer); };
    hit.addEventListener('pointerenter', arm);
    hit.addEventListener('pointerleave', disarm);
    /* 触屏没有悬停，按下去那一刻就开下，比等 click 早一个按压时长 */
    hit.addEventListener('pointerdown', function () {
      clearTimeout(timer);
      warm(card);
    });
    hit.addEventListener('focus', arm);
    hit.addEventListener('blur', disarm);
  });

  if (qBox) {
    qBox.querySelectorAll('[data-q]').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-q')); });
    });
  }

  modal.querySelectorAll('[data-close]').forEach(function (el) {
    el.addEventListener('click', close);
  });
  modal.addEventListener('click', function (e) {
    if (e.target === modal) close();
  });
  d.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });

  /* 语言切换时，若弹层开着，同步标题、描述与画质开关的 aria-label */
  window.__onLangChange = function () {
    syncQ();
    if (!current) return;
    var h3 = current.querySelector('.vmeta h3');
    var p = current.querySelector('.vmeta p');
    if (h3) titleEl.textContent = h3.textContent;
    if (p) descEl.textContent = p.textContent;
  };

  syncQ();
})();
