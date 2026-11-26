export async function onRequestGet({ env }) {
  try {
    const r = await env.DB.prepare(
      "SELECT data FROM status WHERE id = 1"
    ).first("data");
    return new Response(r || "{}", {
      headers: { "Content-Type": "application/json; charset=utf-8",
                 "Cache-Control": "no-store" },
    });
  } catch (e) {
    return new Response("LATEST_ERR: " + (e?.message || String(e)), { status: 500 });
  }
}
