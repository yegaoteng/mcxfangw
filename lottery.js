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
  function balls() {
    var box = E('gachaBalls');
    if (!box) return;
    var cs = ['#5fd6a4', '#f2c14e', '#a77bf3', '#5ec8f2', '#f07b85', '#8fd16f', '#ef9b45'];
    var h = '';
    for (var i = 0; i < 18; i++) {
      var x = (i * 37 + 11) % 88, y = 34 + (i * 53) % 58, c = cs[i % cs.length];
      h += '<i style="left:' + x + '%;top:' + y + '%;background:' + c + ';animation-delay:' + (i * 0.07).toFixed(2) + 's"></i>';
    }
    box.innerHTML = h;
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
        '<div class="g9-icon">' + esc(c.icon) + '</div><div class="g9-name">' + esc(c.name) + '</div>' +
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
    E('resultIcon').textContent = r.icon || '?';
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
        return '<div class="fb-item"><span class="lot-h-icon" style="color:' + g.color + '">' + esc(r.icon || '?') + '</span>' +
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
    if (cap) {
      cap.className = 'gacha-capsule';
      cap.style.background = grade(res.grade).color;
      cap.textContent = res.icon || '?';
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
