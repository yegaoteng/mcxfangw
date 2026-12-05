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

async function sign(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return b64u(sig);
}

function nonce() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return b64u(a);
}

export async function onRequestGet({ env }) {
  const site = env.SITE_ORIGIN || SITE_ORIGIN;
  const origin = env.AUTH_ORIGIN || AUTH_ORIGIN;
  const cid = env.CLIENT_ID || CLIENT_ID;
  const secret = env.CLIENT_SECRET || '';
  if (!secret) {
    return new Response(null, {
      status: 302,
      headers: { Location: site + '/?al_error=server_config', 'Cache-Control': 'no-store' }
    });
  }
  const n = nonce();
  const payload = JSON.stringify({ n: n, exp: Math.floor(Date.now() / 1000) + TTL });
  const state = b64u(new TextEncoder().encode(payload)) + '.' + await sign(secret, payload);
  const q = new URLSearchParams({
    client_id: cid,
    redirect_uri: site + '/oauth/callback',
    scope: SCOPE,
    state: state
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: origin + '/oauth/authorize?' + q.toString(),
      'Cache-Control': 'no-store',
      'Set-Cookie': 'al_oauth=' + n + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + TTL
    }
  });
}
