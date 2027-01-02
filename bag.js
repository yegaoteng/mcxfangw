(function () {
  'use strict';
  var st = { slots: [], sel: {}, bound: null, records: [], captcha: null, busy: false };
  function E(id) { return document.getElementById(id); }
  function A(a, d, cb) { window.xfanApi(a, d || {}, function (j) { cb(j || { ok: false }); }); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function gradeColor(g) {
    var m = { common: '#9aa7b4', fine: '#5ec8f2', rare: '#a77bf3', epic: '#f2a13c', legend: '#f05a6b' };
    return m[g] || '#9aa7b4';
  }
  function cell(s, i, mini) {
    if (!s) return '<div class="bag-cell' + (mini ? ' mini' : '') + '"></div>';
    return '<div class="bag-cell' + (mini ? ' mini' : '') + (st.sel[i] ? ' on' : '') + '" data-i="' + i + '" style="--ic:' + gradeColor(s.grade) + '" title="' + esc(s.name) + ' ×' + s.count + '">' +
      '<span class="bag-icon">' + (window.xfanMcIcon ? window.xfanMcIcon(s.mcItem, s.icon) : esc(s.icon)) + '</span>' +
      (s.count > 1 ? '<span class="bag-num">' + s.count + '</span>' : '') + '</div>';
  }
  function mini() {
    var box = E('meBagMini');
    if (!box) return;
    var h = '';
    for (var i = 0; i < 9; i++) h += cell(st.slots[i], i, true);
    box.innerHTML = h;
    var n = st.slots.filter(function (s) { return !!s; }).length;
    if (E('meBagCount')) E('meBagCount').textContent = n + ' / 36 格';
  }
  function render() {
    var box = E('bagGrid');
    if (box) {
      var h = '';
      for (var i = 0; i < 36; i++) h += cell(st.slots[i], i, false);
      box.innerHTML = h;
      [].forEach.call(box.querySelectorAll('.bag-cell[data-i]'), function (c) {
        c.onclick = function () {
          var i = Number(c.dataset.i);
          if (st.sel[i]) delete st.sel[i]; else st.sel[i] = 1;
          render();
        };
      });
    }
    var n = st.slots.filter(function (s) { return !!s; }).length;
    if (E('bagCount')) E('bagCount').textContent = n + ' / 36 格';
    var sel = Object.keys(st.sel).length;
    if (E('bagSelInfo')) E('bagSelInfo').textContent = '已选 ' + sel + ' 格';
    var b = E('bagExtract');
    if (b) { b.disabled = !sel || !st.bound || st.busy; b.classList.toggle('is-off', b.disabled); }
    if (E('bagBound')) E('bagBound').innerHTML = st.bound ? ((window.xfanAvatar ? window.xfanAvatar(st.bound.mcName) : '') + ' 已绑定游戏名：' + String(st.bound.mcName).replace(/</g, '&lt;')) : '未绑定游戏名，请先在「我的」页完成玩家绑定';
    mini();
    records(st.records);
  }
  function records(list) {
    var box = E('bagRecords');
    if (!box) return;
    box.innerHTML = (list || []).length ? list.map(function (r) {
      var items = (r.items || []).map(function (i) { return i.icon + ' ' + i.name + ' ×' + i.count; }).join('、');
      return '<div class="fb-item"><span>' + esc(items) + '</span><span class="hint">' + esc(r.created) + ' · ' +
        (r.status === 'sent' ? '已推送' : '失败') + ' · ' + esc(r.mcName || '') + '</span></div>';
    }).join('') : '<div class="hint">暂无记录</div>';
  }
  function refresh() {
    if (!window.xfanIsLogin()) {
      st.slots = []; st.bound = null; st.records = [];
      render();
      return;
    }
    A('bag_get', {}, function (j) {
      if (!j.ok) return;
      st.slots = j.slots || [];
      st.bound = j.bound || null;
      st.records = j.records || [];
      st.sel = {};
      render();
    });
  }
  function quiz() {
    A('captcha_new', {}, function (j) {
      if (!j.ok) return;
      st.captcha = j.captcha;
      if (E('exQuiz')) E('exQuiz').textContent = '防误触验证：' + j.captcha.q;
      if (E('exAnswer')) E('exAnswer').value = '';
    });
  }
  function openExtract() {
    var sel = Object.keys(st.sel).map(Number);
    if (!sel.length) return;
    if (!st.bound) { window.xfanToast('请先在「我的」页绑定游戏名'); return; }
    var names = sel.map(function (i) { return st.slots[i] ? st.slots[i].icon + ' ' + st.slots[i].name + ' ×' + st.slots[i].count : ''; }).filter(Boolean);
    if (E('exItems')) E('exItems').textContent = names.join('、');
    if (E('exName')) E('exName').textContent = st.bound.mcName;
    if (E('exConfirm')) E('exConfirm').value = '';
    if (E('exMsg')) E('exMsg').textContent = '';
    E('extractModal').classList.add('show');
    quiz();
  }
  function submit() {
    if (st.busy) return;
    var sel = Object.keys(st.sel).map(Number);
    var box = E('exMsg');
    var answer = E('exAnswer') ? E('exAnswer').value.trim() : '';
    var confirm = E('exConfirm') ? E('exConfirm').value.trim() : '';
    if (!answer) { box.textContent = '请先答对算术题'; return; }
    if (!confirm) { box.textContent = '请再次输入游戏名确认'; return; }
    st.busy = true;
    box.textContent = '正在提取…';
    A('bag_extract', { indexes: sel, captcha_id: st.captcha && st.captcha.id, answer: answer, confirm_name: confirm }, function (j) {
      st.busy = false;
      if (!j.ok) {
        box.textContent = j.message || '提取失败，请稍后再试';
        if (j.code === 'captcha') quiz();
        return;
      }
      E('extractModal').classList.remove('show');
      st.slots = j.slots || [];
      st.records = j.records || st.records;
      st.sel = {};
      render();
      window.xfanToast(j.queued ? '玩家不在线，已暂存，上线后自动发放' : '提取成功，物品已推送到游戏内');
    });
  }
  function init() {
    var open = E('meBagOpen'); if (open) open.onclick = function () { window.xfanSwitchPage('bag'); };
    var miniBox = E('meBagMini');
    if (miniBox) miniBox.onclick = function () { window.xfanSwitchPage('bag'); };
    var back = E('bagBack'); if (back) back.onclick = function () { window.xfanSwitchPage('me'); };
    var all = E('bagSelAll'); if (all) all.onclick = function () {
      st.slots.forEach(function (s, i) { if (s) st.sel[i] = 1; }); render();
    };
    var none = E('bagSelNone'); if (none) none.onclick = function () { st.sel = {}; render(); };
    var ex = E('bagExtract'); if (ex) ex.onclick = openExtract;
    var cancel = E('exCancel'); if (cancel) cancel.onclick = function () { E('extractModal').classList.remove('show'); };
    var nq = E('exNewQuiz'); if (nq) nq.onclick = quiz;
    var sb = E('exSubmit'); if (sb) sb.onclick = submit;
    var m = E('extractModal'); if (m) m.onclick = function (e) { if (e.target === this) this.classList.remove('show'); };
    refresh();
  }
  window.xfanBag = { refresh: refresh, open: function () { window.xfanSwitchPage('bag'); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
