/* ============================================================
   shorts.js — 视频放映：悬停预热 → 点击弹层播放

   片子不在点击那一刻才开始下载：鼠标或键盘焦点在卡片上停满 320 毫秒，
   就在后台用低优先级把整段拉进内存。点开时直接读内存里的 Blob，
   播放全程零网络 —— 跨境链路抖动不会让画面卡住。
   没来得及下完就退回边下边播，同一时刻只有一路下载，不会翻倍占带宽。
   省流量模式或 2G 下不预热，直接边下边播。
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

  var trigger = null;
  var current = null;

  /* ---------- 内存预热 ---------- */
  var KEEP = 3;      // 最多同时驻留三支
  var DWELL = 320;   // 停在卡片上多久才开下
  var WAIT = 8000;   // 点开时最多等预热多久，超时改边下边播

  var urls = {};     // src → objectURL
  var order = [];    // 越靠后越新
  var jobs = {};     // src → { p, ctrl }
  var timers = {};
  var playing = null;

  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  var canWarm = !conn || (!conn.saveData && !/^(slow-2g|2g)$/.test(conn.effectiveType || ''));

  function drop(src) {
    if (urls[src]) { try { URL.revokeObjectURL(urls[src]); } catch (e) {} }
    delete urls[src];
    order = order.filter(function (s) { return s !== src; });
  }

  function evict() {
    while (order.length > KEEP) {
      var victim = null;
      for (var i = 0; i < order.length; i++) {
        if (order[i] !== playing) { victim = order[i]; break; }
      }
      if (!victim) break;
      drop(victim);
    }
  }

  function warm(src) {
    if (urls[src]) return { p: Promise.resolve(urls[src]), ctrl: null };
    if (jobs[src]) return jobs[src];

    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var p = fetch(src, ctrl ? { signal: ctrl.signal, priority: 'low' } : { priority: 'low' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.blob();
      })
      .then(function (blob) {
        urls[src] = URL.createObjectURL(blob);
        order = order.filter(function (s) { return s !== src; });
        order.push(src);
        if (jobs[src]) delete jobs[src];
        evict();
        return urls[src];
      });

    var job = { p: p, ctrl: ctrl };
    jobs[src] = job;
    p.catch(function () { if (jobs[src] === job) delete jobs[src]; });
    return job;
  }

  function setLoading(on) {
    if (frame) frame.classList.toggle('is-loading', on);
  }

  /* ---------- 弹层 ---------- */
  function open(card) {
    var src = card.getAttribute('data-src');
    if (!src) return;
    current = card;
    trigger = d.activeElement;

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

    var started = false;
    function start(url) {
      if (started || current !== card) return;
      started = true;
      setLoading(false);
      playing = src;
      video.src = url;
      var pr = video.play();
      if (pr && pr.catch) pr.catch(function () { /* 用户可手动点播放 */ });
    }

    if (urls[src]) { start(urls[src]); return; }

    var job = canWarm ? warm(src) : null;
    if (!job) { start(src); return; }

    setLoading(true);
    var decided = false;
    var guard = setTimeout(function () {
      if (decided) return;
      decided = true;
      if (job.ctrl) { try { job.ctrl.abort(); } catch (e) {} }
      start(src);
    }, WAIT);

    job.p.then(function (url) {
      if (decided) return;
      decided = true;
      clearTimeout(guard);
      start(url);
    }, function () {
      if (decided) return;
      decided = true;
      clearTimeout(guard);
      start(src);
    });

    var close = modal.querySelector('.vm-close');
    if (close) close.focus();
  }

  function close() {
    if (!modal.classList.contains('open')) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    d.body.classList.remove('vm-open');
    setLoading(false);
    video.pause();
    video.removeAttribute('src');
    video.load();
    playing = null;
    current = null;
    if (trigger && trigger.focus) trigger.focus();
  }

  d.querySelectorAll('.vcard').forEach(function (card) {
    var hit = card.querySelector('.vcard-hit');
    if (!hit) return;
    hit.addEventListener('click', function () { open(card); });

    var src = card.getAttribute('data-src');
    if (!canWarm || !src) return;

    var arm = function () {
      clearTimeout(timers[src]);
      timers[src] = setTimeout(function () { warm(src); }, DWELL);
    };
    var disarm = function () { clearTimeout(timers[src]); };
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
