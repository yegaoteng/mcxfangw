/* 授权自检 */
const AUTH_ORIGIN = 'https://auth.ffurry.cc.cd';
const SITE_ORIGIN = 'https://mc.xfan.l.cd';

function baseList(env) {
  const b = env.OAUTH_BASE || '/oauth';
  const alt = b === '/api/oauth' ? '/oauth' : '/api/oauth';
  return b === alt ? [b] : [b, alt];
}

export async function onRequestGet({ request, env }) {
  const key = env.OAUTH_DIAG || '';
  if (!key) return new Response('Not Found', { status: 404 });
  const q = new URL(request.url).searchParams;
  if (q.get('key') !== key) return new Response('Not Found', { status: 404 });

  const site = env.SITE_ORIGIN || SITE_ORIGIN;
  const origin = env.AUTH_ORIGIN || AUTH_ORIGIN;
  const bases = baseList(env);
  const probes = [];

  for (let i = 0; i < bases.length; i++) {
    const b = bases[i];
    const tokenEp = origin + b + '/token';
    const userEp = origin + b + '/userinfo';
    const out = { base: b, token: null, userinfo: null };
    try {
      const r = await fetch(tokenEp, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
        body: 'grant_type=authorization_code&code=__diag__&client_id=__diag__&redirect_uri=' + encodeURIComponent(site + '/oauth/callback')
      });
      const t = await r.text();
      out.token = { status: r.status, body: t.slice(0, 160), looksHtml: /^\s*</.test(t) };
    } catch (e) {
      out.token = { status: 0, body: String(e && e.message).slice(0, 160) };
    }
    try {
      const r = await fetch(userEp, {
        headers: { Authorization: 'Bearer __diag__', 'Accept': 'application/json' }
      });
      const t = await r.text();
      out.userinfo = { status: r.status, body: t.slice(0, 160), looksHtml: /^\s*</.test(t) };
    } catch (e) {
      out.userinfo = { status: 0, body: String(e && e.message).slice(0, 160) };
    }
    probes.push(out);
  }

  const cfg = {
    callbackUri: site + '/oauth/callback',
    authOrigin: origin,
    oauthBase: env.OAUTH_BASE || '/oauth(默认)',
    candidateBases: bases,
    clientId: env.CLIENT_ID || 'al_02eec4c7d07f41aead9d(默认)',
    clientSecretSet: !!env.CLIENT_SECRET,
    ticketSecretSet: !!(env.TICKET_SECRET || env.CLIENT_SECRET),
    ticketSecretIndependent: !!env.TICKET_SECRET,
    scope: env.AUTH_SCOPE || 'profile email user(默认)',
    responseType: env.AUTH_RESPONSE_TYPE || '(不传)',
    pkce: env.AUTH_PKCE || '(关闭)',
    diagEnabled: true
  };
  const hint = 'token/userinfo 返回 400/401 = 端点存在(用假参数属正常)；404 = 该前缀不存在；body 以 < 开头 = 返回了 HTML 登录页，需带 Accept: application/json。';
  return new Response(JSON.stringify({ config: cfg, probes: probes, hint: hint }, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
