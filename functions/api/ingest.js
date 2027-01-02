/* 心跳写入 */
const SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS status (id INTEGER PRIMARY KEY, data TEXT)`;

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function sumMap(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  let s = 0, hit = 0;
  for (const k of Object.keys(m)) {
    const v = num(m[k]);
    if (v !== null) { s += v; hit++; }
  }
  return hit ? s : null;
}

function mapNums(m) {
  const out = {};
  if (!m || typeof m !== 'object' || Array.isArray(m)) return out;
  for (const k of Object.keys(m)) {
    const v = num(m[k]);
    if (v !== null) out[k] = v;
  }
  return out;
}

export async function onRequestPost({ request, env }) {
  let d;
  try { d = await request.json(); }
  catch { return new Response('bad json', { status: 400 }); }

  if (!d || typeof d !== 'object') return new Response('bad json', { status: 400 });

  const m = d.server_metrics || {};
  const cfg = m.config || {};
  const players = Array.isArray(d.players) ? d.players : [];
  const names = players.map(p => (p && p.name != null) ? String(p.name) : '').filter(Boolean);

  const row = {
    t: Date.now(),
    tps: num(m.tps_5m) ?? num(m.tps_1m) ?? num(m.tps_15m),
    tps1m: num(m.tps_1m),
    tps5m: num(m.tps_5m),
    tps15m: num(m.tps_15m),
    mspt: num(m.mspt),
    msptP95: num(m.mspt_p95),
    msptP99: num(m.mspt_p99),
    mem: num(m.memory_used_mb),
    memMax: num(m.memory_max_mb),
    online: players.length,
    players: names,
    cpu: num(m.cpu_system_percent),
    gc: num(m.gc_pressure_percent),
    entities: sumMap(m.entity_counts),
    chunks: sumMap(m.chunk_counts),
    entityByWorld: mapNums(m.entity_counts),
    chunkByWorld: mapNums(m.chunk_counts),
    playersByWorld: mapNums(m.players_per_world),
    difficulty: cfg.difficulty != null ? String(cfg.difficulty) : null,
    pvp: typeof cfg.pvp === 'boolean' ? cfg.pvp : null,
    gameMode: cfg.default_game_mode != null ? String(cfg.default_game_mode) : null,
    onlineMode: typeof cfg.online_mode === 'boolean' ? cfg.online_mode : null,
    behindProxy: typeof cfg.behind_proxy === 'boolean' ? cfg.behind_proxy : null,
    deaths: num(d.deaths),
    pvpKills: num(d.pvp_kills),
    sessionCount: Array.isArray(d.sessions) ? d.sessions.length : null,
    startup: d.startup_timestamp != null ? d.startup_timestamp : null,
    schemaVersion: num(d.schema_version),
    token: d.plugin_token != null ? String(d.plugin_token) : null
  };

  const sql = `INSERT INTO status (id, data) VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data`;
  const stmt = env.DB.prepare(sql).bind(JSON.stringify(row));
  try {
    await stmt.run();
  } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await env.DB.prepare(SCHEMA_SQL).run();
    await env.DB.prepare(sql).bind(JSON.stringify(row)).run();
  }

  return Response.json({ ok: true, in_game_alerts: [] }, {
    headers: { 'Access-Control-Allow-Origin': '*' }
  });
}

export async function onRequestGet({ env }) {
  let out = '{}';
  try {
    const r = await env.DB.prepare('SELECT data FROM status WHERE id = 1').first('data');
    if (r) out = r;
  } catch (e) {
    out = '{}';
  }
  return new Response(out, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}
