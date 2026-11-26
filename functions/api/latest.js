export async function onRequestGet({ env }) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  };
  try {
    if (!env.DB)
      return new Response("LATEST_ERR: D1 binding 'DB' missing", { status: 500, headers });

    const raw = await env.DB.prepare('SELECT data FROM status WHERE id = 1').first('data');
    if (!raw) return new Response('{}', { headers });

    const d = JSON.parse(raw);

    // 只抹掉这几项，其余全量原样公开
    const { plugin_token, plugins, chat_messages, players, sessions, ...rest } = d;
    const out = { ...rest };                                  // deaths / startup_timestamp 在这里
    if (Array.isArray(players))  out.playersOnline = players.length;
    if (Array.isArray(sessions)) out.sessionCount  = sessions.length;
    if (Array.isArray(plugins))  out.pluginCount   = plugins.length; // 彻底不留就删这行

    out.publicFields = {
      deaths: true, startup_timestamp: true,
      hidden: ['plugins', 'chat_messages', 'players', 'sessions', 'plugin_token'],
    };

    return new Response(JSON.stringify(out), { headers });
  } catch (e) {
    return new Response('LATEST_ERR: ' + (e?.message || String(e)), { status: 500, headers });
  }
}
