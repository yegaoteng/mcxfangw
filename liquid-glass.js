(function () {
  'use strict';

  function smoothStep(a, b, t) {
    t = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  function length(x, y) {
    return Math.sqrt(x * x + y * y);
  }

  function roundedRectSDF(x, y, width, height, radius) {
    const qx = Math.abs(x) - width + radius;
    const qy = Math.abs(y) - height + radius;
    return Math.min(Math.max(qx, qy), 0) + length(Math.max(qx, 0), Math.max(qy, 0)) - radius;
  }

  function texture(x, y) {
    return { x: x, y: y };
  }

  function fragmentFor(strength) {
    return function (uv) {
      const ix = uv.x - 0.5;
      const iy = uv.y - 0.5;
      const distanceToEdge = roundedRectSDF(ix, iy, 0.3, 0.2, 0.6);
      const displacement = smoothStep(0.8, 0, distanceToEdge - 0.15 / strength);
      const scaled = smoothStep(0, 1, displacement);
      return texture(ix * scaled + 0.5, iy * scaled + 0.5);
    };
  }

  function springEase(t) {
    return 1 - Math.exp(-5 * t) * Math.cos(9 * t);
  }

  const NS = 'http://www.w3.org/2000/svg';
  const XLINK = 'http://www.w3.org/1999/xlink';
  const TEX_MAX_W = 224;
  const TEX_MAX_H = 140;
  const QUANT = 2;
  const FILTER_SUFFIX = ' blur(0.25px) contrast(1.2) brightness(1.05) saturate(1.1)';

  function detect() {
    try {
      const ua = navigator.userAgent || '';
      if (/Firefox/i.test(ua)) return false;
      if (/Chrome|Chromium|Edg|Android|OPR|CriOS/i.test(ua)) return true;
      if (!window.CSS || !CSS.supports || !window.ImageData) return false;
      return CSS.supports('backdrop-filter', 'url(#lg-probe)') ||
        CSS.supports('-webkit-backdrop-filter', 'url(#lg-probe)');
    } catch (e) {
      return false;
    }
  }

  const IS_SUPPORTED = detect();
  const REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const SELECTOR = [
    '.liquid-glass', '[data-liquid]',
    '.nav-tab', '.theme-switch', '.addr-tag', '.time-tab', '.mode-opt',
    '.xbtn', '.xmtab', '.find-opt',
    '.link-item', '.theme-item', '.color-item', '.faq-item',
    '.stat-item', '.xmodal-box', '.api-status', '.scroll-ring',
    '.lock-tip', '.fb-card', '.survey-banner',
    '.theme-banner', '.me-block', '.motd', '.players-list', '.eclock',
    '.card', '.btn', '.hintbox', '.res', '.lock'
  ].join(',');

  const STATIC_SEL = '.xmodal-box,.lock-tip,.api-status,.survey-banner,.theme-banner';
  const BUTTON_SEL = 'button,.xbtn,.nav-tab,.time-tab,.mode-opt,.xmtab,.addr-tag,.theme-switch,.find-opt,.link-item,.theme-item,.color-item,.faq-item,.scroll-ring';
  const SKIP_SEL = 'input,textarea,select,option,.xinput,.marquee,.flip-cell,.lg-lit,.lg-vl,#topBlur,#bg-loader,#decoBlur,.xmodal,.img-preview,.xtoast';

  let defs = null;
  let vl = null;
  let seq = 0;
  let activeEl = null;
  let queue = [];
  let draining = false;
  let scanTimer = null;
  let resizeTimer = null;
  let ro = null;
  let io = null;
  const glassList = [];
  const filterCache = new Map();

  function ensureDefs() {
    if (defs) return defs;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('xmlns', NS);
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;pointer-events:none;z-index:9997;';
    defs = document.createElementNS(NS, 'defs');
    svg.appendChild(defs);
    document.body.appendChild(svg);
    return defs;
  }

  class DisplacementMap {
    constructor(w, h, strength) {
      this.w = w;
      this.h = h;
      this.strength = strength;
      this.k = Math.min(1, TEX_MAX_W / Math.max(1, w), TEX_MAX_H / Math.max(1, h));
      this.cw = Math.max(2, Math.round(w * this.k));
      this.ch = Math.max(2, Math.round(h * this.k));
      this.id = 'lg-filter-' + (++seq);
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.cw;
      this.canvas.height = this.ch;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      const filter = document.createElementNS(NS, 'filter');
      filter.setAttribute('id', this.id);
      filter.setAttribute('filterUnits', 'userSpaceOnUse');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      filter.setAttribute('colorInterpolationFilters', 'sRGB');
      filter.setAttribute('x', '0');
      filter.setAttribute('y', '0');
      filter.setAttribute('width', String(w));
      filter.setAttribute('height', String(h));
      const feImage = document.createElementNS(NS, 'feImage');
      feImage.setAttribute('id', this.id + '_map');
      feImage.setAttribute('result', this.id + '_map');
      feImage.setAttribute('width', String(w));
      feImage.setAttribute('height', String(h));
      feImage.setAttribute('preserveAspectRatio', 'none');
      const feDisp = document.createElementNS(NS, 'feDisplacementMap');
      feDisp.setAttribute('in', 'SourceGraphic');
      feDisp.setAttribute('in2', this.id + '_map');
      feDisp.setAttribute('xChannelSelector', 'R');
      feDisp.setAttribute('yChannelSelector', 'G');
      feDisp.setAttribute('scale', '0');
      filter.appendChild(feImage);
      filter.appendChild(feDisp);
      ensureDefs().appendChild(filter);
      this.feImage = feImage;
      this.feDisp = feDisp;
      this.maxScale = 0;
      this.render();
    }

    render() {
      const fragment = fragmentFor(this.strength);
      const w = this.cw;
      const h = this.ch;
      const data = new Uint8ClampedArray(w * h * 4);
      const raw = new Float32Array(w * h * 2);
      let maxScale = 0;
      let p = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const pos = fragment({ x: x / w, y: y / h });
          const dx = pos.x * w - x;
          const dy = pos.y * h - y;
          if (Math.abs(dx) > maxScale) maxScale = Math.abs(dx);
          if (Math.abs(dy) > maxScale) maxScale = Math.abs(dy);
          raw[p++] = dx;
          raw[p++] = dy;
        }
      }
      maxScale *= 0.5;
      if (!(maxScale > 0)) maxScale = 1e-6;
      this.maxScale = maxScale;
      p = 0;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = (raw[p++] / maxScale + 0.5) * 255;
        data[i + 1] = (raw[p++] / maxScale + 0.5) * 255;
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
      this.ctx.putImageData(new ImageData(data, w, h), 0, 0);
      const url = this.canvas.toDataURL();
      this.feImage.setAttributeNS(XLINK, 'href', url);
      this.feImage.setAttribute('href', url);
      this.feDisp.setAttribute('scale', String(maxScale / this.k));
    }
  }

  function getFilter(w, h, strength) {
    const qw = Math.max(8, Math.round(w / QUANT) * QUANT);
    const qh = Math.max(8, Math.round(h / QUANT) * QUANT);
    const key = qw + 'x' + qh + '@' + strength;
    if (!filterCache.has(key)) filterCache.set(key, new DisplacementMap(qw, qh, strength));
    return filterCache.get(key);
  }

  function applyFilter(el, strength) {
    if (!IS_SUPPORTED || !el.isConnected) return;
    const r = el.getBoundingClientRect();
    const w = r.width;
    const h = r.height;
    if (w < 8 || h < 8) { el.__lgFilter = ''; return; }
    const f = getFilter(w, h, strength || 1);
    const chain = 'url(#' + f.id + ')' + FILTER_SUFFIX;
    el.style.setProperty('backdrop-filter', chain, 'important');
    el.style.setProperty('-webkit-backdrop-filter', chain, 'important');
    el.__lgFilter = f.id;
  }

  function ensureVolumetric() {
    if (vl) return vl;
    vl = document.createElement('div');
    vl.id = 'lgVolumetric';
    vl.className = 'lg-vl';
    vl.setAttribute('aria-hidden', 'true');
    const core = document.createElement('div');
    core.className = 'lg-vl-core';
    const rays = document.createElement('div');
    rays.className = 'lg-vl-rays';
    const inner = document.createElement('div');
    inner.className = 'lg-vl-rays-inner';
    rays.appendChild(inner);
    vl.appendChild(core);
    vl.appendChild(rays);
    document.body.appendChild(vl);
    return vl;
  }

  function emitVolumetricLight(btn) {
    if (REDUCE || !vl) return;
    const r = btn.getBoundingClientRect();
    vl.style.left = (r.left + r.width / 2) + 'px';
    vl.style.top = (r.top + r.height / 2) + 'px';
    vl.style.transform = 'scale(' + (r.width * 2.6 / 900).toFixed(4) + ',' + (r.height * 2.6 / 900).toFixed(4) + ')';
    vl.classList.remove('play');
    void vl.offsetWidth;
    vl.classList.add('play');
  }

  function illuminate(src, cx, cy, radius, base) {
    if (REDUCE) return;
    glassList.forEach(function (g) {
      if (g === src || !g.isConnected || !g.__lgLit) return;
      const r = g.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
      const v = base * Math.max(0, 1 - d / radius);
      const lit = g.__lgLit;
      lit.style.setProperty('--lx', (((cx - r.left) / r.width) * 100).toFixed(1) + '%');
      lit.style.setProperty('--ly', (((cy - r.top) / r.height) * 100).toFixed(1) + '%');
      lit.style.opacity = v > 0.002 ? v.toFixed(3) : '0';
    });
  }

  function clearLit() {
    glassList.forEach(function (g) {
      if (g.__lgLit) g.__lgLit.style.opacity = '0';
    });
  }

  function setShadow(el, mode, sp) {
    if (mode === 'deep') {
      el.style.setProperty('box-shadow', '0 2px 4px rgba(0,0,0,0.3), inset 0 8px 18px rgba(0,0,0,0.22)', 'important');
    } else if (mode === 'glow' && sp > 0.5) {
      const glow = Math.min(0.85, sp / 26);
      el.style.setProperty('box-shadow', '0 0 ' + (18 + sp * 2.2).toFixed(1) + 'px rgba(255,255,255,' + (0.12 + glow * 0.5).toFixed(3) + ')', 'important');
    } else {
      el.style.removeProperty('box-shadow');
    }
  }

  function jellyBack(el, from, dur, ux, uy) {
    const t0 = performance.now();
    const deg = Math.atan2(uy, ux) * 180 / Math.PI;
    function frame(now) {
      const t = (now - t0) / dur;
      if (t >= 1) {
        el.classList.remove('lg-press');
        el.style.transform = '';
        el.style.transformOrigin = '';
        return;
      }
      const e = springEase(t);
      const amp = from * (1 - e);
      el.style.transform = 'rotate(' + deg.toFixed(2) + 'deg) scale(' +
        (1 + amp).toFixed(4) + ',' + (1 - amp * 0.45).toFixed(4) +
        ') rotate(' + (-deg).toFixed(2) + 'deg)';
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function onGlobalMove(e) {
    const el = activeEl;
    if (!el || !el.__lgState) return;
    const st = el.__lgState;
    const now = performance.now();
    const dt = Math.max(8, now - st.lastT);
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    st.vx = st.vx * 0.7 + (dx / dt) * 16 * 0.3;
    st.vy = st.vy * 0.7 + (dy / dt) * 16 * 0.3;
    st.speed = Math.hypot(st.vx, st.vy);
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastT = now;
    const tx = e.clientX - st.startX;
    const ty = e.clientY - st.startY;
    st.dist = Math.hypot(tx, ty);
    st.ux = st.dist ? tx / st.dist : 0;
    st.uy = st.dist ? ty / st.dist : 0;
    const k = Math.min(0.14, st.dist / 900);
    el.style.transformOrigin = (50 - st.ux * 30) + '% ' + (50 - st.uy * 30) + '%';
    el.style.transform = 'translate(' + (st.ux * k * 26).toFixed(2) + 'px,' + (st.uy * k * 26).toFixed(2) +
      'px) scale(' + (1.05 * (1 + k)).toFixed(4) + ',' + (0.93 * (1 + k * 0.75)).toFixed(4) + ')';
    setShadow(el, 'glow', st.speed);
    illuminate(el, e.clientX, e.clientY, st.isBtn ? 820 : 460,
      st.isBtn ? 0.95 : Math.min(0.85, 0.25 + st.speed / 26));
  }

  function onGlobalUp() {
    const el = activeEl;
    if (!el || !el.__lgState) return;
    const st = el.__lgState;
    activeEl = null;
    st.down = false;
    applyFilter(el, 1);
    setShadow(el, 'none', 0);
    const k = Math.min(0.14, st.dist / 900);
    jellyBack(el, k * 1.2, 500, st.ux, st.uy);
    setTimeout(clearLit, 260);
  }

  function bind(el) {
    el.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest(SKIP_SEL)) return;
      if (REDUCE) return;
      activeEl = el;
      el.__lgState = {
        down: true, startX: e.clientX, startY: e.clientY,
        lastX: e.clientX, lastY: e.clientY, lastT: performance.now(),
        vx: 0, vy: 0, speed: 0, ux: 0, uy: 0, dist: 0,
        isBtn: el.matches(BUTTON_SEL)
      };
      el.classList.add('lg-press');
      el.style.transformOrigin = '50% 50%';
      el.style.transform = 'scale(1.05, 0.93)';
      setShadow(el, 'deep', 0);
      applyFilter(el, 1.3);
      if (el.__lgState.isBtn) emitVolumetricLight(el);
      illuminate(el, e.clientX, e.clientY, el.__lgState.isBtn ? 850 : 700,
        el.__lgState.isBtn ? 0.95 : 0.9);
    });
  }

  function shouldMount(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest('.sidebar')) return false;
    if (el.dataset && el.dataset.lg === 'off') return false;
    if (el.classList && (el.classList.contains('lg-no') || el.classList.contains('lg-lit') || el.classList.contains('lg-vl'))) return false;
    if (el.id === 'lgVolumetric') return false;
    const tag = el.tagName.toLowerCase();
    return ['input', 'textarea', 'select', 'option', 'img', 'canvas', 'svg', 'video', 'iframe'].indexOf(tag) < 0;
  }

  function mount(el) {
    if (el.__lgReady) return;
    el.__lgReady = true;
    if (!IS_SUPPORTED) {
      el.classList.add('lg-fallback');
      return;
    }
    el.classList.add('lg-glass');
    const cs = getComputedStyle(el);
    if (cs.position === 'static') el.style.position = 'relative';
    const br = String(cs.borderRadius || cs.getPropertyValue('border-radius') || '').trim();
    if (br === '' || br === '0px' || br === '0%') el.style.borderRadius = '18px';
    const lit = document.createElement('span');
    lit.className = 'lg-lit';
    lit.setAttribute('aria-hidden', 'true');
    const rim = document.createElement('span');
    rim.className = 'lg-rim';
    rim.setAttribute('aria-hidden', 'true');
    el.insertBefore(rim, el.firstChild);
    el.insertBefore(lit, rim);
    el.__lgLit = lit;
    el.__lgRim = rim;
    glassList.push(el);
    if (!el.matches(STATIC_SEL)) bind(el);
    applyFilter(el, 1);
    if (ro) ro.observe(el);
    if (io) io.observe(el);
  }

  function scheduleDrain() {
    if (draining) return;
    draining = true;
    requestAnimationFrame(function drain() {
      const t0 = performance.now();
      while (queue.length && performance.now() - t0 < 9) {
        const el = queue.shift();
        if (el.isConnected && !el.__lgReady) mount(el);
      }
      if (queue.length) requestAnimationFrame(drain);
      else draining = false;
    });
  }

  function scan(root) {
    const nodes = (root || document.body).querySelectorAll(SELECTOR);
    Array.prototype.forEach.call(nodes, function (el) {
      if (!shouldMount(el)) return;
      if (!el.__lgReady) queue.push(el);
      else if (!el.__lgFilter && el.isConnected) applyFilter(el, 1);
    });
    scheduleDrain();
  }

  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      glassList.forEach(function (el) {
        if (el.isConnected) applyFilter(el, activeEl === el ? 1.3 : 1);
      });
    }, 100);
  }

  function fixMissing(only) {
    (only ? [only] : glassList).forEach(function (el) {
      if (!el.isConnected || el.__lgFilter) return;
      const r = el.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8) applyFilter(el, 1);
    });
  }

  function boot() {
    ensureDefs();
    ensureVolumetric();
    if (window.ResizeObserver) ro = new ResizeObserver(onResize);
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) fixMissing(en.target); });
      }, { rootMargin: '60px' });
    }
    document.addEventListener('pointermove', onGlobalMove, { passive: true });
    document.addEventListener('pointerup', onGlobalUp, { passive: true });
    document.addEventListener('pointercancel', onGlobalUp, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    const mo = new MutationObserver(function (muts) {
      let need = false;
      for (let i = 0; i < muts.length; i++) {
        const mu = muts[i];
        if (mu.type === 'attributes') {
          if (mu.target && mu.target.classList && mu.target.classList.contains('page')) need = true;
          continue;
        }
        const ns = mu.addedNodes;
        for (let j = 0; j < ns.length; j++) {
          const n = ns[j];
          if (n.nodeType !== 1) continue;
          if (n.id === 'lgVolumetric') continue;
          if (n.classList && (n.classList.contains('lg-lit') || n.classList.contains('lg-vl'))) continue;
          if (n.tagName && n.tagName.toLowerCase() === 'svg') continue;
          need = true;
        }
      }
      if (need) {
        clearTimeout(scanTimer);
        scanTimer = setTimeout(function () { scan(document.body); }, 60);
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    document.addEventListener('click', function () { setTimeout(fixMissing, 80); }, true);
    window.addEventListener('pageshow', function () { setTimeout(fixMissing, 60); });
    scan(document.body);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.XfanLiquidGlass = {
    supported: IS_SUPPORTED,
    reduceMotion: REDUCE,
    count: function () { return glassList.length; },
    filters: filterCache,
    algo: { smoothStep: smoothStep, length: length, roundedRectSDF: roundedRectSDF, fragmentFor: fragmentFor, springEase: springEase },
    refresh: function () { scan(document.body); },
    rebuild: function () {
      filterCache.forEach(function (f) { f.render(); });
      glassList.forEach(function (el) { applyFilter(el, activeEl === el ? 1.3 : 1); });
    },
    off: function (el) {
      el.dataset.lg = 'off';
      el.style.removeProperty('backdrop-filter');
      el.style.removeProperty('-webkit-backdrop-filter');
    }
  };
})();
