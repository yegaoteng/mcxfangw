/* 心跳读取 */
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
