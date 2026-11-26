export async function onRequestPost({ request, env }) {
  try {
    let d = {};
    try { d = await request.json(); } catch {}

    if (!env.DB)
      return new Response("INGEST_ERR: D1 binding 'DB' missing", { status: 500 });

    const m = d.server_metrics || {};
    const row = {
      t: Date.now(),
      tps: m.tps_5m ?? m.tps_1m ?? m.tps_15m ?? null,
      mspt: m.mspt ?? null,
      mem: m.memory_used_mb ?? null,
      memMax: m.memory_max_mb ?? null,
      online: Array.isArray(d.players) ? d.players.length : 0,
    };

    await env.DB.prepare(
      "INSERT INTO status (id, data) VALUES (1, ?) " +
      "ON CONFLICT(id) DO UPDATE SET data = excluded.data"
    ).bind(JSON.stringify(row)).run();

    // 不用 Response.json，老兼容日期也能跑
    return new Response(JSON.stringify({ ok: true, in_game_alerts: [] }), {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (e) {
    // 关键：把异常吐出来，下次不用猜
    return new Response("INGEST_ERR: " + (e?.message || String(e)), {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
