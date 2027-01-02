(function () {
  'use strict';
  var picked = '';
  var AV_DEFAULT = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4IiBoZWlnaHQ9IjgiIHZpZXdCb3g9IjAgMCA4IDgiIHNoYXBlLXJlbmRlcmluZz0iY3Jpc3BFZGdlcyI+CjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNjNjljNmQiLz4KPHJlY3Qgd2lkdGg9IjgiIGhlaWdodD0iMiIgZmlsbD0iIzRhMmYxOCIvPgo8cmVjdCB5PSIyIiB3aWR0aD0iMSIgaGVpZ2h0PSIzIiBmaWxsPSIjNGEyZjE4Ii8+CjxyZWN0IHg9IjciIHk9IjIiIHdpZHRoPSIxIiBoZWlnaHQ9IjMiIGZpbGw9IiM0YTJmMTgiLz4KPHJlY3QgeD0iMSIgeT0iMiIgd2lkdGg9IjYiIGhlaWdodD0iMSIgZmlsbD0iIzZiNDUyMyIvPgo8cmVjdCB4PSIxIiB5PSI0IiB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iMiIgeT0iNCIgd2lkdGg9IjEiIGhlaWdodD0iMSIgZmlsbD0iIzNiM2I5YyIvPgo8cmVjdCB4PSI1IiB5PSI0IiB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iNiIgeT0iNCIgd2lkdGg9IjEiIGhlaWdodD0iMSIgZmlsbD0iIzNiM2I5YyIvPgo8cmVjdCB4PSIzIiB5PSI1IiB3aWR0aD0iMiIgaGVpZ2h0PSIxIiBmaWxsPSIjOWI2YjQ4Ii8+CjxyZWN0IHg9IjIiIHk9IjYiIHdpZHRoPSI0IiBoZWlnaHQ9IjEiIGZpbGw9IiM0YTJmMTgiLz4KPHJlY3QgeD0iMyIgeT0iNiIgd2lkdGg9IjIiIGhlaWdodD0iMSIgZmlsbD0iIzhmNWE0NCIvPgo8cmVjdCB4PSIyIiB5PSI3IiB3aWR0aD0iNCIgaGVpZ2h0PSIxIiBmaWxsPSIjNGEyZjE4Ii8+Cjwvc3ZnPg==';
  function avatar(n) {
    var k = encodeURIComponent(String(n));
    return '<img class="bind-avatar" alt="" src="https://crafatar.com/avatars/' + k + '?size=32&overlay" ' +
      'onerror="this.onerror=function(){this.src=\'' + AV_DEFAULT + '\'};this.src=\'https://mc-heads.net/avatar/' + k + '/32\'">';
  }
  window.xfanAvatar = avatar;
  function E(id) { return document.getElementById(id); }
  function A(a, d, cb) { window.xfanApi(a, d || {}, function (j) { cb(j || { ok: false }); }); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function msg(t, ok) {
    var el = E('bindMsg');
    if (!el) return;
    el.textContent = t;
    el.className = 'xmsg' + (ok ? ' ok' : '');
  }
  function showBound(b) {
    if (E('bindLocked')) E('bindLocked').style.display = b ? '' : 'none';
    if (E('bindForm')) E('bindForm').style.display = b ? 'none' : '';
    if (E('bindAvatar')) E('bindAvatar').innerHTML = b ? avatar(b.mcName) : '';
    if (E('bindName') && b) E('bindName').textContent = b.mcName;
    if (E('bagBound')) E('bagBound').innerHTML = b ? (avatar(b.mcName) + ' 已绑定游戏名：' + esc(b.mcName)) : '未绑定游戏名，请先在「我的」页完成玩家绑定';
  }
  var roster = [];
  function render(kw) {
    var sel = E('bindSelect');
    if (!sel) return;
    var q = String(kw || '').trim().toLowerCase();
    var list = roster.filter(function (n) { return !q || n.toLowerCase().indexOf(q) >= 0; });
    sel.innerHTML = list.length
      ? list.map(function (n) { return '<option value="' + esc(n) + '"' + (picked === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('')
      : '<option disabled>' + (roster.length ? '没找到匹配的游戏名' : '名册为空') + '</option>';
  }
  function showPicked() {
    var a = E('bindPickedAvatar'), n = E('bindPickedName'), w = E('bindPicked');
    if (w) w.style.display = picked ? '' : 'none';
    if (a) a.innerHTML = picked ? avatar(picked) : '';
    if (n) n.textContent = picked ? picked : '';
  }
  function loadRoster() {
    var sel = E('bindSelect');
    if (!window.xfanIsLogin()) { window.xfanOpenLogin(); return; }
    if (sel) sel.innerHTML = '<option disabled>读取名册中…</option>';
    A('bind_roster', {}, function (j) {
      if (!j.ok) {
        if (sel) sel.innerHTML = '<option disabled>' + esc(j.message || '读取失败') + '</option>';
        msg(j.message || '读取失败');
        return;
      }
      roster = j.list || [];
      render(E('bindSearch') ? E('bindSearch').value : '');
      showPicked();
    });
  }
  function state() {
    A('bind_state', {}, function (j) { if (j.ok) { showBound(j.bound); if (!j.bound) loadRoster(); } });
  }
  function submit() {
    if (!window.xfanIsLogin()) { window.xfanOpenLogin(); return; }
    if (!picked) { msg('请先选择自己的游戏名'); return; }
    var p = E('bindPass') ? E('bindPass').value : '';
    if (!p) { msg('请输入该游戏账号的密码'); return; }
    if (!confirm('绑定后不可进行更改，确认绑定游戏名「' + picked + '」吗？')) return;
    msg('正在校验…', true);
    A('bind_submit', { mcname: picked, mcpass: p }, function (j) {
      if (!j.ok) { msg(j.message || '绑定失败'); return; }
      showBound(j.bound);
      if (E('bindPass')) E('bindPass').value = '';
      msg('绑定成功，提取物品将发送到这个游戏名', true);
      if (window.xfanBag) window.xfanBag.refresh();
    });
  }
  function init() {
    showPicked();
    var s = E('bindSearchBtn'); if (s) s.onclick = loadRoster;
    var i = E('bindSearch');
    if (i) {
      i.oninput = function () { render(i.value); };
      i.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); loadRoster(); } };
    }
    var sel = E('bindSelect');
    if (sel) sel.onchange = function () {
      picked = sel.value || '';
      showPicked();
      msg('已选择：' + picked + '，请输入该账号密码后确认绑定', true);
    };
    var b = E('bindSubmit'); if (b) b.onclick = submit;
    var f = E('bindToFeedback');
    if (f) f.onclick = function () {
      if (window.xfanSwitchPage) window.xfanSwitchPage('feedback');
      else location.href = 'feedback.html';
    };
    state();
  }
  window.xfanBind = { state: state };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
