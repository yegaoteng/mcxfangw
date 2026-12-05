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

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const site = env.SITE_ORIGIN || SITE_ORIGIN;
  const origin = env.AUTH_ORIGIN || AUTH_ORIGIN;
  const cid = env.CLIENT_ID || CLIENT_ID;
  const base = env.OAUTH_BASE || '/oauth';
  const tsec = ticketSecret(env);
  const clearCookie = 'al_oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
  const fail = function (code) {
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
  try {
    const r = await fetch(origin + base + '/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
      body: body.toString()
    });
    const t = await r.text();
    if (!r.ok) {
      console.warn('[oauth] token HTTP ' + r.status + ' ' + t.slice(0, 200));
      return fail('token_failed');
    }
    tokens = JSON.parse(t);
  } catch (e) {
    console.warn('[oauth] token error ' + (e && e.message));
    return fail('token_failed');
  }
  const at = String(tokens.access_token || tokens.token || '');
  if (!at) return fail('token_failed');

  let me = null;
  try {
    const r = await fetch(origin + base + '/userinfo', {
      headers: { Authorization: 'Bearer ' + at, 'Accept': 'application/json' }
    });
    const t = await r.text();
    if (!r.ok) {
      console.warn('[oauth] userinfo HTTP ' + r.status + ' ' + t.slice(0, 200));
      return fail('userinfo_failed');
    }
    me = JSON.parse(t);
  } catch (e) {
    console.warn('[oauth] userinfo error ' + (e && e.message));
    return fail('userinfo_failed');
  }
  const u = (me && me.user && me.user.id) ? me.user : me;
  if (!u || !u.id) return fail('userinfo_failed');

  const ticketPayload = JSON.stringify({
    uid: String(u.id),
    name: String(u.name || u.display_name || u.username || ''),
    email: String(u.email || ''),
    avatar: String(u.avatar || ''),
    ev: u.email_verified ? 1 : 0,
    exp: Math.floor(Date.now() / 1000) + 300,
    n: nonce()
  });
  const ticket = b64u(new TextEncoder().encode(ticketPayload)) + '.' + await sign(tsec, ticketPayload);
  return new Response(null, {
    status: 302,
    headers: {
      Location: site + '/?al_ticket=' + encodeURIComponent(ticket),
      'Cache-Control': 'no-store',
      'Set-Cookie': clearCookie
    }
  });
}
