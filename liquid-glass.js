/* 液态玻璃折射 */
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

  let defs = null;
  let seq = 0;
  let sharedMapURL = null;
  let sharedMaxScale = 0;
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
      this.fit = Math.min(1, Math.min(w, h) / Math.min(TEX_MAX_W, TEX_MAX_H));
      this.cw = TEX_MAX_W;
      this.ch = TEX_MAX_H;
      this.id = 'lg-filter-' + (++seq);
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.cw;
      this.canvas.height = this.ch;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      const filter = document.createElementNS(NS, 'filter');
      filter.setAttribute('id', this.id);
      filter.setAttribute('filterUnits', 'objectBoundingBox');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      filter.setAttribute('colorInterpolationFilters', 'sRGB');
      filter.setAttribute('x', '-0.06');
      filter.setAttribute('y', '-0.06');
      filter.setAttribute('width', '1.12');
      filter.setAttribute('height', '1.12');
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
      if (sharedMapURL) {
      this.feImage.setAttributeNS(XLINK, 'href', sharedMapURL);
      this.feImage.setAttribute('href', sharedMapURL);
      this.maxScale = sharedMaxScale;
      this.feDisp.setAttribute('scale', String(sharedMaxScale / this.k * this.fit));
      return;
      }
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
      sharedMaxScale = maxScale;
      p = 0;
      for (let i = 0; i < data.length; i += 4) {
      data[i] = (raw[p++] / maxScale + 0.5) * 255;
      data[i + 1] = (raw[p++] / maxScale + 0.5) * 255;
      data[i + 2] = 0;
      data[i + 3] = 255;
      }
      this.ctx.putImageData(new ImageData(data, w, h), 0, 0);
      const url = this.canvas.toDataURL();
      sharedMapURL = url;
      this.feImage.setAttributeNS(XLINK, 'href', url);
      this.feImage.setAttribute('href', url);
      this.feDisp.setAttribute('scale', String(maxScale / this.k * this.fit));
  }
  }

/* 滤镜生成 */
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

  function shouldMount(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest('.sidebar')) return false;
    if (el.dataset && el.dataset.lg === 'off') return false;
    if (el.classList && (el.classList.contains('lg-no') || el.classList.contains('lg-rim'))) return false;
    if (el.id === 'lgVolumetric') return false;
    const tag = el.tagName.toLowerCase();
    return ['input', 'textarea', 'select', 'option', 'img', 'canvas', 'svg', 'video', 'iframe'].indexOf(tag) < 0;
  }

/* 滤镜挂载 */
  function mount(el) {
    if (el.__lgReady) return;
    el.__lgReady = true;
    if (!IS_SUPPORTED) {
/* 兼容降级 */
      el.classList.add('lg-fallback');
      return;
    }
    el.classList.add('lg-glass');
    const cs = getComputedStyle(el);
    if (cs.position === 'static') el.style.position = 'relative';
    const br = String(cs.borderRadius || cs.getPropertyValue('border-radius') || '').trim();
    if (br === '' || br === '0px' || br === '0%') el.style.borderRadius = '18px';
    const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth];
    if (bw.every(function (v) { return parseFloat(v) > 0; })) {
      el.style.setProperty('border-color', 'transparent', 'important');
    }
    const rim = document.createElement('span');
    rim.className = 'lg-rim';
    rim.setAttribute('aria-hidden', 'true');
    el.insertBefore(rim, el.firstChild);
    el.__lgRim = rim;
    glassList.push(el);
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
        if (el.isConnected) applyFilter(el, 1);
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
    if (window.ResizeObserver) ro = new ResizeObserver(onResize);
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) fixMissing(en.target); });
      }, { rootMargin: '60px' });
    }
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
          if (n.classList && n.classList.contains('lg-rim')) continue;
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
    algo: { smoothStep: smoothStep, length: length, roundedRectSDF: roundedRectSDF, fragmentFor: fragmentFor },
    refresh: function () { scan(document.body); },
    rebuild: function () {
      filterCache.forEach(function (f) { f.render(); });
      glassList.forEach(function (el) { applyFilter(el, 1); });
    },
    off: function (el) {
      el.dataset.lg = 'off';
      el.style.removeProperty('backdrop-filter');
      el.style.removeProperty('-webkit-backdrop-filter');
    }
  };
})();
