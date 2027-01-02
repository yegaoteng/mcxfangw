(function () {
  'use strict';
  var st = { config: null, points: 0, logged: false, busy: false, grid: [] };
  function E(id) { return document.getElementById(id); }
  function A(a, d, cb) { window.xfanApi(a, d || {}, function (j) { cb(j || { ok: false }); }); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function grade(g) { return (st.config && st.config.grades && st.config.grades[g]) || { name: g || '', color: '#9aa7b4' }; }
  function syncPoints(n) {
    if (typeof n === 'number') st.points = n;
    if (E('lotPoints')) E('lotPoints').textContent = st.points;
    if (E('mePoints')) E('mePoints').textContent = st.points;
  }
  function setButtons() {
    var c = st.config || {}, gc = c.gacha || {}, gd = c.grid || {};
    var g = E('gachaBtn'), d = E('gridBtn');
    if (g) {
      g.textContent = '扭一次 · ' + (gc.cost || 500) + ' 积分';
      g.disabled = !st.logged || st.busy || st.points < (gc.cost || 500);
      g.classList.toggle('is-off', g.disabled);
    }
    if (d) {
      d.textContent = '抽一次 · ' + (gd.cost || 600) + ' 积分';
      d.disabled = !st.logged || st.busy || st.points < (gd.cost || 600);
      d.classList.toggle('is-off', d.disabled);
    }
    if (E('gachaHint')) E('gachaHint').textContent = st.logged ? (st.points < (gc.cost || 500) ? '积分不够，去「我的」签到攒一攒' : '高品质物品概率较低，祝你好运') : '登录后才能抽奖';
    if (E('gridHint')) E('gridHint').textContent = st.logged ? '消耗更高，奖池整体品质也更高' : '登录后才能抽奖';
  }
  function mcIcon(mc, fallback, cls) {
    var id = String(mc || '').replace(/^minecraft:/, '');
    var f = esc(fallback || '?');
    var c = 'mc-ico' + (cls ? ' ' + cls : '');
    if (!id) return '<span class="' + c + '"><em>' + f + '</em></span>';
    return '<span class="' + c + '"><img src="assets/mc/' + encodeURIComponent(id) + '.png" alt="" ' +
      'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'\'">' +
      '<em style="display:none">' + f + '</em></span>';
  }
  window.xfanMcIcon = mcIcon;
  var PHYS = null;
  function balls() {
    var box = E('gachaBalls');
    if (!box) return;
    var cs = ['#5fd6a4', '#f2c14e', '#a77bf3', '#5ec8f2', '#f07b85', '#8fd16f', '#ef9b45'];
    var h = '';
    for (var i = 0; i < 18; i++) h += '<i style="background:' + cs[i % cs.length] + '"></i>';
    box.innerHTML = h;
    var nodes = [].slice.call(box.querySelectorAll('i'));
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var W = box.clientWidth || 230, H = box.clientHeight || 154, r = 13;
    var ps = nodes.map(function (el, i) {
      var x = r + ((i * 47 + 17) % Math.max(1, W - 2 * r));
      var y = r + ((i * 31 + 9) % Math.max(1, H - 2 * r - 30));
      return { el: el, x: x, y: y, vx: 0, vy: 0 };
    });
    function draw() {
      ps.forEach(function (p) { p.el.style.left = p.x + 'px'; p.el.style.top = p.y + 'px'; });
    }
    draw();
    if (reduce) { PHYS = { kick: function () {} }; return; }
    var g = 1500, e = 0.58, friction = 0.986, dt = 1 / 60, last = 0, acc = 0, raf = 0;
    function step() {
      var W2 = box.clientWidth || 230, H2 = box.clientHeight || 154;
      ps.forEach(function (p) {
        p.vy += g * dt;
        p.vx *= 0.998;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y > H2 - r) { p.y = H2 - r; p.vy = -p.vy * e; p.vx *= friction; }
        if (p.y < r) { p.y = r; p.vy = Math.abs(p.vy) * e; }
        if (p.x < r) { p.x = r; p.vx = Math.abs(p.vx) * e; }
        if (p.x > W2 - r) { p.x = W2 - r; p.vx = -Math.abs(p.vx) * e; }
      });
      for (var i = 0; i < ps.length; i++) {
        for (var j = i + 1; j < ps.length; j++) {
          var a = ps[i], b = ps[j], dx = b.x - a.x, dy = b.y - a.y;
          var d2 = dx * dx + dy * dy, min = 2 * r;
          if (d2 >= min * min || d2 < 0.01) continue;
          var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
          a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
          var rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv > 0) continue;
          var imp = -(1 + e) * rv / 2;
          a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
        }
      }
      draw();
    }
    function loop(t) {
      raf = requestAnimationFrame(loop);
      if (document.hidden) { last = t; return; }
      if (!last) last = t;
      acc += Math.min(0.1, (t - last) / 1000); last = t;
      var n = 0;
      while (acc >= dt && n < 5) { step(); acc -= dt; n++; }
    }
    raf = requestAnimationFrame(loop);
    PHYS = {
      kick: function () {
        ps.forEach(function (p) {
          p.vy -= 380 + Math.random() * 320;
          p.vx += (Math.random() - 0.5) * 420;
        });
      },
      stop: function () { cancelAnimationFrame(raf); }
    };
  }
  var ORDER = [0, 1, 2, 5, 8, 7, 6, 3];
  function renderGrid() {
    var box = E('grid9');
    if (!box) return;
    var cells = (st.config && st.config.grid && st.config.grid.cells) || [];
    var map = {};
    ORDER.forEach(function (pos, i) { map[pos] = cells[i] || { name: '?', icon: '?' }; });
    var h = '';
    for (var p = 0; p < 9; p++) {
      if (p === 4) { h += '<div class="g9-center" id="g9Center"><span>GO</span></div>'; continue; }
      var c = map[p] || {};
      var g = grade(c.grade);
      h += '<div class="g9-cell" data-pos="' + p + '" style="--gc:' + g.color + '">' +
        '<div class="g9-icon">' + mcIcon(c.mcItem, c.icon) + '</div><div class="g9-name">' + esc(c.name) + '</div>' +
        '<div class="g9-grade" style="color:' + g.color + '">' + esc(g.name) + '</div></div>';
    }
    box.innerHTML = h;
  }
  function light(pos, on) {
    var c = document.querySelector('.g9-cell[data-pos="' + pos + '"]');
    if (c) c.classList.toggle('on', !!on);
  }
  function showResult(r) {
    var g = grade(r.grade), m = E('resultModal'), box = E('resultBox');
    if (!m) return;
    box.style.setProperty('--rc', g.color);
    E('resultGrade').textContent = g.name;
    E('resultGrade').style.color = g.color;
    E('resultIcon').innerHTML = mcIcon(r.mcItem, r.icon);
    var more = (r.prizes || []).length > 1 ? '（另有 ' + (r.prizes.slice(1).map(function (p) { return p.name + ' ×' + p.amount; }).join('、')) + '）' : '';
    E('resultName').textContent = r.name + (r.amount > 1 ? ' ×' + r.amount : '');
    E('resultSub').textContent = '已放入背包' + more;
    m.classList.add('show');
    box.classList.remove('pop');
    void box.offsetWidth;
    box.classList.add('pop');
  }
  function history() {
    A('lottery_history', {}, function (j) {
      var box = E('lotHistory');
      if (!box) return;
      var list = j.list || [];
      box.innerHTML = list.length ? list.map(function (x) {
        var r = x.result || {}, g = grade(r.grade);
        return '<div class="fb-item"><span class="lot-h-icon" style="color:' + g.color + '">' + mcIcon(r.mcItem, r.icon) + '</span>' +
          '<span>' + esc(r.name || '物品') + '</span><span class="hint">' + esc(x.created) + ' · ' + (x.kind === 'grid' ? '九宫格' : '扭蛋机') + ' · -' + x.cost + '</span></div>';
      }).join('') : '<div class="hint">暂无记录</div>';
    });
  }
  function refresh() {
    A('lottery_config', {}, function (j) {
      if (!j.ok) return;
      st.config = j.config;
      st.points = Number(j.points) || 0;
      st.logged = !!j.logged;
      syncPoints();
      renderGrid();
      setButtons();
      history();
    });
  }
  function playGacha(res, done) {
    var m = E('gachaMachine'), cap = E('gachaCapsule');
    if (m) { m.classList.remove('shaking'); void m.offsetWidth; m.classList.add('shaking'); }
    if (PHYS) PHYS.kick();
    if (cap) {
      cap.className = 'gacha-capsule';
      cap.style.background = grade(res.grade).color;
      cap.innerHTML = mcIcon(res.mcItem, res.icon);
      setTimeout(function () { cap.classList.add('drop'); }, 620);
    }
    setTimeout(function () {
      if (m) m.classList.remove('shaking');
      done();
    }, 1450);
  }
  function playGrid(index, done) {
    var n = 0, total = 24 + index, cur = 0;
    var delay = 45;
    function step() {
      light(ORDER[cur], false);
      cur = (cur + 1) % 8;
      light(ORDER[cur], true);
      n++;
      if (n >= total) {
        var c = document.querySelector('.g9-cell[data-pos="' + ORDER[index] + '"]');
        if (c) { c.classList.add('win'); setTimeout(function () { c.classList.remove('win'); }, 1400); }
        setTimeout(done, 420);
        return;
      }
      delay = 38 + Math.pow(n / total, 3) * 260;
      setTimeout(step, delay);
    }
    step();
  }
  function spin(kind) {
    if (st.busy) return;
    if (!window.xfanIsLogin()) { window.xfanOpenLogin(); return; }
    st.busy = true;
    setButtons();
    var req = 'lot' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    var act = kind === 'grid' ? 'grid_spin' : 'gacha_spin';
    A(act, { req_id: req }, function (j) {
      if (!j.ok) {
        st.busy = false;
        setButtons();
        window.xfanToast(j.code === 'no_points' ? '积分不够啦，去签到攒一攒吧' : '暂时没抽成，请稍后再试～');
        return;
      }
      syncPoints(typeof j.points === 'number' ? j.points : st.points - (j.result && j.result.cost || 0));
      var finish = function () {
        st.busy = false;
        showResult(j.result);
        setButtons();
        history();
        if (window.xfanBag) window.xfanBag.refresh();
      };
      if (kind === 'grid') playGrid(j.result.index || 0, finish);
      else playGacha(j.result, finish);
    });
  }
  function init() {
    balls();
    var g = E('gachaBtn'), d = E('gridBtn'), c = E('resultClose'), m = E('resultModal');
    if (g) g.onclick = function () { spin('gacha'); };
    if (d) d.onclick = function () { spin('grid'); };
    if (c) c.onclick = function () { m.classList.remove('show'); };
    if (m) m.onclick = function (e) { if (e.target === this) this.classList.remove('show'); };
    var old = window.xfanSwitchPage;
    window.xfanSwitchPage = function (p) {
      old(p);
      if (p === 'lottery') refresh();
      if (p === 'bag' && window.xfanBag) window.xfanBag.refresh();
    };
    [].forEach.call(document.querySelectorAll('.nav-tab'), function (t) {
      if (t.dataset.page === 'lottery') t.addEventListener('click', function () { refresh(); });
    });
    refresh();
  }
  window.xfanLottery = { refresh: refresh, spin: spin };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
