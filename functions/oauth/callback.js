/* 授权回调 */
const AUTH_ORIGIN = 'https://auth.ffurry.cc.cd';
const SITE_ORIGIN = 'https://mc.xfan.l.cd';
const CLIENT_ID = 'al_02eec4c7d07f41aead9d';

function b64u(x) {
  const u = x instanceof Uint8Array ? x : new Uint8Array(x);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(s) {
  let t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const bin = atob(t);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function timingEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function sign(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return b64u(sig);
}
function cookie(req, name) {
  const raw = req.headers.get('cookie') || '';
  const parts = raw.split(';');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const k = p.indexOf('=');
    if (k > 0 && p.slice(0, k).trim() === name) {
      try { return decodeURIComponent(p.slice(k + 1).trim()); } catch (e) { return ''; }
    }
  }
  return '';
}
function nonce() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return b64u(a);
}
function ticketSecret(env) {
  return env.TICKET_SECRET || env.CLIENT_SECRET || '';
}
function baseList(env) {
  const b = env.OAUTH_BASE || '/oauth';
  const alt = b === '/api/oauth' ? '/oauth' : '/api/oauth';
  return b === alt ? [b] : [b, alt];
}
function str(v) {
  return v === null || v === undefined ? '' : String(v);
}
function first(obj, keys) {
  for (let i = 0; i < keys.length; i++) {
    const v = obj[keys[i]];
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return '';
}
function decodeJwt(tok) {
  try {
    const p = String(tok).split('.');
    if (p.length < 2) return null;
    return JSON.parse(new TextDecoder().decode(unb64u(p[1])));
  } catch (e) { return null; }
}
function pickUser(me) {
  if (!me || typeof me !== 'object') return null;
  const cands = [
    me, me.user, me.data, me.data && me.data.user,
    me.profile, me.result, me.userinfo,
    me.data && me.data.profile, me.user_info,
    decodeJwt(me.id_token), decodeJwt(me.user && me.user.id_token)
  ];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (!c || typeof c !== 'object') continue;
    const id = first(c, ['id', 'sub', 'user_id', 'uid', 'uuid']);
    if (id !== '') return {
      id: id,
      name: first(c, ['name', 'display_name', 'username', 'preferred_username', 'nickname', 'nick']),
      email: first(c, ['email', 'mail', 'email_address']),
      avatar: first(c, ['avatar', 'picture', 'avatar_url', 'profile_image', 'avatarUrl', 'image']),
      ev: c.email_verified ? 1 : 0
    };
  }
  return null;
}
function tokenOf(tokens) {
  if (!tokens || typeof tokens !== 'object') return '';
  const cands = [tokens, tokens.data, tokens.result, tokens.token_data];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (!c || typeof c !== 'object') continue;
    const t = first(c, ['access_token', 'token', 'accessToken']);
    if (t) return String(t);
  }
  return '';
}
function classify(text) {
  const t = String(text).toLowerCase();
  if (t.indexOf('invalid_client') >= 0) return 'token_invalid_client';
  if (t.indexOf('invalid_grant') >= 0 || t.indexOf('redirect_uri') >= 0) return 'token_invalid_grant';
  if (t.indexOf('invalid_request') >= 0 || t.indexOf('code_verifier') >= 0) return 'token_pkce';
  return '';
}
async function fetchText(url, opt) {
  try {
    const r = await fetch(url, opt);
    const t = await r.text();
    return { ok: r.ok, status: r.status, text: t };
  } catch (e) {
    console.warn('[oauth] fetch 异常 ' + url + ' ' + (e && e.message));
    return { ok: false, status: 0, text: '' };
  }
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const site = env.SITE_ORIGIN || SITE_ORIGIN;
  const origin = env.AUTH_ORIGIN || AUTH_ORIGIN;
  const cid = env.CLIENT_ID || CLIENT_ID;
  const tsec = ticketSecret(env);
  const bases = baseList(env);
  const clearCookie = 'al_oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
  const fail = function (code) {
    console.warn('[oauth] 失败 → al_error=' + code);
    return new Response(null, {
      status: 302,
      headers: {
        Location: site + '/?al_error=' + encodeURIComponent(code),
        'Cache-Control': 'no-store',
        'Set-Cookie': clearCookie
      }
    });
  };

  if (url.searchParams.get('error')) return fail(url.searchParams.get('error'));
  if (!env.CLIENT_SECRET || !tsec) return fail('server_config');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return fail('missing_code');

  const st = state.split('.');
  if (st.length !== 2) return fail('state_mismatch');
  let payload = '';
  try { payload = new TextDecoder().decode(unb64u(st[0])); } catch (e) { return fail('state_mismatch'); }
  if (!timingEq(await sign(tsec, payload), st[1])) return fail('state_mismatch');
  let s = null;
  try { s = JSON.parse(payload); } catch (e) { return fail('state_mismatch'); }
  if (!s || !s.exp || !s.n || (Number(s.exp) < Math.floor(Date.now() / 1000))) return fail('expired');

  const ck = cookie(request, 'al_oauth');
  const ckParts = ck.split('.');
  if (!ckParts[0] || !timingEq(ckParts[0], s.n)) return fail('state_mismatch');
  const verifier = ckParts[1] || '';
  if (s.pkce && !verifier) return fail('state_mismatch');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: code,
    client_id: cid,
    client_secret: env.CLIENT_SECRET,
    redirect_uri: site + '/oauth/callback'
  });
  if (s.pkce) body.set('code_verifier', verifier);

  let tokens = null;
  let usedBase = '';
  let lastStatus = 0;
  let hint = '';
  for (let i = 0; i < bases.length; i++) {
    const ep = origin + bases[i] + '/token';
    const r = await fetchText(ep, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
      body: body.toString()
    });
    console.warn('[oauth] token ' + ep + ' HTTP ' + r.status + ' ' + r.text.slice(0, 200));
    lastStatus = r.status;
    if (!r.ok) {
      const h = classify(r.text);
      if (h && !hint) hint = h;
      continue;
    }
    let j = null;
    try { j = JSON.parse(r.text); } catch (e) {
      if (!hint) hint = 'token_bad_json';
      continue;
    }
    const at = tokenOf(j);
    if (!at) {
      if (!hint) hint = 'token_no_access_token';
      continue;
    }
    tokens = j;
    usedBase = bases[i];
    break;
  }
  if (!tokens) {
    if (hint) return fail(hint);
    if (lastStatus === 404 || lastStatus === 0) return fail('token_404');
    return fail('token_http_' + lastStatus);
  }

  const at = tokenOf(tokens);
  let user = pickUser(tokens);
  if (!user) {
    const order = usedBase ? [usedBase].concat(bases.filter(function (b) { return b !== usedBase; })) : bases;
    const uiStatuses = [];
    for (let i = 0; i < order.length; i++) {
      const ep = origin + order[i] + '/userinfo';
      const r = await fetchText(ep, {
        headers: { Authorization: 'Bearer ' + at, 'Accept': 'application/json' }
      });
      console.warn('[oauth] userinfo ' + ep + ' HTTP ' + r.status + ' ' + r.text.slice(0, 200));
      uiStatuses.push(r.status);
      if (!r.ok) continue;
      let j = null;
      try { j = JSON.parse(r.text); } catch (e) { continue; }
      user = pickUser(j);
      if (user) break;
    }
    if (!user) {
      if (uiStatuses.some(function (x) { return x === 401 || x === 403; })) return fail('userinfo_401');
      if (uiStatuses.every(function (x) { return x === 404 || x === 0; })) return fail('userinfo_404');
      return fail('userinfo_no_user');
    }
  }

  const ticketPayload = JSON.stringify({
    uid: str(user.id),
    name: str(user.name),
    email: str(user.email),
    avatar: str(user.avatar),
    ev: user.ev || 0,
    exp: Math.floor(Date.now() / 1000) + 300,
    n: nonce()
  });
  const ticket = b64u(new TextEncoder().encode(ticketPayload)) + '.' + await sign(tsec, ticketPayload);
  console.warn('[oauth] 成功 uid=' + str(user.id) + ' email=' + str(user.email) + ' base=' + usedBase);
  return new Response(null, {
    status: 302,
    headers: {
      Location: site + '/?al_ticket=' + encodeURIComponent(ticket),
      'Cache-Control': 'no-store',
      'Set-Cookie': clearCookie
    }
  });
}
