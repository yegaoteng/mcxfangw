export async function onRequestPost({ request, env }) {
  try {
    if (!env.DB) return new Response("INGEST_ERR: D1 binding 'DB' missing", { status: 500 });

    let d = {};
    try { d = await request.json(); } catch {}
    const src = (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};

    // 仅剔除凭据，其余全量入库（含 deaths / startup_timestamp）
    const { plugin_token, ...safe } = src;
    const row = { ...safe, t: Date.now() };

    await env.DB.prepare(
      "INSERT INTO status (id, data) VALUES (1, ?) " +
      "ON CONFLICT(id) DO UPDATE SET data = excluded.data"
    ).bind(JSON.stringify(row)).run();

    return new Response(JSON.stringify({ ok: true, in_game_alerts: [] }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (e) {
    return new Response('INGEST_ERR: ' + (e?.message || String(e)), {
      status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
