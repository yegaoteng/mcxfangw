/* 滚动渐显 */
(function () {
  'use strict';
  var SEL = '.page > header, .page > footer, .page > .card, .page > .sec-title, .page > section > *';
  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var list = [];
  var io = null;
  var started = false;

  function collect() {
    Array.prototype.forEach.call(document.querySelectorAll(SEL), function (el) {
      if (el.dataset.rv === '1') return;
      el.dataset.rv = '1';
      if (REDUCE) return;
      el.classList.add('reveal');
      list.push(el);
    });
  }
  function show(el, delay) {
    if (!el || el.classList.contains('in')) return;
    if (!delay) { el.classList.add('in'); return; }
    setTimeout(function () { el.classList.add('in'); }, delay);
  }
  function order(a, b) {
    var v = a.compareDocumentPosition(b);
    if (v & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (v & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  }
  function start() {
    if (started) return;
    started = true;
    collect();
    if (REDUCE || !('IntersectionObserver' in window)) {
      list.forEach(function (el) { el.classList.remove('reveal'); });
      list = [];
      return;
    }
    io = new IntersectionObserver(function (entries) {
      var hit = [];
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        hit.push(en.target);
        io.unobserve(en.target);
      });
      hit.sort(order);
      hit.forEach(function (el, i) { show(el, Math.min(i, 5) * 70); });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    list.forEach(function (el) { io.observe(el); });
  }
  function checkVisible() {
    var page = document.querySelector('.page.active');
    if (!page) return;
    Array.prototype.forEach.call(page.querySelectorAll('.reveal:not(.in)'), function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92 && r.bottom > 0) show(el, 0);
    });
  }

  collect();
  if (!document.getElementById('bg-loader') || document.documentElement.classList.contains('bg-ready')) start();
  else document.addEventListener('bg:ready', start, { once: true });
  setTimeout(start, 1200);
  setTimeout(checkVisible, 1500);

  var mo = new MutationObserver(function (muts) {
    var changed = false;
    for (var i = 0; i < muts.length; i++) {
      if (muts[i].target && muts[i].target.classList && muts[i].target.classList.contains('page')) { changed = true; break; }
    }
    if (!changed) return;
    collect();
    if (io) list.forEach(function (el) { if (!el.classList.contains('in')) io.observe(el); });
    setTimeout(checkVisible, 30);
  });
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('pageshow', function () { setTimeout(checkVisible, 60); });
})();
