/* 授权跳转 */
const AUTH_ORIGIN = 'https://auth.ffurry.cc.cd';
const SITE_ORIGIN = 'https://mc.xfan.l.cd';
const CLIENT_ID = 'al_02eec4c7d07f41aead9d';
const SCOPE = 'profile email user';
const TTL = 300;

function b64u(x) {
  const u = x instanceof Uint8Array ? x : new Uint8Array(x);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function rand(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return b64u(a);
}
async function sign(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return b64u(sig);
}
async function challenge(verifier) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64u(new Uint8Array(d));
}
function ticketSecret(env) {
  return env.TICKET_SECRET || env.CLIENT_SECRET || '';
}

export async function onRequestGet({ env }) {
  const site = env.SITE_ORIGIN || SITE_ORIGIN;
  const origin = env.AUTH_ORIGIN || AUTH_ORIGIN;
  const cid = env.CLIENT_ID || CLIENT_ID;
  const base = env.OAUTH_BASE || '/oauth';
  const scope = env.AUTH_SCOPE || SCOPE;
  const pkce = env.AUTH_PKCE === '1' || env.AUTH_PKCE === 'true';
  const rtype = env.AUTH_RESPONSE_TYPE || '';
  const tsec = ticketSecret(env);
  if (!env.CLIENT_SECRET || !tsec) {
    return new Response(null, {
      status: 302,
      headers: { Location: site + '/?al_error=server_config', 'Cache-Control': 'no-store' }
    });
  }

  const n = rand(16);
  const v = pkce ? rand(32) : '';
  const payload = JSON.stringify({
    n: n,
    exp: Math.floor(Date.now() / 1000) + TTL,
    pkce: pkce ? 1 : 0
  });
  const state = b64u(new TextEncoder().encode(payload)) + '.' + await sign(tsec, payload);
  const q = new URLSearchParams({
    client_id: cid,
    redirect_uri: site + '/oauth/callback',
    scope: scope,
    state: state
  });
  if (rtype) q.set('response_type', rtype);
  if (pkce) {
    q.set('code_challenge', await challenge(v));
    q.set('code_challenge_method', 'S256');
  }
  const ck = 'al_oauth=' + n + (v ? '.' + v : '') +
    '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + TTL;
  return new Response(null, {
    status: 302,
    headers: {
      Location: origin + base + '/authorize?' + q.toString(),
      'Cache-Control': 'no-store',
      'Set-Cookie': ck
    }
  });
}
