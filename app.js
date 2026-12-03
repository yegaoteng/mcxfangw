 

(function () {
  'use strict';

   


   




  var AUTH = {
    enabled:      true,
    authorizeUrl: 'https://auth.ffurry.cc.cd/api/oauth/authorize',
    tokenUrl:     'https://callback.ffurry.cc.cd/api/token',
    userinfoUrl:  'https://auth.ffurry.cc.cd/api/oauth/userinfo',
    clientId:     'prism_ohqnsFW29Ras9FaettvUfQ',                 
    redirectUri:  '',                 
    scope:        'openid profile email',
    tokenMethod:  'POST',             
    tokenBody:    'json',             
    timeout:      15000
  };

  var AUTH_KEY = 'xfan_auth_pending';
  var AUTH_TTL = 5 * 60 * 1000;      

  function authB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function authRand(n) {
    var a = new Uint8Array(n);
    window.crypto.getRandomValues(a);
    return authB64(a);
  }
  function authSha(str) {
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
      .then(function (buf) { return authB64(new Uint8Array(buf)); });
  }
  function authRedirect() {
    return AUTH.redirectUri || (location.origin + location.pathname);
  }
  function authSave(o) {
    try { sessionStorage.setItem(AUTH_KEY, JSON.stringify(o)); } catch (e) {}
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(o)); } catch (e) {}
  }
  function authLoad() {
    var raw = null;
    try { raw = sessionStorage.getItem(AUTH_KEY); } catch (e) {}
    if (!raw) { try { raw = localStorage.getItem(AUTH_KEY); } catch (e) {} }
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function authClear() {
    try { sessionStorage.removeItem(AUTH_KEY); } catch (e) {}
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
  }
   
  function authCleanUrl() {
    try {
      var u = new URL(location.href);
      ['code', 'state', 'error', 'error_description', 'session_state', 'iss'].forEach(function (k) {
        u.searchParams.delete(k);
      });
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) {}
  }

   

  function authPick(j) {
    var out = { sub: '', name: '', email: '', access_token: '', id_token: '' };
     

    function read(o, depth) {
      if (!o || typeof o !== 'object') return;
      out.sub   = out.sub   || String(o.sub || o.id || o.user_id || '');
      out.name  = out.name  || String(o.name || o.display_name || o.nickname || o.preferred_username || '');
      out.email = out.email || String(o.email || o.mail || '');
      out.access_token = out.access_token || String(o.access_token || o.token || '');
      out.id_token     = out.id_token     || String(o.id_token || '');
      if (depth > 2) return;
       

      ['data', 'user', 'profile', 'result', 'userinfo', 'userInfo', 'user_info',
       'info', 'tokens', 'claims'].forEach(function (k) {
        if (o[k] && typeof o[k] === 'object') read(o[k], depth + 1);
      });
    }
    read(j, 0);
    if (!out.sub && out.id_token) {
      try {
        var p = out.id_token.split('.')[1];
        p = p.replace(/-/g, '+').replace(/_/g, '/');
        while (p.length % 4) p += '=';
        var bin = atob(p);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var claim = JSON.parse(new TextDecoder('utf-8').decode(bytes));
        read(claim, 0);
      } catch (e) {}
    }
    out.email = String(out.email || '').trim().toLowerCase();
    return out;
  }
  function authFetch(url, opt) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, AUTH.timeout) : null;
    if (ctrl) opt.signal = ctrl.signal;
    return fetch(url, opt).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.text().then(function (t) {
        if (!r.ok) {
           

          if (/invalid_grant/i.test(t)) {
            console.warn('[授权] invalid_grant：' + t.slice(0, 200));
            throw new Error('授权已过期，请重新授权～');
          }
          console.warn('[授权] HTTP ' + r.status + ' ' + t.slice(0, 200));
          throw new Error('授权服务暂时不可用，请稍后再试～');
        }
        try { return JSON.parse(t); } catch (e) {
          console.warn('[授权] 响应不是 JSON：' + t.slice(0, 200));
          throw new Error('授权服务暂时不可用，请稍后再试～');
        }
      });
    }, function (e) {
      if (timer) clearTimeout(timer);
      console.warn('[授权] 请求失败：' + (e && e.message || e));
      throw new Error(e && e.name === 'AbortError' ? '授权响应有点慢，请再试一次～' : '暂时连不上授权服务，请稍后再试～');
    });
  }
   
  function authUserInfo(at) {
    return authFetch(AUTH.userinfoUrl, {
      method: 'GET',
      headers: { 'Accept': 'application/json', 'Authorization': 'Bearer ' + at }
    }).then(authPick);
  }
  function authExchange(code, saved) {
    var payload = {
      code: code,
      code_verifier: saved.v,
      code_verify: saved.v,          
      redirect_uri: saved.r,
      redirect: saved.r,
      client_id: AUTH.clientId,
      grant_type: 'authorization_code',
      state: saved.s
    };
    var opt = { method: AUTH.tokenMethod, headers: { 'Accept': 'application/json' } };
    if (AUTH.tokenMethod === 'GET') {
      var q = new URLSearchParams(payload).toString();
      return authFetch(AUTH.tokenUrl + (AUTH.tokenUrl.indexOf('?') > -1 ? '&' : '?') + q, opt);
    }
    if (AUTH.tokenBody === 'form') {
      opt.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      opt.body = new URLSearchParams(payload).toString();
    } else {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(payload);
    }
    return authFetch(AUTH.tokenUrl, opt);
  }
  function authFail(msg) {
    authClear();
    toast($('lgMsg'), msg, false);
    openLogin();
  }
  function authStart() {
    if (!AUTH.enabled) return;
    if (!AUTH.clientId) {
      toast($('lgMsg'), '该登录方式暂未开放，请用账号密码登录～', false);
      return;
    }
    if (!window.crypto || !window.crypto.subtle || !window.crypto.getRandomValues) {
      toast($('lgMsg'), '当前浏览器暂不支持授权登录，请换个浏览器试试～', false);
      return;
    }
    var btn = $('lgAuthBtn');
    if (btn) { btn.disabled = true; btn.textContent = '正在跳转授权…'; }
    var verifier = authRand(48), state = authRand(24), redirect = authRedirect();
    authSave({ v: verifier, s: state, r: redirect, t: Date.now() });
    authSha(verifier).then(function (challenge) {
      var q = [
        'response_type=code',
        'client_id=' + encodeURIComponent(AUTH.clientId),
        'redirect_uri=' + encodeURIComponent(redirect),
        'scope=' + encodeURIComponent(AUTH.scope),
        'state=' + encodeURIComponent(state),
        'code_challenge=' + encodeURIComponent(challenge),
        'code_challenge_method=S256'
      ].join('&');
      location.href = AUTH.authorizeUrl + '?' + q;
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = '使用 Auth Login 授权登录'; }
      console.warn('[授权] PKCE 生成失败：' + (e && e.message || e));
      toast($('lgMsg'), '授权登录暂时没准备好，请重试一次～', false);
    });
  }
  function authCallback() {
    var qs;
    try { qs = new URLSearchParams(location.search); } catch (e) { return; }
    var code = qs.get('code'), state = qs.get('state'), err = qs.get('error');
    if (!code && !err) return;
    authCleanUrl();
    if (err) {
      console.warn('[授权] 授权未完成：' + (qs.get('error_description') || err));
      authFail('授权没完成，请再试一次～');
      return;
    }
    var saved = authLoad();
    if (!saved || !saved.v || !state || state !== saved.s) {
      authFail('授权已过期，请重新授权～');
      return;
    }
    if (Date.now() - (saved.t || 0) > AUTH_TTL) {
      authFail('授权时间有点久，请重新授权～');
      return;
    }
    authClear();
    openLogin();
    toast($('lgMsg'), '正在完成授权登录…', true);
    authExchange(code, saved).then(function (j) {
      var u = authPick(j);
      if (!u.sub && u.access_token) return authUserInfo(u.access_token).then(function (x) {
        x.access_token = x.access_token || u.access_token;
        return x;
      });
      return u;
    }).then(function (u) {
      if (!u.sub) throw new Error('授权信息不完整，请重新授权～');
      api('auth_login', {
        sub: u.sub, name: u.name, email: u.email,
        access_token: u.access_token || ''
      }, function (res) {
        if (!res || !res.ok) {
          console.warn('[授权] 后端返回：' + ((res && res.message) || '无响应'));
          authFail('授权登录没完成，请再试一次～');
          return;
        }
        xsSet(TOKEN_KEY, res.token);
        afterLogin(res.profile);
        toast($('lgMsg'), '授权登录成功，欢迎 ' + res.profile.user, true);
        showToast(res.auth_inherit ? '已使用原有账号，积分与资料保持不变'
          : '授权登录成功' + (res.auth_new ? '，已自动创建账号' : ''));
        setTimeout(closeLogin, 700);
      });
    }).catch(function (e) {
      console.warn('[授权] 登录失败：' + (e && e.message || e));
      authFail(/授权|重新授权|重试|再试/.test(String(e && e.message || ''))
        ? String(e.message) : '授权登录没完成，请再试一次～');
    });
  }
  function initAuthLogin() {
    var btn = $('lgAuthBtn');
    if (btn) {
      btn.style.display = AUTH.enabled ? '' : 'none';
      btn.onclick = authStart;
    }
    if (!AUTH.enabled) return;
    authCallback();       
  }


  
  var API_LIST = [
    { url: 'https://xiaof.hyperphp.com/php/api.php', name: '直连接口', tag: '源站' },
     

    { url: 'https://xfan-api.ffurry.cc.cd/', name: '代理', tag: '加速', noHttp: true },
    { url: 'https://xfan-api.xfan.ccwu.cc/', name: '代理2', tag: '加速', noHttp: true },
    { url: 'https://ffurry.hyperphp.com/php/api.php', name: '备用1', tag: '备用' }
  ];

  var API_DEFAULT = API_LIST[0].url;
  var API_BASE = API_DEFAULT;
  (function () {
    try {
      var m = location.search.match(/[?&]api=([^&]+)/);
      if (m) API_BASE = decodeURIComponent(m[1]);   
    } catch (e) {}
  })();
   



  var API_AUTO_HTTP = false;

   



  var API_CANDIDATES = [];
  (function () {
    var seen = {};
    function add(u) {
      if (!u || seen[u]) return;
      seen[u] = 1;
      API_CANDIDATES.push(u);
    }
    add(API_BASE);
    API_LIST.forEach(function (a) { add(a.url); });
     




    if (API_AUTO_HTTP) {
      var noHttp = {};
      API_LIST.forEach(function (a) { if (a.noHttp) noHttp[String(a.url)] = 1; });
      API_CANDIDATES.slice().forEach(function (u) {
        if (noHttp[String(u)]) return;
        if (String(u).indexOf('https://') === 0) add(String(u).replace('https://', 'http://'));
      });
    }
  })();
  function apiName(u) {
    for (var i = 0; i < API_LIST.length; i++) if (API_LIST[i].url === u) return API_LIST[i].name;
    return u;
  }
  function apiTag(u) {
    for (var i = 0; i < API_LIST.length; i++) if (API_LIST[i].url === u) return API_LIST[i].tag || '';
    return '';
  }
   


  function apiStatusList() {
    var out = [], seen = {};
    function add(u, n, t) {
      if (!u || seen[u]) return;
      if (String(u).indexOf('http://') === 0) return;   
      seen[u] = 1;
      out.push({ url: u, name: n, tag: t || '' });
    }
    API_LIST.forEach(function (a) { add(a.url, a.name || apiName(a.url), a.tag); });
    return out;
  }

   




  var CHANNEL_ORDER = ['jsonp', 'iframe', 'css'];
  var APP_VERSION = '2026.10.14-a';   
  var API_TIMEOUT = 9000;       
  var PROBE_TIMEOUT = 10000;    
  var PROBE_RETRY   = 2;        
  var PROBE_FRESH   = 60000;    
  var PROBE_CAP     = 26000;    
   

  var PROBE_DATA    = { action: 'ping' };
  var PROBE_BUDGET  = 12000;    
  var PROBE_ADDR_CAP = 6000;    
  var API_OK_KEY = 'xfan_api_ok';   
  var probeState = { busy: false, done: false, queue: [] };
  try { console.log('%c[版本] app.js ' + APP_VERSION, 'color:#5fd68f'); } catch (e) {}
  var FAQ_URL  = 'faq.json';              
   

  var NOTICE_DELAY = 100;
  var INTRO_IMG_URL = 'https://v4.gh-proxy.org/https://github.com/yegaoteng/mcserver/releases/download/jpg/tdxz.jpg';  

  
   
  var MORE_LINKS = [
    { name: '匿名投票',   url: 'https://xiaof.hyperphp.com/t/' }
  ];

   

  var THEMES = [
    { id: 'default', name: '默认', desc: '纯色背景', css: '', colors: ['#12bfa0', '#0a7f6c', '#05463c'] },
    { id: 'gold',    name: '金红华章', desc: '金色耐看', css: 'theme-gold.css',
      colors: ['#f6d365', '#c31432', '#ffd700'] },
    { id: 'rainbow', name: '七色渐变', desc: '动态流动渐变', css: 'theme-rainbow.css',
      colors: ['#ff5f6d', '#ffc371', '#5fd68f'] },
    { id: 'ny2027',  name: '2027 限定 · 新春', desc: '限时上线', css: 'theme-2027.css',
      colors: ['#ffd76a', '#e8453c', '#8e0f24'],
      banner: 'https://v6.gh-proxy.org/https://github.com/yegaoteng/mcserver/releases/download/jpg/2027.jpg' }
  ];

   

  var THEME_ENABLED = {
    gold:    true,
    rainbow: true,
    ny2027:  false    
  };

   
  var SOLID_COLORS = [
    { id: 'teal',   name: '青绿', hex: '#12bfa0' },   
    { id: 'ocean',  name: '海蓝', hex: '#1e88e5' },
    { id: 'indigo', name: '靛紫', hex: '#6c4bd8' },
    { id: 'rose',   name: '玫红', hex: '#e0457b' },
    { id: 'amber',  name: '琥珀', hex: '#ef8b21' },
    { id: 'lime',   name: '新芽', hex: '#8fbf3f' },
    { id: 'slate',  name: '石墨', hex: '#2f3b45' }
  ];
  var COLOR_DEFAULT = 'teal';

   
  var THEME_BANNER = {
    ny2027: 'https://v6.gh-proxy.org/https://github.com/yegaoteng/mcserver/releases/download/jpg/2027.jpg'
  };

   
  var ADMIN_CONTACTS = [
    'QQ群：在首页底部查看'
  ];
  var FEEDBACK_TIP = '该功能面向于无QQ用户，如您有QQ请加入:1021430831，进行反馈';
  var RESET_COOLDOWN = 120;

     
  function $(id) { return document.getElementById(id); }
  function xsGet(k, d) { try { var v = localStorage.getItem(k); return v !== null ? v : d; } catch (e) { return d; } }
  function xsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  
  function isNarrow() { return window.innerWidth <= 720; }
  function setLoginLabel(name) {
    var el = $('navUser');
    if (!el) return;
    if (name) { el.textContent = name; el.title = name; }
    else { el.textContent = isNarrow() ? '登录' : '登录 / 注册'; el.title = '登录 / 注册'; }
  }
  var TOKEN_KEY = 'xfan_token';
  function isLogin() { return xsGet(TOKEN_KEY, '') !== ''; }
  var TECH_RE = /HTTP|https?:\/\/|api\.php|db\.php|\.php\b|JSON|CORS|跨域|curl|SQL|PDO|Fatal|Warning|Undefined|Worker|源站|旧版|invalid_grant|CLIENT_ID|PKCE|callback=|action=|__|混合内容|防爬|CDN|403|404|502|500|接口|路由|部署|变量|数据表|状态不匹配|\d{3}\s/;
  function friendlyMsg(msg) {
    var t = String(msg == null ? '' : msg);
    if (!t) return t;
    if (TECH_RE.test(t)) {
      try { console.warn('[提示已折叠] ' + t); } catch (e) {}
      return '服务暂时有点问题，请稍后再试～';
    }
    return t;
  }
  function toast(el, msg, ok) {
    if (!el) return;
    if (ok === false) msg = friendlyMsg(msg);
    el.textContent = msg;
    el.className = 'xmsg ' + (ok ? 'ok' : 'err');
    if (msg) setTimeout(function () { if (el.textContent === msg) { el.textContent = ''; el.className = 'xmsg'; } }, 4000);
  }

   
  function btnLoading(btn, on, text) {
    if (!btn) return;
    var sp = btn.querySelector('.spinner');
    if (on) {
      if (!btn.dataset.txt) btn.dataset.txt = btn.textContent;
      btn.classList.add('loading');
      btn.disabled = true;
      if (!sp) { sp = document.createElement('span'); sp.className = 'spinner'; btn.appendChild(sp); }
    } else {
      btn.classList.remove('loading');
      btn.disabled = false;
      if (sp) sp.remove();
      if (btn.dataset.txt && !text) btn.textContent = btn.dataset.txt;
      if (text) btn.textContent = text;
    }
  }
   
  function okMsg(el, msg) {
    if (!el) return;
    el.className = 'xmsg success';
    el.innerHTML = '<span class="ok-icon">✓</span><span>' + esc(msg) + '</span>';
  }
   
  var coolTimers = {};
  function startCoolDown(btn, sec) {
    if (!btn) return;
    var key = btn.id || ('btn' + Math.random());
    var end = Date.now() + sec * 1000;
    btn.dataset.cool = end;
    if (!btn.dataset.txt) btn.dataset.txt = btn.textContent;
    if (coolTimers[key]) clearInterval(coolTimers[key]);
    var left = sec;
    btn.disabled = true;
    btn.textContent = left + ' 秒后可重发';
    coolTimers[key] = setInterval(function () {
      left--;
      if (left <= 0) {
        clearInterval(coolTimers[key]);
        delete coolTimers[key];
        delete btn.dataset.cool;
        btn.disabled = false;
        btn.textContent = btn.dataset.txt || '获取验证码';
        return;
      }
      btn.textContent = left + ' 秒后可重发';
    }, 1000);
  }

   
  var toastTimer = null;
  function showToast(msg, isErr) {
    if (isErr) msg = friendlyMsg(msg);
    var el = $('xToast');
    if (!el) { el = document.createElement('div'); el.id = 'xToast'; el.className = 'xtoast'; document.body.appendChild(el); }
    el.className = 'xtoast' + (isErr ? ' err' : '');
    el.innerHTML = (isErr ? '⚠️ ' : '✓ ') + esc(msg);
    
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

   
  var jsonpSeq = 0;
  function toQuery(data) {
    var qs = [];
    for (var k in data) {
      if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
      qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(data[k]));
    }
    return qs.join('&');
  }
  function jsonpCall(base, data, cb, timeout) {
    var name = 'xfan_cb_' + (++jsonpSeq);
    var s = document.createElement('script');
    var timer = setTimeout(function () {
      cleanup();
      
      
      cb({ ok: false, __fail: true, __timeout: true, message: '服务器响应有点慢，请稍后再试～' });
    }, timeout || 20000);
    function cleanup() {
      clearTimeout(timer);
      try { delete window[name]; } catch (e) { window[name] = undefined; }
      if (s.parentNode) s.parentNode.removeChild(s);
    }
    window[name] = function (j) {
      cleanup();
      cb(j || { ok: false, __fail: true, message: '服务器暂时没有回应，请稍后再试～' });
    };
    var d = {};
    for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) d[k] = data[k];
    d.callback = name;
    d._ = Date.now();
    s.src = base + (base.indexOf('?') > -1 ? '&' : '?') + toQuery(d);
    s.onerror = function () {
      cleanup();
      cb({ ok: false, __fail: true, message: '暂时连不上服务器，请稍后再试～' });
    };
    document.body.appendChild(s);
  }
   
   
  function chJsonp(base, data, cb, timeout) {
    jsonpCall(base, data, function (j) { cb(j && typeof j === 'object' ? j : null); }, timeout);
  }

   


  var iframeSeq = 0;
  function chIframe(base, data, cb, timeout) {
    var to = timeout || API_TIMEOUT;
    var done = false;
    var name = 'xfan_iframe_' + (++iframeSeq);
    var frame = null, timer = null;

    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      try { if (frame && frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
    }
    function fin(j) { if (done) return; done = true; cleanup(); cb(j); }

    function onMsg(e) {
      
      if (!frame || e.source !== frame.contentWindow) return;
      var j = e.data;
      fin(j && typeof j === 'object' ? j : null);
    }

    try {
      frame = document.createElement('iframe');
      frame.name = name;
      frame.style.cssText = 'position:absolute;width:0;height:0;border:0;left:-9999px;top:-9999px;';
      frame.setAttribute('aria-hidden', 'true');
      document.body.appendChild(frame);

      window.addEventListener('message', onMsg);
      timer = setTimeout(function () {
        console.warn('[接口] iframe 超时：' + base);
        fin({ ok: false, __fail: true, __timeout: true, message: '服务器响应有点慢，请稍后再试～' });
      }, to);

      var form = document.createElement('form');
      form.method = 'POST';
      form.action = base;
      form.target = name;
      form.style.display = 'none';
      var d = {};
      for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) d[k] = data[k];
      d.transport = 'iframe';
      d._ = Date.now();
      for (var key in d) {
        if (!Object.prototype.hasOwnProperty.call(d, key)) continue;
        var inp = document.createElement('input');
        inp.type = 'hidden';
        inp.name = key;
        inp.value = d[key];
        form.appendChild(inp);
      }
      document.body.appendChild(form);
      form.submit();
      setTimeout(function () { try { if (form.parentNode) form.parentNode.removeChild(form); } catch (e) {} }, 0);
    } catch (e) {
      fin(null);
    }
  }

   


  var cssSeq = 0;
  function chCss(base, data, cb, timeout) {
    var to = timeout || API_TIMEOUT;
    var done = false;
    var id = 'xfan-css-probe';
    var host = null, link = null, timer = null;

    function cleanup() {
      clearTimeout(timer);
      try { if (link && link.parentNode) link.parentNode.removeChild(link); } catch (e) {}
      try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (e) {}
    }
    function fin(j) { if (done) return; done = true; cleanup(); cb(j); }

    try {
      host = document.createElement('div');
      host.id = id;
      host.style.cssText = 'position:absolute;width:0;height:0;left:-9999px;top:-9999px;';
      host.setAttribute('aria-hidden', 'true');
      document.body.appendChild(host);

      link = document.createElement('link');
      link.rel = 'stylesheet';
      var d = {};
      for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) d[k] = data[k];
      d.transport = 'css';
      d._ = Date.now() + '_' + (++cssSeq);
      link.href = base + (base.indexOf('?') > -1 ? '&' : '?') + toQuery(d);

      timer = setTimeout(function () {
        console.warn('[接口] CSS 通道超时：' + base);
        fin({ ok: false, __fail: true, __timeout: true, message: '服务器响应有点慢，请稍后再试～' });
      }, to);
      link.onload = function () {
        
        setTimeout(function () {
          var raw = '';
          try { raw = getComputedStyle(host).getPropertyValue('--xfan-data'); } catch (e) {}
          raw = String(raw || '').replace(/^\s+|\s+$/g, '').replace(/^["\']|["\']$/g, '');
          if (!raw) { fin(null); return; }
          var txt = '';
          try { txt = b64ToStr(raw); } catch (e) { fin(null); return; }
          var j = null;
          try { j = JSON.parse(txt); } catch (e) { j = null; }
          fin(j && typeof j === 'object' ? j : null);
        }, 0);
      };
      link.onerror = function () { fin(null); };
      document.head.appendChild(link);
    } catch (e) {
      fin(null);
    }
  }

  var CHANNELS = { jsonp: chJsonp, iframe: chIframe, css: chCss };
  var API_CHAN_KEY = 'xfan_api_chan';    

   
  function channelOrder() {
    var c = xsGet(API_CHAN_KEY, '');
    
    if (!c || c === 'img' || !CHANNELS[c]) return CHANNEL_ORDER;
    return [c].concat(CHANNEL_ORDER.filter(function (x) { return x !== c; }));
  }

   
  function callBase(base, data, cb, opts) {
    opts = opts || {};
    var list = opts.order || channelOrder();
    var to = opts.timeout || 0;
    var isWrite = !!opts.write;
    var i = 0, lastFail = null;
    (function next() {
      if (i >= list.length) { cb(lastFail); return; }   
      var fn = CHANNELS[list[i++]] || chJsonp;
      fn(base, data, function (j) {
         

        if (j && !j.__fail) { cb(j); return; }
        if (j && j.__fail) lastFail = j;
         



        if (isWrite && j && j.__timeout) {
          cb({ ok: false, __fail: true, __timeout: true, __maybeDone: true,
               message: '请求已发出但没等到回应，可能已经完成' });
          return;
        }
        next();
      }, to || undefined);
    })();
  }

   



  function b64ToStr(b64) {
    var bin = atob(b64);
    if (typeof TextDecoder === 'function') {
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    }
    return decodeURIComponent(escape(bin));   
  }

   

  function imgBeacon(base, data, cb, timeout) {
    var to = timeout || 8000;
    var done = false;
    var im = null, timer = null;
    function fin(ok) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (im) { im.onload = null; im.onerror = null; }
      cb(ok);
    }
    try {
      im = new Image();
      timer = setTimeout(function () { fin(false); }, to);
      im.onload = function () { fin(true); };
      im.onerror = function () { fin(false); };
      var d = {};
      for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) d[k] = data[k];
      d.transport = 'img';
      d._ = Date.now();
      im.src = base + (base.indexOf('?') > -1 ? '&' : '?') + toQuery(d);
    } catch (e) { fin(false); }
  }

   
  var PROBE_CHANNELS = ['jsonp', 'iframe', 'css', 'img'];
  function probeChannel(base, chan, data, cb, timeout) {
    if (chan === 'img') {
      imgBeacon(base, data, function (ok) { cb(ok ? { __probe: true, ok: true } : null); }, timeout);
      return;
    }
    var fn = CHANNELS[chan];
    if (!fn) { cb(null); return; }
    fn(base, data, function (j) { cb(j && !j.__fail ? j : null); }, timeout);
  }

   
  var LOCK_ACTIONS = {
    send_code: 1, bind_email: 1, register: 1, feedback_add: 1,
    sign: 1, music_apply: 1, rename: 1, reset_request: 1, reset_password: 1,
    auth_login: 1
  };
   





  var WRITE_ACTIONS = {
    login: 1, register: 1, send_code: 1, bind_email: 1, feedback_add: 1,
    sign: 1, music_apply: 1, rename: 1, reset_request: 1, reset_password: 1,
    set_theme: 1, logout: 1, survey_submit: 1, auth_login: 1
  };
  var flying = {};
  function api(action, data, cb) {
    data = data || {};
    data.action = action;
    var t = xsGet(TOKEN_KEY, '');
    if (t) data.token = t;

    if (LOCK_ACTIONS[action]) {
      if (flying[action]) {
        console.warn('[接口] ' + action + ' 正在进行中，本次请求已合并，不会重复执行');
        flying[action].push(cb);
        return;
      }
      flying[action] = [];
      var raw = cb;
      cb = function (j) {
        var q = flying[action] || [];
        delete flying[action];
        q.forEach(function (c) { try { c(j); } catch (e) {} });
        try { raw(j); } catch (e) {}
      };
    }

     
    var list = [];
    var seen = {};
    function push(u) { if (!u || seen[u]) return; seen[u] = 1; list.push(u); }
    push(xsGet(API_OK_KEY, ''));
    push(API_BASE);
    API_CANDIDATES.forEach(push);

     

    var NET_RETRY = 2;
    var netTry = 0;

    var idx = 0;
    var legacyHit = false;    
    (function next() {
      if (idx >= list.length) {
         
        if (legacyHit) {
          console.warn('[接口] 所有入口均为旧版，不认识 ' + action);
          cb({ ok: false, message: '服务正在更新中，请稍后再试～' });
          return;
        }
        console.error('[接口] 所有地址都不可用：', list);
        forgetApi();   
        if (netTry < NET_RETRY) {
          netTry++;
          var wait = netTry === 1 ? 600 : 1400;   
          console.warn('[接口] 网络层失败，' + (wait / 1000) + ' 秒后第 ' + netTry + ' 次重试（防爬可能是概率性的）');
          idx = 0;
          setTimeout(next, wait);
          return;
        }
        cb({ ok: false, message: '暂时连不上服务器，请稍后再试～' });
        return;
      }
      var base = list[idx++];
       
      if (!API_AUTO_HTTP && isMixedContent(base)) {
        console.warn('[接口] 跳过混合内容地址：' + base);
        next();
        return;
      }
      console.log('[接口] 尝试第 ' + idx + ' 个地址：' + base);
      callBase(base, data, function (j) {
         



        if (j && !j.__fail) {
           

          if (j.ok === false && /未知操作/.test(j.message || '')) {
            legacyHit = true;
            console.warn('[接口] ' + base + ' 是旧版 api.php（不认识 ' + action + '），换下一个地址');
            next();     
            return;
          }
          if (base !== API_BASE) {
            console.warn('[接口] 已自动切换到可用地址：' + base);
            API_BASE = base;
          }
          markApiOk(base);           
          checkDataId(base, j);      
          cb(j);
          return;
        }
         
        if (WRITE_ACTIONS[action] && j && j.__timeout) {
          console.warn('[接口] ' + action + ' 是写操作且已超时，不再换地址重试（避免重复执行）');
          cb({ ok: false, __maybeDone: true,
               message: '请求已发出但没有等到回应，可能已经完成。请刷新页面确认，不要重复点击。' });
          return;
        }
        console.warn('[接口] 该地址不可用：' + base + (j && j.message ? '（' + j.message + '）' : ''));
        next();
      }, { write: !!WRITE_ACTIONS[action] });
    })();
  }

   

  var DATA_ID_KEY = 'xfan_data_id';
  function checkDataId(base, j) {
    var id = j && j.data_id;
    if (!id) return;                       
    var saved = xsGet(DATA_ID_KEY, '');
    if (!saved) { xsSet(DATA_ID_KEY, id); return; }
    if (saved !== id) {
      console.error('[数据] ⚠️ 入口「' + base + '」的数据与之前不同！' +
        '\n  之前：' + saved + '\n  现在：' + id +
        '\n  说明这个入口连的是另一份数据（账号/积分/反馈不通用）。' +
        '\n  正确做法：只在一个地方放 api.php 存数据，其它入口一律做代理转发。' +
        '\n  详见 README「多接口地址怎么保证数据相同」。');
      xsSet(DATA_ID_KEY, id);
    }
  }

   




  var API_OK_AT_KEY = 'xfan_api_ok_at';
  function markApiOk(base) {
    if (!base) return;
    API_BASE = base;
    xsSet(API_OK_KEY, base);
    xsSet(API_OK_AT_KEY, String(Date.now()));
    probeState.done = true;
  }
   
  function apiOkFresh() {
    var saved = xsGet(API_OK_KEY, '');
    if (!saved) return '';
    var at = Number(xsGet(API_OK_AT_KEY, '0')) || 0;
    return (Date.now() - at < PROBE_FRESH) ? saved : '';
  }

   
  function ensureApi(cb) {
    
    var fresh = apiOkFresh();
    if (fresh) { API_BASE = fresh; cb(true, fresh); return; }
    if (probeState.busy) { probeState.queue.push(cb); return; }

    probeState.busy = true;
    var list = [];
    var seen = {};
    function push(u) { if (!u || seen[u]) return; seen[u] = 1; list.push(u); }
    push(xsGet(API_OK_KEY, ''));
    push(API_BASE);
    API_CANDIDATES.forEach(push);

     


    var t0 = Date.now();
    function overBudget() { return (Date.now() - t0) > PROBE_BUDGET; }

    var idx = 0;
    (function next() {
      if (idx >= list.length || overBudget()) {
        probeState.busy = false;
        if (overBudget()) console.warn('[接口] 探测超出预算（' + PROBE_BUDGET + 'ms），停止探测，交给正式请求全量重试');
         




        var saved = xsGet(API_OK_KEY, '');
        if (saved) {
          console.warn('[接口] 探测未通，沿用上次可用地址再试：' + saved);
          API_BASE = saved;
        } else if (list.length) {
          console.warn('[接口] 探测未通且无历史地址，仍放行让正式请求全量重试');
          API_BASE = list[0];
        }
        flushQueue(true, API_BASE);
        return;
      }
      var base = list[idx++];
      var settled = false;
      
      var cap = setTimeout(function () { if (!settled) { settled = true; next(); } }, PROBE_ADDR_CAP);
      var attempt = 0;
      (function probe() {
        callBase(base, { action: 'ping', _: Date.now() }, function (j) {
          if (settled) return;
          if (j && typeof j === 'object' && j.ok) {
            settled = true;
            clearTimeout(cap);
            probeState.busy = false;
            markApiOk(base);
            console.log('[接口] 探测成功，使用：' + base);
            flushQueue(true, base);
            return;
          }
          if (attempt++ < PROBE_RETRY) {
            console.warn('[接口] 探测第 ' + attempt + ' 次未通，重试：' + base);
            setTimeout(probe, attempt === 1 ? 500 : 1200);
            return;
          }
          settled = true;
          clearTimeout(cap);
          console.warn('[接口] 探测失败：' + base);
          next();
        }, { timeout: PROBE_TIMEOUT });
      })();
    })();

    function flushQueue(success, base) {
      var q = probeState.queue.slice();
      probeState.queue = [];
      q.forEach(function (c) { try { c(success, base); } catch (e) {} });
      try { cb(success, base); } catch (e) {}
    }
  }
   
  function forgetApi() {
    xsSet(API_OK_KEY, '');
    xsSet(API_OK_AT_KEY, '0');
    xsSet('xfan_api_ms', '99999');
    probeState.done = false;
    probeState.done = false;
  }
   
  function pingApi() {
    api('ping', {}, function (j) {
      if (j.ok) {
        console.log('[接口] 已连通：' + API_BASE + ' | 目录可写：' + (j.writable ? '是' : '否') + ' | PHP ' + j.php);
        if (!j.writable) {
          console.warn('[接口] 目录不可写，注册/反馈会失败：' + j.dir);
          var el = $('lgMsg');
          if (el && !el.textContent) toast(el, '服务正在维护，注册可能暂时不可用～', false);
        }
      } else {
        console.warn('[接口] 连通失败：' + j.message + ' → ' + API_BASE);
        
        if (j.message) {
          var el = $('lgMsg');
          if (el && !el.textContent) toast(el, '服务暂时有点问题，请稍后再试～', false);
        }
      }
    });
  }

   
  window.__xfanBootTasks = function (onAllDone) {
    var STEP_TIMEOUT = 3000;   
    var tasks = [
      {
        key: 'user',
        run: function (cb) {
          
          if (!isLogin()) { cb(); return; }
          api('me', {}, function (j) {
            if (j && j.ok) {
              curPoints = Number(j.profile.points) || 0;
              ownedThemes = Array.isArray(j.profile.themes) ? j.profile.themes : [];
              setLoginLabel(j.profile.user);
            }
            cb();
          });
        }
      },
      {
        key: 'pref',
        run: function (cb) {
          
          applyTheme(xsGet(THEME_KEY, 'default'), false);
          if (isLogin()) {
            api('me', {}, function (j) {
              if (j && j.ok) syncThemeOnLogin(j.profile);
              cb();
            });
          } else cb();
        }
      },
      {
        key: 'notice',
        run: function (cb) { fetchNotice(cb); }
      }
    ];
    var STEP_MIN_SHOW = 50;    
    var i = 0;
    (function next() {
      if (i >= tasks.length) { if (onAllDone) onAllDone(); return; }
      var t = tasks[i++];
      if (window.__xfanLoadStep) window.__xfanLoadStep(t.key);
      var done = false, at = Date.now();
      function fin(real) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (real === false) console.warn('[加载] ' + t.key + ' 超时或出错，已跳过（不影响进入页面）');
        
        var wait = Math.max(0, STEP_MIN_SHOW - (Date.now() - at));
        setTimeout(next, wait);
      }
      
      var timer = setTimeout(function () { fin(false); }, STEP_TIMEOUT);
      try { t.run(function () { fin(true); }); } catch (e) { fin(false); }
    })();
  };

   

  var noticeCache = null;   

   
  function fetchNotice(cb) {
    var RETRY = 2, tryN = 0;
    (function go() {
      api('notice', {}, function (j) {
        if (j && j.ok) { noticeCache = j; if (cb) cb(); return; }
        if (tryN++ < RETRY) {
          console.warn('[公告] 第 ' + tryN + ' 次获取失败，重试中…');
          setTimeout(go, 600 * tryN);
          return;
        }
        noticeCache = j || { ok: false, text: '' };   
        console.warn('[公告] 获取失败，已重试 ' + RETRY + ' 次');
        if (cb) cb();
      });
    })();
  }

   
  function showNotice() {
    
    if (!noticeCache) {
      fetchNotice(function () { showNotice(); });
      return;
    }
    $('noticeText').textContent = (noticeCache.ok && noticeCache.text) ? noticeCache.text : '暂无公告';
    $('noticeModal').classList.add('show');
    pauseBg(true);
  }
  function hideNotice() {
    $('noticeModal').classList.remove('show');
    pauseBg(false);
  }
  function initNotice() {
    $('noticeClose').onclick = hideNotice;
    $('noticeModal').onclick = function (e) { if (e.target === this) hideNotice(); };
    
    var gone = false;
    function go() { if (gone) return; gone = true; setTimeout(showNotice, NOTICE_DELAY); }
    if (document.documentElement.classList.contains('intro-done')) go();
    else {
      document.addEventListener('intro:done', go, { once: true });
      
      
      var splashMs = 1800;
      try {
        if (typeof SPLASH_SHOW !== 'undefined' && typeof SPLASH_FADE !== 'undefined') {
          splashMs = SPLASH_SHOW + SPLASH_FADE;
        }
      } catch (e) {}
      document.addEventListener('bg:ready', function () {
        setTimeout(function () {
          if (!document.documentElement.classList.contains('intro-done')) go();
        }, splashMs + 2000);
      }, { once: true });
    }
  }

   
   
  var apiProbeSeq = 0;
  function renderApiStatus(items) {
    var box = $('apiStatusList');
    if (!box) return;
    var html = '';
    items.forEach(function (it) {
      var cls = it.state === 'ok' ? 'ok' : (it.state === 'bad' ? 'bad' : 'test');
      var txt = it.state === 'ok' ? '正常' : (it.state === 'bad' ? '暂时连不上' : '测试中');
      if (it.reason && /离线/.test(it.reason)) txt = '网络未连接';
      var tip = it.reason ? (it.reason + (it.detail ? '｜' + it.detail : '')) : '';
      html += '<li data-url="' + esc(it.url) + '">' +
                '<i class="api-dot ' + cls + '"></i>' +
                '<span class="api-name">' + esc(it.name) + '</span>' +
                (it.tag ? '<span class="api-tag">' + esc(it.tag) + '</span>' : '') +
                '<span class="api-ms" title="' + esc(tip) + '">' + txt +
                  (it.ms && it.state === 'ok' ? ' · ' + it.ms + 'ms' : '') + '</span>' +
              '</li>';
    });
    box.innerHTML = html;
  }
  function setApiSummary(okCount, total) {
    var old = document.querySelector('.api-summary');
    if (old) old.remove();
    var box = $('apiStatus');
    if (!box) return;
    var d = document.createElement('div');
    d.className = 'api-summary ' + (okCount > 0 ? 'ok' : 'bad');
    d.textContent = okCount > 0
      ? ('✓ 连接正常，已自动选最快的线路')
      : '暂时连不上服务器，请稍后再试～';
    box.appendChild(d);
  }
   
  function apiLog(kind, text) {
    var line = '[' + new Date().toTimeString().slice(0, 8) + '] ' + text;
    (kind === 'ok' ? console.log : console.warn)('[连接诊断] ' + line);
  }
  function clearApiLog() {}

   
  function logEnv() {
    var online = (typeof navigator.onLine === 'boolean') ? navigator.onLine : true;
    if (!online) apiLog('net', '设备当前处于离线状态（浏览器报告无网络），请检查 WiFi / 流量是否打开');
    else apiLog('ok', '设备网络正常，开始测试接口连通性');

    var pageHttps = location.protocol === 'https:';
    if (!pageHttps) apiLog('brw', '当前页面不是 HTTPS，部分浏览器会限制跨域请求');
    if (typeof fetch !== 'function') apiLog('brw', '浏览器不支持 fetch，将改用 XHR / JSONP（老版本浏览器）');
    if (typeof XMLHttpRequest !== 'function') apiLog('brw', '浏览器不支持 XMLHttpRequest，只能走 JSONP');
    try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); }
    catch (e) { apiLog('brw', '无法写入本地存储（可能是隐私/无痕模式），登录状态不会被记住'); }
    if (navigator.userAgent && /MicroMessenger|QQ\//i.test(navigator.userAgent)) {
      apiLog('brw', '检测到内置浏览器（微信/QQ），它对跨域限制更严格，建议点右上角用系统浏览器打开');
    }
  }
   
  function isMixedContent(url) {
    return location.protocol === 'https:' && String(url).indexOf('http://') === 0;
  }

   
  function probeOne(item, cb) {
    var t0 = Date.now();
    var done = false;
    var name = item.name || item.url;

     
    function fail(kind, reason, detail) {
      item.reason = reason;
      item.detail = detail || '';
      item.kind = kind;
      apiLog(kind, name + '：' + reason + (detail ? '（' + detail + '）' : ''));
    }
    function fin(ok) {
      if (done) return;
      done = true;
      try { clearTimeout(cap); } catch (e) {}
      item.state = ok ? 'ok' : 'bad';
      item.ms = Date.now() - t0;
      if (ok) apiLog('ok', name + '：连通正常，耗时 ' + item.ms + 'ms');
      cb(ok);
    }

    if (isMixedContent(item.url)) {
      fail('brw', '被浏览器拦截（混合内容）', '页面是 HTTPS 但接口是 HTTP，浏览器会直接拒绝');
      fin(false); return;
    }
     
    if (typeof navigator.onLine === 'boolean' && navigator.onLine === false) {
      fail('net', '设备当前离线', '浏览器报告无网络，请检查 WiFi / 流量');
      fin(false); return;
    }

     

    var attempt = 0;
     
    var cap = setTimeout(function () {
      if (done) return;
      fail('srv', '探测超时', '超过 ' + Math.round(PROBE_CAP / 1000) + ' 秒仍未拿到数据');
      fin(false);
    }, PROBE_CAP);
     
    var ci = 0;
    (function tryChan() {
      if (ci >= PROBE_CHANNELS.length) {
        if (attempt++ < PROBE_RETRY) {
          apiLog('srv', name + '：第 ' + attempt + ' 次尝试未通，重试（防爬可能是概率性的）');
          setTimeout(function () { ci = 0; tryChan(); }, attempt === 1 ? 500 : 1200);
          return;
        }
        
        explain();
        return;
      }
      var chan = PROBE_CHANNELS[ci++];
      var d = {};
      for (var k in PROBE_DATA) if (Object.prototype.hasOwnProperty.call(PROBE_DATA, k)) d[k] = PROBE_DATA[k];
      d._ = Date.now();
      probeChannel(item.url, chan, d, function (j) {
        if (done) return;
         


        if (j && j.ok === true) {
          clearTimeout(cap);
          item.chan = chan;          
          item.reason = '';
          fin(true);
          return;
        }
        tryChan();
      }, PROBE_TIMEOUT);
    })();

    function explain() {
      var x = null;
      try {
        x = new XMLHttpRequest();
        x.open('GET', item.url + (item.url.indexOf('?') > -1 ? '&' : '?') + 'action=ping&_=' + Date.now(), true);
        x.timeout = 6000;
        x.onreadystatechange = function () {
          if (x.readyState !== 4) return;
          var t = String(x.responseText || '').trim();
          if (t.charAt(0) === '<') {
            fail('srv', /challenge|requires\s+Javascript|aes\.js|Just a moment|cf-browser/i.test(t)
              ? '被防爬验证页拦截' : '返回的是网页不是数据',
              'HTTP ' + x.status + '，接口地址可能被 CDN 验证或填写错误');
          } else if (x.status === 0) {
            fail('srv', '服务器拒绝或缺少跨域头', 'HTTP 0：响应被拦截或无 CORS 头（常见于 403、404、防爬页）');
          } else if (x.status === 403) {
            fail('srv', '被安全策略拦截', 'HTTP 403：域名或路径被防火墙 / 访问策略拒绝');
          } else if (x.status === 404) {
            fail('srv', '接口文件不存在', 'HTTP 404：api.php 没传到这个路径');
          } else {
            fail('srv', '接口异常', 'HTTP ' + x.status + '，四种连接方式均未通过');
          }
          fin(false);
        };
        x.ontimeout = function () { fail('net', '请求超时', '超过 6 秒没响应'); fin(false); };
        x.onerror = function () { fail('srv', '服务器无有效响应', '四种连接方式都没拿到数据'); fin(false); };
        x.send();
      } catch (e) {
        fail('srv', '服务器无有效响应', '四种连接方式都没拿到数据');
        fin(false);
      }
    }
  }
   
  function runApiStatus(cb) {
    var items = apiStatusList();
    if (!$('apiStatusList')) { if (cb) cb(0); return; }
    clearApiLog();
    logEnv();
    items.forEach(function (it) { it.state = 'test'; it.ms = 0; it.reason = ''; it.detail = ''; });
    renderApiStatus(items);
    var left = items.length;
    if (!left) { if (cb) cb(0); return; }
    items.forEach(function (it) {
      probeOne(it, function (ok) {
        if (ok) {
          
          var best = xsGet(API_OK_KEY, '');
          var prev = xsGet('xfan_api_ms', '99999');
          if (!best || it.ms < Number(prev)) {
            xsSet('xfan_api_ms', String(it.ms));
            markApiOk(it.url);   
            if (it.chan && it.chan !== 'img') xsSet(API_CHAN_KEY, it.chan);
          }
        }
        renderApiStatus(items);
        if (--left === 0) {
          var okCount = items.filter(function (i) { return i.state === 'ok'; }).length;
          setApiSummary(okCount, items.length);
          logConclusion(items, okCount);
          if (cb) cb(okCount);
        }
      });
    });
  }
   
  function logConclusion(items, okCount) {
    if (okCount > 0) { apiLog('ok', '结论：接口可正常使用，已自动选用最快的地址'); return; }
    var kinds = {};
    items.forEach(function (i) { if (i.kind) kinds[i.kind] = (kinds[i.kind] || 0) + 1; });
    if (kinds.brw && !kinds.net && !kinds.srv) {
      apiLog('brw', '结论：浏览器阻止了请求，建议换浏览器、关闭广告拦截插件，或用系统浏览器打开');
    } else if (kinds.srv && !kinds.net) {
      apiLog('srv', '结论：不是你的网络问题，是接口被拒绝或返回了非数据内容');
      apiLog('srv', '最常见三种：① 域名被安全策略拦截（403）② api.php 没传到该路径（404）③ 被 CDN 防爬验证页挡住');
      apiLog('srv', '处理：把接口地址粘到浏览器地址栏打开，看到 JSON 才正常；看到网页/报错就找管理员放行');
    } else if (kinds.net) {
      apiLog('net', '结论：接口地址连不上。若所有人都是这样，是服务器问题；只有你这样，检查本机网络');
    } else {
      apiLog('srv', '结论：所有地址都拿不到数据，优先怀疑接口被拦截或地址不对');
    }
  }
  function initApiStatus() {
     

    runApiStatus();
    var btn = $('apiRetest');
    if (btn) btn.onclick = function () {
      if (this.dataset.busy) return;
      this.dataset.busy = '1';
      this.textContent = '测试中…';
      var self = this;
      xsSet(API_OK_KEY, ''); xsSet(API_OK_AT_KEY, '0'); xsSet('xfan_api_ms', '99999');
      xsSet(API_CHAN_KEY, '');
      probeState.done = false;
      runApiStatus(function () {
        delete self.dataset.busy;
        self.textContent = '重新测试';
      });
    };
  }

  function openLogin() {
    var m = $('loginModal');
    m.classList.remove('closing');
    m.classList.add('show');
    
    runApiStatus();
  }
  function closeLogin() {
    var m = $('loginModal');
    m.classList.add('closing');
    setTimeout(function () { m.classList.remove('show', 'closing'); }, 300);
  }

  function initLogin() {
    var modal = $('loginModal');
    modal.onclick = function (e) { if (e.target === this) closeLogin(); };
    var tabs = modal.querySelectorAll('.xmtab');
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(tabs, function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        var lp = $('paneLogin'), rp = $('paneReg'), fp = $('paneFind');
        
        lp.style.display = 'none'; rp.style.display = 'none'; if (fp) fp.style.display = 'none';
        var target = t.dataset.tab === 'login' ? lp : (t.dataset.tab === 'reg' ? rp : fp);
        void target.offsetWidth;
        if (target) target.style.display = '';
        
        if (t.dataset.tab === 'find') {
          setHint('fdUserHint', '', true);
          var fm = $('fdMsg');
          if (fm) { fm.textContent = ''; fm.className = 'xmsg'; }
          var sb = $('fdSendCode');
          var rest = fdCoolLeft();
          if (sb && rest > 0) startCoolDown(sb, rest);
        }
      };
    });
     
    function withApiReady(btn, then) {
      btnLoading(btn, true);
      toast($('lgMsg'), '正在连接服务器…', true);
       
      var slow = setTimeout(function () {
        var el = $('lgMsg');
        if (el) toast(el, '正在连接服务器，请稍等～', true);
      }, 2500);
      ensureApi(function (ok) {
        clearTimeout(slow);
        btnLoading(btn, false);
        if (!ok) {
           


          toast($('lgMsg'), '服务器暂时连不上（已自动重试多次），请稍后再试', false);
          showToast('服务器连接失败，请稍后再试', true);
          return;
        }
        then();
      });
    }
     
    var LOGIN_FAIL_MAX = 5;        
    var LOGIN_LOCK_SEC = 60;       
    var LF_KEY = 'xfan_loginfail';
    function loginLockLeft() {
      try {
        var d = JSON.parse(xsGet(LF_KEY, '{}'));
        if (!d || !d.until) return 0;
        return Math.max(0, Math.floor((Number(d.until) - Date.now()) / 1000));
      } catch (e) { return 0; }
    }
    function loginNoteFail() {
      try {
        var d = JSON.parse(xsGet(LF_KEY, '{}'));
        d.n = (Number(d.n) || 0) + 1;
        if (d.n >= LOGIN_FAIL_MAX) {
          d.until = Date.now() + LOGIN_LOCK_SEC * 1000;
          d.n = 0;
        }
        xsSet(LF_KEY, JSON.stringify(d));
        return d.until ? LOGIN_LOCK_SEC : 0;
      } catch (e) { return 0; }
    }
    function loginClearFail() { try { xsSet(LF_KEY, '{}'); } catch (e) {} }
    function loginLockRender() {
      var left = loginLockLeft();
      var btn = $('lgBtn');
      if (!btn) return;
      if (left > 0) {
        btn.disabled = true;
        btn.textContent = '请等待 ' + left + ' 秒';
      } else if (btn.disabled && btn.dataset.lock === '1') {
        btn.disabled = false;
        btn.textContent = '登录';
        delete btn.dataset.lock;
      }
    }
    var loginLockTimer = null;
    function startLoginLockTicker() {
      if (loginLockTimer) return;
      loginLockTimer = setInterval(function () {
        var left = loginLockLeft();
        if (left <= 0) {
          clearInterval(loginLockTimer);
          loginLockTimer = null;
          var btn = $('lgBtn');
          if (btn && btn.dataset.lock === '1') { btn.disabled = false; btn.textContent = '登录'; delete btn.dataset.lock; }
          return;
        }
        loginLockRender();
      }, 1000);
    }
    $('lgBtn').onclick = function () {
      var left = loginLockLeft();
      if (left > 0) {
        return toast($('lgMsg'), '尝试次数过多，请 ' + left + ' 秒后再试', false);
      }
      var u = $('lgUser').value.trim(), p = $('lgPass').value;
      if (!u || !p) return toast($('lgMsg'), '请填写用户名和密码', false);
      var btn = this, self = this;
      withApiReady(btn, function () {
        
        if (loginLockLeft() > 0) return loginLockRender();
        btnLoading(self, true);
        toast($('lgMsg'), '', true);
        api('login', { user: u, pass: p }, function (j) {
          btnLoading(self, false);
          if (!j) return toast($('lgMsg'), '暂时没收到回应，请稍后再试～', false);
          if (!j.ok) {
            var locked = loginNoteFail();
            if (locked > 0) {
              btn.dataset.lock = '1';
              loginLockRender();
              startLoginLockTicker();
              return toast($('lgMsg'), '连续输错 ' + LOGIN_FAIL_MAX + ' 次，请 ' + locked + ' 秒后再试', false);
            }
            var leftN = LOGIN_FAIL_MAX - (function () {
              try { return Number(JSON.parse(xsGet(LF_KEY, '{}')).n) || 0; } catch (e) { return 0; }
            })();
            return toast($('lgMsg'), j.message + '（还剩 ' + leftN + ' 次尝试机会）', false);
          }
          loginClearFail();
          xsSet(TOKEN_KEY, j.token);
          okMsg($('lgMsg'), '登录成功，正在进入…');
          showToast('登录成功，欢迎回来 ' + j.profile.user);
          afterLogin(j.profile);
          setTimeout(closeLogin, 650);   
        });
      });
    };
    
    loginLockRender();
    if (loginLockLeft() > 0) startLoginLockTicker();
    $('rgBtn').onclick = function () {
      var u = $('rgUser').value.trim(), p = $('rgPass').value, e = $('rgEmail').value.trim();
      if (u.length < 3 || u.length > 20) return toast($('lgMsg'), '用户名需 3~20 个字符', false);
      if (p.length < 6) return toast($('lgMsg'), '密码至少 6 位', false);
      var btn = this, self = this;
      withApiReady(btn, function () {
        btnLoading(self, true);
        toast($('lgMsg'), '', true);
        api('register', { user: u, pass: p, email: e }, function (j) {
          btnLoading(self, false);
          if (!j) return toast($('lgMsg'), '注册失败：服务器没有响应，请稍后重试', false);
          if (!j.ok) return toast($('lgMsg'), j.message, false);
          xsSet(TOKEN_KEY, j.token);
          okMsg($('lgMsg'), '注册成功，已自动登录');
          showToast('注册成功，欢迎加入 ' + j.profile.user + '！');
          afterLogin(j.profile);
          setTimeout(closeLogin, 650);
        });
      });
    };
    $('lgGuest').onclick = function () { xsSet('xfan_guest', '1'); closeLogin(); };

     
    
    function fdCoolLeft() {
      try {
        var v = parseInt(localStorage.getItem('xfan_reset_cool') || '0', 10);
        return Math.max(0, Math.ceil((v - Date.now()) / 1000));
      } catch (err) { return 0; }
    }
    function fdStartCool(sec) {
      try { localStorage.setItem('xfan_reset_cool', String(Date.now() + sec * 1000)); } catch (err) {}
      startCoolDown($('fdSendCode'), sec);
    }
    function fdClearCool() {
      try { localStorage.removeItem('xfan_reset_cool'); } catch (err) {}
    }
    var fdSend = $('fdSendCode');
    if (fdSend && fdCoolLeft() > 0) startCoolDown(fdSend, fdCoolLeft());
    if (fdSend) fdSend.onclick = function () {
      var e = $('fdEmail').value.trim();
      if (!/^\S+@\S+\.\S+$/.test(e)) return setHint('fdUserHint', '请填写正确的注册邮箱', false);
      var left = fdCoolLeft();
      if (left > 0) return setHint('fdUserHint', '请 ' + left + ' 秒后再发送', false);
      var btn = this;
      btnLoading(btn, true);
      setHint('fdUserHint', '正在发送验证码…', true);
      api('reset_request', { email: e }, function (j) {
        btnLoading(btn, false);
        if (!j) return setHint('fdUserHint', '服务暂时连不上，请稍后再试', false);
        if (!j.ok) return setHint('fdUserHint', j.message, false);
        fdStartCool(RESET_COOLDOWN);
        if (j.duplicate) return setHint('fdUserHint', '验证码已发送，请查收邮箱（120 秒内不要重复发送）', true);
        if (j.sent) {
          toast($('fdMsg'), '验证码已发送到 ' + e + '，请查收', true);
          return setHint('fdUserHint', '验证码 10 分钟内有效', true);
        }
        toast($('fdMsg'), '邮件暂时没发出去，本次验证码：' + (j.code || ''), false);
        setHint('fdUserHint', '收不到邮件时，可先使用上方显示的验证码', true);
      });
    };
    var fdReset = $('fdResetBtn');
    if (fdReset) fdReset.onclick = function () {
      var e = $('fdEmail').value.trim();
      var c = $('fdCode').value.trim();
      var p = $('fdNewPwd').value;
      var p2 = $('fdNewPwd2').value;
      if (!/^\S+@\S+\.\S+$/.test(e)) return toast($('fdMsg'), '请填写正确的注册邮箱', false);
      if (!/^\d{6}$/.test(c)) return toast($('fdMsg'), '请填写 6 位邮箱验证码', false);
      if (p.length < 6) return toast($('fdMsg'), '新密码至少 6 位', false);
      if (p !== p2) return toast($('fdMsg'), '两次输入的新密码不一致', false);
      var btn = this;
      btnLoading(btn, true);
      api('reset_password', { email: e, code: c, newpass: p }, function (j) {
        btnLoading(btn, false);
        if (!j) return toast($('fdMsg'), '服务暂时连不上，请稍后再试', false);
        if (!j.ok) return toast($('fdMsg'), j.message, false);
        toast($('fdMsg'), '密码已重置，请用新密码登录', true);
        $('fdCode').value = '';
        $('fdNewPwd').value = '';
        $('fdNewPwd2').value = '';
        setHint('fdUserHint', '', true);
        fdClearCool();
        setTimeout(function () {
          var t = document.querySelector('.xmtab[data-tab="login"]');
          if (t) t.click();
        }, 900);
      });
    };
     
  }

   
  function setHint(id, msg, ok) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg;
    el.style.color = ok ? '#7ee2a8' : '#ffb4b0';
  }

  function afterLogin(profile) {
    var el = $('navUser');
    if (el) el.classList.add('is-me');
    setLoginLabel(profile && profile.user ? profile.user : '已登录');
    $('fbLockTip').style.display = 'none';
    $('fbBody').style.display = '';
    
    syncThemeOnLogin(profile);
    refreshMe();
    refreshFeedback();
    checkSurvey();
  }
  function afterLogout() {
    curPoints = 0;
    ownedThemes = [];   
    xsSet(TOKEN_KEY, '');
    var el = $('navUser');
    if (el) el.classList.remove('is-me');
    setLoginLabel('');
    $('fbLockTip').style.display = '';
    $('fbBody').style.display = 'none';
    hideSurvey();          
    switchPage('home');
  }

   



  var SURVEY_URL = 'survey.html';   
  var SURVEY_HIDE_KEY = 'xfan_survey_hide';

   
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (e) {} }

  function hideSurvey() {
    var b = $('surveyBanner');
    if (b) b.hidden = true;
  }
  function checkSurvey() {
    var b = $('surveyBanner');
    if (!b) return;
    if (!isLogin()) { hideSurvey(); return; }
    if (ssGet(SURVEY_HIDE_KEY) === '1') { hideSurvey(); return; }
    api('survey_status', {}, function (j) {
      if (!j || !j.ok) { hideSurvey(); return; }
      if (!j.open || j.answered) { hideSurvey(); return; }
      var link = $('surveyLink');
      if (link) link.href = SURVEY_URL;
      b.hidden = false;
    });
  }
  function initSurvey() {
    var b = $('surveyBanner'), close = $('surveyClose');
    if (close) {
      close.onclick = function () {
        ssSet(SURVEY_HIDE_KEY, '1');
        hideSurvey();
      };
    }
    if (!b) return;
    
    var lo = $('meLogout');
    if (lo) {
      lo.addEventListener('click', function () { ssDel(SURVEY_HIDE_KEY); });
    }
    hideSurvey();      
    checkSurvey();
  }

   
  var THEME_KEY = 'xfan_theme';    
  var curThemeId = '';
  var curPoints = 0;               
  var ownedThemes = [];            

   
  function themeOwned(id) { return ownedThemes.indexOf(id) >= 0; }
  function themeEnabled(t) {
    if (!t || t.id === 'default') return true;
    var v = THEME_ENABLED[t.id];
    return v === undefined ? true : !!v;
  }
   
  function themeAllowed(t) { return !!t && (themeEnabled(t) || themeOwned(t.id)); }
  function themeVisible(t) { return themeEnabled(t) || themeOwned(t.id); }
  var themeLinkEl = null;

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }
   

  function themeWipe(colors, doSwitch) {
    var el = $('themeWipe');
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (!el || reduce) { doSwitch(); return; }
    el.style.setProperty('--wipe-c1', (colors && colors[0]) || '#5fd68f');
    el.style.setProperty('--wipe-c2', (colors && colors[2]) || '#0f2027');
    el.classList.remove('run');
    void el.offsetWidth;          
    el.classList.add('run');
    setTimeout(doSwitch, 300);    
    setTimeout(function () { el.classList.remove('run'); }, 760);
  }

   

  function applyTheme(id, save, animate) {
    var t = themeById(id);
    
    if (!themeAllowed(t) && t.id !== 'default') t = THEMES[0];
    curThemeId = t.id;

    if (!themeLinkEl) {
      themeLinkEl = document.createElement('link');
      themeLinkEl.rel = 'stylesheet';
      themeLinkEl.id = 'themeCss';
    }
    if (t.css) {
      themeLinkEl.href = t.css;
      if (!themeLinkEl.parentNode) document.head.appendChild(themeLinkEl);
    } else if (themeLinkEl.parentNode) {
      themeLinkEl.parentNode.removeChild(themeLinkEl);   
    }
    try { document.documentElement.setAttribute('data-theme-id', t.id); } catch (e) {}

     
    if (t.css) clearSolidInline();
    else applySolidColor(colorById(xsGet(COLOR_KEY, COLOR_DEFAULT)).hex, false);

    syncFestiveDeco(t.id);
    syncThemeBanner(t.id);

    if (save !== false) xsSet(THEME_KEY, t.id);
    renderThemeList();
  }

   
  function applyThemeAnimated(id, save) {
    var t = themeById(id);
    if (!themeAllowed(t) && t.id !== 'default') t = THEMES[0];
    themeWipe(t.colors, function () { applyTheme(id, save, true); });
  }

   


  function syncThemeBanner(id) {
    var sec = $('themeBannerSec'), img = $('themeBannerImg');
    if (!sec || !img) return;

    function hide() { sec.classList.add('is-hidden'); img.removeAttribute('src'); }

    var t = themeById(id);
    var list = [];
    if (t && t.banner) list.push(t.banner);
    if (THEME_BANNER && THEME_BANNER[id]) list.push(THEME_BANNER[id]);

    
    list.slice().forEach(function (u) {
      if (typeof u !== 'string') return;
      var m = u.match(/^(https?:\/\/[^\/]+)\/(https?:\/\/.+)$/);
      if (m) list.push(m[2]);
    });

    list = list.filter(function (u) { return typeof u === 'string' && u.indexOf('http') === 0; });
    
    list = list.filter(function (u, i) { return list.indexOf(u) === i; });
    if (!list.length) { hide(); return; }

    
    var i = 0;
    img.onerror = function () {
      i++;
      if (i < list.length) { img.src = list[i]; return; }
      console.warn('[横幅] 所有图片地址都加载失败：' + list.join(' , '));
      hide();
    };
    img.onload = function () { console.log('[横幅] 已显示：' + img.src); };
    img.src = list[0];
    sec.classList.remove('is-hidden');
  }

  function syncFestiveDeco(id) {
    var el = $('festiveDeco2');
    if (id === 'ny2027') {
      if (!el) {
        el = document.createElement('div');
        el.id = 'festiveDeco2';
        el.setAttribute('aria-hidden', 'true');
        el.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;' +
          'border-radius:50%;background:transparent;z-index:5;pointer-events:none;';
        document.body.appendChild(el);
      }
    } else if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }
   
  function xconfirm(text, opt) {
    opt = opt || {};
    return new Promise(function (resolve) {
      var modal = $('confirmModal');
      if (!modal) { resolve(window.confirm(text)); return; }
      $('cfTitle').textContent = opt.title || '确认';
      $('cfText').textContent  = text;
      $('cfYes').textContent   = opt.yes || '确定';
      $('cfNo').textContent    = opt.no || '取消';
      var done = false;
      function close(v) {
        if (done) return;
        done = true;
        modal.classList.remove('show');
        $('cfYes').onclick = null;
        $('cfNo').onclick = null;
        modal.onclick = null;
        resolve(v);
      }
      $('cfYes').onclick = function () { close(true); };
      $('cfNo').onclick  = function () { close(false); };
      modal.onclick = function (e) { if (e.target === this) close(false); };
      modal.classList.add('show');
    });
  }

   
  function pickTheme(id) {
    var t = themeById(id);
    if (!themeEnabled(t) && !themeOwned(id)) {
      try { showToast('「' + t.name + '」为限定款，暂未上线', true); } catch (e) {}
      renderThemeList();
      return;
    }
    applyThemeAnimated(id, false);
    xsSet(THEME_KEY, id);
    if (isLogged()) {
       


      api('set_theme', { theme: id }, function (j) {
        if (j && !j.ok) console.warn('[主题] 账号同步跳过：' + (j.message || '未知原因'));
      });
    }
    renderThemeList();
  }

   
  function syncThemeOnLogin(profile) {
    curPoints   = Number(profile && profile.points) || 0;
    ownedThemes = (profile && Array.isArray(profile.themes)) ? profile.themes : [];
    var remote = profile && profile.theme ? profile.theme : '';
    if (remote && remote !== curThemeId) {
      
      var rt = themeById(remote);
      if (!themeAllowed(rt)) {
        console.warn('[主题] 账号主题 ' + remote + ' 未达解锁条件，已回退');
        applyTheme('default', true);
        return;
      }
      applyTheme(remote, true);     
      return;
    }
    if (!remote && curThemeId && curThemeId !== 'default') {
      api('set_theme', { theme: curThemeId }, function () {});
    }
  }
  function isLogged() {
    var t = xsGet(TOKEN_KEY, '');
    return !!t;
  }
   
  function renderThemeList() {
    var box = $('themeList');
    if (!box) return;
    box.innerHTML = '';
    THEMES.forEach(function (t) {
      
      if (!themeVisible(t)) return;
      var off = !themeEnabled(t);
      var d = document.createElement('div');
      d.className = 'theme-item' + (t.id === curThemeId ? ' on' : '') + (off ? ' off-shelf' : '');
      var sw = (t.colors || []).map(function (c) {
        return '<i style="background:' + c + '"></i>';
      }).join('');
      d.innerHTML = '<div class="ti-n">' + esc(t.name) + '</div>' +
                    '<div class="ti-d">' + esc(t.desc) + '</div>' +
                    '<div class="theme-swatch">' + sw + '</div>' +
                    (off ? '<div class="ti-off">限定 · 暂未上线</div>' : '');
      d.onclick = function () { pickTheme(t.id); };
      box.appendChild(d);
    });
    
    var f = $('sideFoot');
    if (f) f.textContent = isLogged()
      ? '已登录：主题会保存到账号，换设备也不丢'
      : '未登录：主题仅保存在本机浏览器';
  }


   
  var COLOR_KEY = 'xfan_color';
  var SOLID_PROPS = ['background', 'background-image', '--text', '--text-dim',
    '--glass-bg', '--glass-border', '--accent', '--accent-hover', '--glass-shadow',
    '--solid-btn-bg', '--solid-btn-hover', '--solid-btn-text', '--solid-btn-border'];
  function colorById(id) {
    for (var i = 0; i < SOLID_COLORS.length; i++) if (SOLID_COLORS[i].id === id) return SOLID_COLORS[i];
    return colorByIdRaw(COLOR_DEFAULT);
  }
  function colorByIdRaw(id) {
    for (var i = 0; i < SOLID_COLORS.length; i++) if (SOLID_COLORS[i].id === id) return SOLID_COLORS[i];
    return SOLID_COLORS[0];
  }
   


  function solidIsDarkText(hex) {
    var c = String(hex || '').replace('#', '');
    if (c.length === 3) c = c[0]+c[0]+c[1]+c[1]+c[2]+c[2];
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return false;
    var r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16);
    function lin(v) { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }
    return (0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b)) > 0.20;
  }
   
  function solidShade(hex, f) {
    var c = String(hex || '').replace('#', '');
    if (c.length === 3) c = c[0]+c[0]+c[1]+c[1]+c[2]+c[2];
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return '#12604f';
    function ch(v) {
      var n = f < 1 ? v * f : v + (255 - v) * (f - 1);
      return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    }
    return '#' + ch(parseInt(c.slice(0,2),16)) + ch(parseInt(c.slice(2,4),16)) + ch(parseInt(c.slice(4,6),16));
  }
  function clearSolidInline() {
    document.documentElement.classList.remove('solid-on');
    SOLID_PROPS.forEach(function (p) { document.body.style.removeProperty(p); });
    renderColorList();
  }
  function applySolidColor(hex, persist, id) {
    var b = document.body, dark = solidIsDarkText(hex);
    document.documentElement.classList.add('solid-on');
    b.style.setProperty('background', hex, 'important');
    b.style.setProperty('background-image', 'none', 'important');
    b.style.setProperty('--text', dark ? '#0d1b17' : '#ffffff', 'important');
    b.style.setProperty('--text-dim', dark ? 'rgba(13,27,23,.78)' : 'rgba(255,255,255,.88)', 'important');
    b.style.setProperty('--glass-bg', dark ? 'rgba(255,255,255,.30)' : 'rgba(0,0,0,.18)', 'important');
    b.style.setProperty('--glass-border', dark ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.55)', 'important');
     

    var accent = dark ? solidShade(hex, 0.58) : solidShade(hex, 1.45);
    var accentHover = dark ? solidShade(hex, 0.46) : solidShade(hex, 1.70);
    var btnText = dark ? '#ffffff' : '#101c17';
    var btnBorder = dark ? solidShade(hex, 0.40) : solidShade(hex, 1.85);
    b.style.setProperty('--accent', accent, 'important');
    b.style.setProperty('--accent-hover', accentHover, 'important');
    b.style.setProperty('--solid-btn-bg', accent, 'important');
    b.style.setProperty('--solid-btn-hover', accentHover, 'important');
    b.style.setProperty('--solid-btn-text', btnText, 'important');
    b.style.setProperty('--solid-btn-border', btnBorder, 'important');
    b.style.setProperty('--glass-shadow', dark ? '0 6px 18px rgba(0,0,0,.12)' : '0 6px 18px rgba(0,0,0,.22)', 'important');
    if (id && persist !== false) xsSet(COLOR_KEY, id);
    renderColorList();
  }
  function pickSolidColor(id) {
    var c = colorById(id);
    if (curThemeId !== 'default') applyTheme('default', false);
    applySolidColor(c.hex, true, id);
    xsSet(THEME_KEY, 'default');
    if (isLogged()) api('set_theme', { theme: 'default' }, function () {});
    try { showToast('背景已切换为「' + c.name + '」'); } catch (e) {}
  }
  function renderColorList() {
    var box = $('colorList');
    if (!box) return;
    var cur = xsGet(COLOR_KEY, COLOR_DEFAULT);
    box.innerHTML = '';
    SOLID_COLORS.forEach(function (c) {
      var d = document.createElement('div');
      d.className = 'color-cell';
      d.innerHTML = '<div class="color-dot' + (c.id === cur ? ' on' : '') +
                    '" style="background:' + c.hex + '"></div>' +
                    '<div class="color-name">' + esc(c.name) + '</div>';
      d.onclick = function () { pickSolidColor(c.id); };
      box.appendChild(d);
    });
  }

   
  function shuffleArr(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }
   
  var MARQUEE_RESUME_MS = 3000;   
  var mqRaf = 0, mqPaused = false, mqList = [], mqIdx = 0, mqPrevOverflow = '';

  function renderShowcase() {
    var box = $('showcase'), top = $('trackTop'), bot = $('trackBottom');
    if (!box || !top || !bot) return;
    var pool = [];
     

    try {
      pool = (typeof SHOWCASE_IMGS !== 'undefined' && SHOWCASE_IMGS && SHOWCASE_IMGS.length)
        ? SHOWCASE_IMGS.slice() : [];
    } catch (e) { pool = []; }
    if (pool.length < 2) { box.classList.add('is-hidden'); return; }
    shuffleArr(pool);
    var half = Math.floor(pool.length / 2);
    var a = shuffleArr(pool.slice(0, half)), b = shuffleArr(pool.slice(half));
    function fill(el, list) {
      var h = '';
      for (var k = 0; k < 2; k++) list.forEach(function (u) {
         
        h += '<img src="' + esc(u) + '" alt="服务器展示" loading="eager" ' +
             'decoding="async" fetchpriority="low" draggable="false" ' +
             'onerror="this.style.visibility=\'hidden\'">';
      });
      el.innerHTML = h;
       
      var imgs = el.querySelectorAll('img');
      var warm = function () {
        Array.prototype.forEach.call(imgs, function (im) {
          try { if (im.decode) im.decode().catch(function () {}); } catch (e) {}
        });
      };
      if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1600 });
      else setTimeout(warm, 800);
    }
    fill(top, a); fill(bot, b);
    var sp = 32;
    try { if (typeof SHOWCASE_SPEED !== 'undefined' && Number(SHOWCASE_SPEED) > 0) sp = Number(SHOWCASE_SPEED); } catch (e) {}
    box.classList.remove('is-hidden');
    startMarquee([
      { el: top, dir: 1 },     
      { el: bot, dir: -1 }     
    ], sp, a.concat(b));       
  }

   
  function bindPreview() {
    var box = $('imgPreview');
    if (!box || box.dataset.ipBound) return;
    box.dataset.ipBound = '1';
    box.addEventListener('click', function (e) { if (e.target === box) closePreview(); });
    var c = $('ipClose'); if (c) c.addEventListener('click', closePreview);
    var p = $('ipPrev'), n = $('ipNext');
    if (p) p.addEventListener('click', function (e) { e.stopPropagation(); stepPreview(-1); });
    if (n) n.addEventListener('click', function (e) { e.stopPropagation(); stepPreview(1); });
    document.addEventListener('keydown', function (e) {
      if (box.hidden) return;
      if (e.key === 'Escape') closePreview();
      else if (e.key === 'ArrowLeft') stepPreview(-1);
      else if (e.key === 'ArrowRight') stepPreview(1);
    });
     
    var sx = 0, sy = 0;
    box.addEventListener('touchstart', function (e) {
      if (e.touches.length) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
    }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (!e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) stepPreview(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  function showPreview() {
    var img = $('ipImg'), cnt = $('ipCount'), tip = $('ipTip');
    if (!img || !mqList.length) return;
    img.style.visibility = 'visible';
    img.onerror = function () { if (tip) tip.textContent = '图片加载失败，可长按另存为查看'; };
    img.src = mqList[mqIdx];
    if (tip) tip.textContent = '';
    if (cnt) cnt.textContent = (mqIdx + 1) + ' / ' + mqList.length;
    var p = $('ipPrev'), n = $('ipNext'), v = mqList.length > 1 ? 'visible' : 'hidden';
    if (p) p.style.visibility = v;
    if (n) n.style.visibility = v;
  }
  function stepPreview(d) {
    if (mqList.length < 2) return;
    mqIdx = (mqIdx + d + mqList.length) % mqList.length;
    showPreview();
  }
  function openPreview(src) {
    var box = $('imgPreview');
    if (!box || !src) return;
    var i = mqList.indexOf(src);
    if (i < 0) { mqList = [src]; i = 0; }   
    mqIdx = i;
    mqPaused = true;                         
    mqPrevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.hidden = false;
    showPreview();
  }
  function closePreview() {
    var box = $('imgPreview');
    if (!box) return;
    box.hidden = true;
    document.body.style.overflow = mqPrevOverflow;
    mqPaused = false;
    var img = $('ipImg');
    if (img) { img.onerror = null; img.removeAttribute('src'); }   
  }

  function startMarquee(tracks, seconds, previewList) {
     
    if (mqRaf) { try { cancelAnimationFrame(mqRaf); } catch (e) {} mqRaf = 0; }
    mqList = previewList || [];
    mqPaused = false;
    bindPreview();
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    var now = function () {
      return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    };

    tracks.forEach(function (t) {
      t.offset = 0; t.half = 0; t.vel = 0; t.dragging = false;
      t.resumeAt = 0; t.lastX = 0; t.downX = 0; t.moved = false;
      t.suppressClickUntil = 0; t.baseOffset = 0; t.baseTs = 0;
      t.wasRun = false; t.lastWritten = null;
      t.el.style.animation = 'none';   
      var host = t.el.parentNode;
      if (!host) return;
      host.style.touchAction = 'pan-y';
      if (host.__mqClean) host.__mqClean();      
      var bound = [];
      function on(target, k, fn, opt) { target.addEventListener(k, fn, opt); bound.push([target, k, fn, opt]); }
      host.__mqClean = function () {
        bound.forEach(function (h) { h[0].removeEventListener(h[1], h[2], h[3]); });
        bound = [];
      };

      function px(e) {
        if (e.clientX !== undefined) return e.clientX;
        if (e.touches && e.touches.length) return e.touches[0].clientX;
        if (e.changedTouches && e.changedTouches.length) return e.changedTouches[0].clientX;
        return null;
      }
      function down(e) {
        var x = px(e);
        if (x === null || (e.button !== undefined && e.button !== 0)) return;
        t.dragging = true; t.lastX = x; t.downX = x; t.moved = false;
        t.resumeAt = Infinity;
        host.classList.add('dragging');
        try { host.setPointerCapture(e.pointerId); } catch (er) {}
      }
      function move(e) {
        if (!t.dragging || !t.half) return;
        var x = px(e);
        if (x === null) return;
        var dx = x - t.lastX;
        t.lastX = x;
        if (Math.abs(x - t.downX) > 6) t.moved = true;   
        var h = t.half;
         

        t.offset = ((t.offset + t.dir * dx) % h + h) % h;
        var vx = t.dir === 1 ? -(h - t.offset) : -t.offset;
        t.el.style.transform = 'translate3d(' + vx.toFixed(1) + 'px,0,0)';
        t.lastWritten = vx;
         
      }
      function end(e) {
        if (!t.dragging) return;
        t.dragging = false;
        host.classList.remove('dragging');
        t.resumeAt = now() + MARQUEE_RESUME_MS;     
        if (t.moved) t.suppressClickUntil = now() + 300;  
        try { host.releasePointerCapture(e.pointerId); } catch (er) {}
      }
       
      on(host, 'click', function (e) {
        if (t.moved || now() < (t.suppressClickUntil || 0)) return;
        var n = e.target;
        while (n && n !== host && (!n.tagName || n.tagName !== 'IMG')) n = n.parentNode;
        if (!n || !n.tagName || n.tagName !== 'IMG') return;
        var src = n.getAttribute('src');
        if (src) openPreview(src);
      });

       
      if (typeof window !== 'undefined' && window.PointerEvent) {
        on(host, 'pointerdown', down);
        on(host, 'pointermove', move);
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { on(host, k, end); });
      } else {
        on(host, 'touchstart', down, { passive: true });
        on(host, 'touchmove', move, { passive: true });
        ['touchend', 'touchcancel'].forEach(function (k) { on(host, k, end); });
        on(host, 'mousedown', down);
        on(window, 'mousemove', move);
        on(window, 'mouseup', end);
      }
    });

    function measure() {
      tracks.forEach(function (t) {
        var w = t.el.scrollWidth / 2;
        if (!w && t.el.children.length) w = t.el.children.length * 212 / 2;
        if (w > 0 && w !== t.half) {
          t.half = w;
          t.vel = w / (seconds * 1000);
           
          t.offset = 0; t.baseOffset = 0; t.baseTs = now();
          t.wasRun = false; t.lastWritten = null;
        }
      });
    }
    measure();
    window.addEventListener('load', measure);
    window.addEventListener('resize', measure, { passive: true });

     


    function frame(ts) {
      mqRaf = requestAnimationFrame(frame);
      var active = !mqPaused && !window.__xfanScrolling && !reduce;
      tracks.forEach(function (t) {
        if (!t.half) return;
        var run = active && !t.dragging && ts >= t.resumeAt;
        if (run !== t.wasRun) {           
          t.baseOffset = t.offset; t.baseTs = ts; t.wasRun = run;
        }
        if (run) t.offset = (t.baseOffset + (ts - t.baseTs) * t.vel) % t.half;
        var x = t.dir === 1 ? -(t.half - t.offset) : -t.offset;
        var prev = t.lastWritten;
        if (prev === null || Math.abs(x - prev) >= 0.9) {   
          t.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
          t.lastWritten = x;
        }
      });
    }
    mqRaf = requestAnimationFrame(frame);
  }

   
   

  function pauseBg(on) {
     
    try {
      document.body.classList.toggle('anim-pause', !!on);
      document.documentElement.classList.toggle('anim-pause', !!on);
    } catch (e) {}
  }
   
  function initAnimPause() {
    function sync() {
      var open = !!document.querySelector('.xmodal.show, .sidebar.show, .side-mask.show');
      pauseBg(open);
    }
    sync();
    if (typeof MutationObserver !== 'function') return;
    try {
      var mo = new MutationObserver(sync);
      Array.prototype.forEach.call(
        document.querySelectorAll('.xmodal, .sidebar, .side-mask'),
        function (t) { mo.observe(t, { attributes: true, attributeFilter: ['class'] }); }
      );
    } catch (e) {}
  }
  function openSide() {
    var s = $('sidebar'), m = $('sideMask');
    if (s) s.classList.add('show');
    if (m) m.classList.add('show');
    pauseBg(true);
    renderThemeList();
  }
  function closeSide() {
    var s = $('sidebar'), m = $('sideMask');
    if (s) s.classList.remove('show');
    if (m) m.classList.remove('show');
    pauseBg(false);
  }
  function initSidebar() {
    var btn = $('themeSwitch');
    if (btn) btn.onclick = openSide;
    var c = $('sideClose');
    if (c) c.onclick = closeSide;
    var m = $('sideMask');
    if (m) m.onclick = closeSide;
    
    Array.prototype.forEach.call(document.querySelectorAll('.mode-opt'), function (o) {
      o.onclick = function () {
        var mode = o.dataset.mode;
        document.body.setAttribute('data-theme', mode);
        try { localStorage.setItem('theme', mode); } catch (e) {}
        if (typeof updateModeButtons === 'function') updateModeButtons();
        if (document.getElementById('page-monitor') &&
            document.getElementById('page-monitor').classList.contains('active')) {
          if (typeof redrawAllCharts === 'function') redrawAllCharts();
        }
      };
    });
    if (typeof updateModeButtons === 'function') updateModeButtons();
  }
  function updateModeButtons() {
    var cur = document.body.getAttribute('data-theme');
    Array.prototype.forEach.call(document.querySelectorAll('.mode-opt'), function (o) {
      o.classList.toggle('on', o.dataset.mode === cur);
    });
  }

     
   
  function scrollTabIntoView(p) {
    var tab = document.querySelector('.nav-tab[data-page="' + p + '"]');
    var bar = document.getElementById('navScroll') || document.querySelector('.topbar');
    if (!tab || !bar) return;
    if (bar.scrollWidth <= bar.clientWidth + 2) return;   
    var left = tab.offsetLeft - bar.offsetLeft;
    var target = left - (bar.clientWidth - tab.offsetWidth) / 2;
    try { bar.scrollTo({ left: target, behavior: 'smooth' }); }
    catch (e) { bar.scrollLeft = target; }
  }
  function switchPage(p) {
    if (p === 'feedback' && isLogin()) showToast(FEEDBACK_TIP);
    Array.prototype.forEach.call(document.querySelectorAll('.nav-tab'), function (t) {
      t.classList.toggle('active', t.dataset.page === p);
    });
    scrollTabIntoView(p);
    var target = null;
    Array.prototype.forEach.call(document.querySelectorAll('.page'), function (x) {
      var on = (x.id === 'page-' + p);
      x.classList.toggle('active', on);
      if (on) target = x;
    });
    
    if (target) {
      Array.prototype.forEach.call(target.children, function (el) {
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = '';
      });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (p === 'monitor') setTimeout(function () { if (typeof redrawAllCharts === 'function') redrawAllCharts(); }, 50);
    if (p === 'me') refreshMe();
    if (p === 'feedback') refreshFeedback();
  }
  function initTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('.nav-tab'), function (tab) {
      if (tab.id === 'navUser') {
        tab.onclick = function () { if (isLogin()) switchPage('me'); else openLogin(); };
        return;
      }
      tab.onclick = function () {
        var p = tab.dataset.page;
        if ((p === 'feedback' || p === 'me') && !isLogin()) {
          openLogin();
          toast($('lgMsg'), '游客模式只能浏览首页 / 监控 / 更多，登录后可用', false);
          return;
        }
        switchPage(p);
      };
    });
  }

     
  function initMore() {
    var box = $('linkGrid');
    if (!box) return;
    var html = '';
    MORE_LINKS.forEach(function (l) {
      
      html += '<a class="link-item link-item-text liquid-glass" href="' + esc(l.url) + '" target="_blank" rel="noopener">' +
                '<span class="link-name">' + esc(l.name) + '</span>' +
              '</a>';
    });
    box.innerHTML = html;
  }

     
  function initFaq() {
    var box = $('faqList');
    if (!box) return;
    fetch(FAQ_URL, { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var items = Array.isArray(j) ? j : (j && j.items ? j.items : []);
        if (!items.length) { box.innerHTML = '<div class="faq-empty">暂无内容（检查 faq.json）</div>'; return; }
        var html = '';
        items.forEach(function (it) {
          var q = it.q || it.title || '未命名';
          var a = it.a || it.content || '';
          html += '<div class="faq-item">' +
                    '<div class="faq-q"><span>' + esc(q) + '</span><i class="faq-arrow">▾</i></div>' +
                    '<div class="faq-a">' + esc(a).replace(/\n/g, '<br>') + '</div>' +
                  '</div>';
        });
        box.innerHTML = html;
        Array.prototype.forEach.call(box.querySelectorAll('.faq-item'), function (item) {
          item.querySelector('.faq-q').onclick = function () { item.classList.toggle('open'); };
        });
      })
      .catch(function () { box.innerHTML = '<div class="faq-empty">说明加载失败（faq.json 不可读）</div>'; });
  }

     
  function fbItemHtml(r) {
    var state = '', cls = '';
    if (r.see && r.say) { state = '已回复'; cls = 'st-ok'; }
    else if (r.see) { state = '已读 · 等待回复'; cls = 'st-read'; }
    else { state = '未读'; cls = 'st-new'; }
    var reply = r.say ? '<div class="fb-reply">管理员回复：' + esc(r.say) + '</div>' : '';
    return '<div class="fb-card">' +
           '<div class="fb-top"><span class="fb-type">' + esc(r.type) + '</span>' +
           (r.event_date ? '<span class="fb-type">' + esc(r.event_date) + '</span>' : '') +
           '<span class="fb-state ' + cls + '">' + state + '</span>' +
           '<span class="fb-time">' + esc(r.time) + '</span></div>' +
           '<div class="fb-content">' + esc(r.content).replace(/\n/g, '<br>') + '</div>' + reply +
           '</div>';
  }
  function renderFbList(elId, list) {
    var el = $(elId);
    if (!el) return;
    if (!list || !list.length) { el.innerHTML = '<div class="hint">暂无记录</div>'; return; }
    var html = '';
    list.forEach(function (r) { html += fbItemHtml(r); });
    el.innerHTML = html;
  }
  function refreshFeedback() {
    if (!isLogin()) return;
    api('feedback_mine', {}, function (j) { renderFbList('fbMineList', j.ok ? j.list : []); });
  }
  function initFeedback() {
    var c = $('fbContent'), cnt = $('fbCount');
    if (c && cnt) c.oninput = function () { cnt.textContent = c.value.length + ' / 5000'; };
    $('fbSubmit').onclick = function () {
      if (!isLogin()) { openLogin(); return; }
      var content = c.value.trim();
      if (!content) return toast($('fbMsg'), '请填写反馈正文', false);
      toast($('fbMsg'), '提交中…', true);
      var fd = $('fbDate');
      api('feedback_add', {
        type: $('fbType').value,
        event_date: fd ? fd.value : '',
        content: content
      }, function (j) {
        if (!j.ok) return toast($('fbMsg'), j.message, false);
        toast($('fbMsg'), '提交成功，感谢你的反馈！', true);
        c.value = ''; cnt.textContent = '0 / 5000';
        if (fd) fd.value = '';
        refreshFeedback();
      });
    };
    var lb = $('fbLockLogin');
    if (lb) lb.onclick = openLogin;
  }

     
  function refreshMe() {
    if (!isLogin()) return;
    api('me', {}, function (j) {
      if (!j.ok) { toast($('meMsg'), j.message, false); return; }
      var p = j.profile;
      curPoints = Number(p.points) || 0;
      ownedThemes = Array.isArray(p.themes) ? p.themes : [];
      $('meName').textContent = p.user || '--';
      $('meEmail').textContent = p.email || '无';
      var isAuth = p.auth_from === 'authlogin';
      if ($('meAuthFrom')) {
        $('meAuthFrom').textContent = isAuth ? 'Auth Login' : '本站账号';
        $('meAuthFrom').className = isAuth ? 'auth-tag' : '';
      }
      if ($('meAuthTip')) $('meAuthTip').style.display = isAuth ? '' : 'none';
      $('mePoints').textContent = p.points || 0;
      if ($('meAvatar')) $('meAvatar').textContent = (p.user || '?').slice(0, 1).toUpperCase();

      
      var hasMail = !!(p.email && p.email !== '');
      if ($('meMailBlock')) $('meMailBlock').style.display = hasMail ? 'none' : '';
      if ($('meMailLocked')) $('meMailLocked').style.display = hasMail ? '' : 'none';
      var canRename = !p.name_at || p.rename_in <= 0;
      $('meRename').disabled = !canRename;
      $('meRenameHint').textContent = canRename ? '用户名每 7 天只能修改一次（当前可修改）'
        : '改名冷却中，还需 ' + Math.ceil(p.rename_in / 86400) + ' 天';
      
      var canPwd = p.can_pwd !== false && (!p.pwd_at || p.pwd_in <= 0);
      if ($('meChPwd')) $('meChPwd').disabled = !canPwd;
      if ($('mePwdHint')) $('mePwdHint').textContent = canPwd
        ? '密码每 30 天只能修改一次（当前可修改）'
        : '改密码冷却中，还需 ' + Math.ceil((p.pwd_in || 0) / 86400) + ' 天';
      
      var signedToday = String(p.last_sign || '').slice(0, 10) === todayStr();
      $('meSign').disabled = signedToday;
      $('meSignHint').textContent = signedToday ? '今天已签到，明天再来（+10~100 积分）'
        : '今日未签到，可获得 10~100 随机积分';
    });
    api('feedback_mine', {}, function (j) { renderFbList('meFbList', j.ok ? j.list : []); });
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function initMe() {
     
    var foldTitle = $('meProfileFold'), foldBody = $('meProfileBody');
    if (foldTitle && foldBody) {
      foldTitle.onclick = function () {
        var open = foldBody.classList.toggle('open');
        foldTitle.classList.toggle('open', open);
      };
    }
     
    $('meChPwd').onclick = function () {
      var oldP = $('meOldPwd').value;
      var newP = $('meNewPwd').value;
      if (!oldP) return toast($('meMsg'), '请先填写当前密码', false);
      if (newP.length < 6) return toast($('meMsg'), '新密码至少 6 位', false);
      btnLoading(this, true);
      var btn = this;
      api('change_pwd', { oldpwd: oldP, newpwd: newP }, function (j) {
        btnLoading(btn, false);
        if (!j.ok) return toast($('meMsg'), j.message, false);
        $('meOldPwd').value = '';
        $('meNewPwd').value = '';
        toast($('meMsg'), '密码已修改，请牢记新密码', true);
        refreshMe();
      });
    };
    $('meRename').onclick = function () {
      var n = $('meNewName').value.trim();
      if (n.length < 3) return toast($('meMsg'), '用户名至少 3 个字符', false);
      api('rename', { name: n }, function (j) {
        if (!j.ok) return toast($('meMsg'), j.message, false);
        toast($('meMsg'), '用户名已更新', true);
        setLoginLabel(j.profile.user);
        refreshMe();
      });
    };
     
    $('meSendCode').onclick = function () {
      var btn = this;
      if (btn.dataset.cool && Number(btn.dataset.cool) > Date.now()) return;
      var e = $('meMailInput').value.trim();
      if (!e) return toast($('meMsg'), '请先填写邮箱', false);
      btnLoading(btn, true);
      api('send_code', { email: e }, function (j) {
        btnLoading(btn, false);
        if (!j.ok) return toast($('meMsg'), j.message, false);
        if (j.duplicate) {
          
          okMsg($('meMsg'), '验证码已发送到 ' + e + '，请查收（高峰期邮件会迟送达）');
          startCoolDown(btn, 60);
        } else if (j.sent) {
          okMsg($('meMsg'), '验证码已发送到 ' + e + '，请查收（10 分钟内有效）');
          showToast('验证码已发送，高峰期可能会迟送达');
          startCoolDown(btn, 60);          
        } else {
          toast($('meMsg'), '邮件发送失败（' + (j.reason || '未知原因') + '）' + (j.code ? '，当前验证码：' + j.code : ''), false);
        }
      });
    };
    $('meBindMail').onclick = function () {
      var e = $('meMailInput').value.trim(), c = $('meCodeInput').value.trim();
      if (!e || !c) return toast($('meMsg'), '请填写邮箱和验证码', false);
      var btn = this;
      btnLoading(btn, true);
      api('bind_email', { email: e, code: c }, function (j) {
        btnLoading(btn, false);
        if (!j.ok) return toast($('meMsg'), j.message, false);
        okMsg($('meMsg'), '邮箱绑定成功，之后不可自行修改');
        showToast('邮箱绑定成功');
        $('meCodeInput').value = '';
        refreshMe();                        
      });
    };
    $('meSign').onclick = function () {
      var btn = this;
      if (btn.classList.contains('is-busy')) return;
      
      btn.classList.add('is-busy');
      toast($('meMsg'), '正在签到…', true);
      api('sign', {}, function (j) {
        btn.classList.remove('is-busy');
        if (!j) return toast($('meMsg'), '签到失败：服务器没有响应，请稍后再试', false);
         
        if (!j.ok && j.__maybeDone) return settleSign(btn);
        if (!j.ok) {
          $('meSign').disabled = false;
           
          if (/已经签到|签到过/.test(j.message || '')) {
            toast($('meMsg'), j.message, true);
            $('meSign').disabled = true;
            $('meSignHint').textContent = '今天已签到，明天再来（+10~100 积分）';
            refreshMe();
            return;
          }
          return toast($('meMsg'), j.message, false);
        }
        toast($('meMsg'), '签到成功，获得 ' + j.gain + ' 积分！', true);
        $('mePoints').textContent = j.profile.points;
        $('meSign').disabled = true;
        $('meSignHint').textContent = '今天已签到，明天再来（+10~100 积分）';
      });
    };
     

    function settleSign(btn) {
      toast($('meMsg'), '没等到回应，正在确认是否已签到…', true);
      api('me', {}, function (r) {
        if (!r || !r.ok) {
          
          $('meSign').disabled = false;
          return toast($('meMsg'), '无法确认签到结果，请稍后再试', false);
        }
        var p = r.profile;
        var signed = String(p.last_sign || '').slice(0, 10) === todayStr();
        $('mePoints').textContent = p.points || 0;
        curPoints = Number(p.points) || 0;
        if (signed) {
          $('meSign').disabled = true;
          $('meSignHint').textContent = '今天已签到，明天再来（+10~100 积分）';
          toast($('meMsg'), '签到成功！积分已到账（当前 ' + (p.points || 0) + ' 分）', true);
        } else {
          $('meSign').disabled = false;
          toast($('meMsg'), '确认过了，这次没有签到成功，可以再试一次', false);
        }
      });
    }

    $('meLogout').onclick = function () {
      api('logout', {}, function () { afterLogout(); });
    };
  }

     
  function initMisc() {
    var img = $('introImg');
    if (img) {
      if (!INTRO_IMG_URL) { img.style.display = 'none'; }
      else {
        img.src = INTRO_IMG_URL;
        img.onerror = function () { this.style.display = 'none'; };
      }
    }
    var bug = document.querySelector('.bug-btn');
    if (bug) bug.onclick = function (e) {
      e.preventDefault();
      if (!isLogin()) { openLogin(); toast($('lgMsg'), '登录后即可提交反馈 / 申诉', false); return; }
      switchPage('feedback');
    };
  }

     
  window.addEventListener('resize', function () { if (!isLogin()) setLoginLabel(''); });

  function boot() {
    
    ensureApi(function (ok, base) {
      if (ok) {
        console.log('[接口] 预热完成，可用地址：' + base);
        pingApi();   
      } else {
        console.warn('[接口] 预热失败，将在实际操作前重新探测');
      }
    });
    initNotice();
    initLogin();
    initAuthLogin();   
    initSidebar();     
    initAnimPause();   
    applyTheme(xsGet(THEME_KEY, 'default'), false);   
    renderColorList();
    renderShowcase();
    initApiStatus();
    initTabs();      
    initMore();
    initFaq();
    initFeedback();
    initMe();
    initSurvey();
    initMisc();

    if (isLogin()) {
      var el = $('navUser');
      if (el) el.classList.add('is-me');
      $('fbLockTip').style.display = 'none';
      $('fbBody').style.display = '';
      refreshMe();
      refreshFeedback();
      api('me', {}, function (j) {
        if (j.ok) {
          setLoginLabel(j.profile.user);
          
          syncThemeOnLogin(j.profile);
        } else afterLogout();
      });
    } else {
      $('fbLockTip').style.display = '';
      $('fbBody').style.display = 'none';
      setLoginLabel('');
    }
    switchPage('home');   
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
