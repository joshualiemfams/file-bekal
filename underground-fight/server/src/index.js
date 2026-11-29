// Pintu masuk Worker: meneruskan koneksi ke Lobby (antrian) atau MatchRoom (pertandingan).
export { Lobby } from './lobby.js';
export { MatchRoom } from './match.js';
export { TournamentRoom } from './tournament.js';
import { schedule, CLASSES } from '../../js/tournament.js';
import { verifyNotification, tournamentOfOrder } from './payments.js';

function originAllowed(request, env) {
  const list = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) return true;
  return list.includes(request.headers.get('Origin') || '');
}

function cors(request, env, res) {
  const origin = request.headers.get('Origin');
  const h = new Headers(res.headers);
  if (origin && originAllowed(request, env)) { h.set('Access-Control-Allow-Origin', origin); h.set('Vary', 'Origin'); }
  h.set('Access-Control-Allow-Headers', 'Content-Type');
  h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  return new Response(res.body, { status: res.status, headers: h, webSocket: res.webSocket });
}

async function tournament(request, env, url) {
  if (request.method === 'OPTIONS') return cors(request, env, new Response(null, { status: 204 }));
  if (!originAllowed(request, env)) return new Response('Origin tidak diizinkan', { status: 403 });
  // id turnamen: jadwal saat ini; mode uji coba boleh memilih id sendiri
  const cls = CLASSES[url.searchParams.get('class')] || CLASSES.kecil;
  let id = schedule(Date.now(), cls).id;
  const asked = url.searchParams.get('id');
  if (asked && env.TOURNAMENT_DEV === '1' && /^[A-Za-z0-9-]{1,40}$/.test(asked)) id = asked;
  // hasil pertandingan hanya boleh dari server sendiri (MatchRoom), bukan dari luar
  if (['/tournament/result', '/tournament/paid'].includes(url.pathname) || url.pathname.startsWith('/tournament/admin')) return new Response('Dilarang', { status: 403 });
  const inner = new URL(url);
  inner.searchParams.set('id', id);
  const res = await env.TOURNAMENT.get(env.TOURNAMENT.idFromName(id)).fetch(new Request(inner, request));
  return res.webSocket ? res : cors(request, env, res);
}

// Notifikasi pembayaran dari Midtrans: tanda tangan dicek dulu, baru diteruskan ke turnamen terkait
async function midtransWebhook(request, env) {
  const n = await request.json().catch(() => null);
  if (!env.MIDTRANS_SERVER_KEY || !(await verifyNotification(env, n))) return new Response('Tanda tangan tidak valid', { status: 401 });
  const tid = tournamentOfOrder(n.order_id);
  if (!tid) return Response.json({ ok: true, ignored: true });
  const stub = env.TOURNAMENT.get(env.TOURNAMENT.idFromName(tid));
  const r = await stub.fetch(`https://tournament/tournament/paid?id=${encodeURIComponent(tid)}`, { method: 'POST', body: JSON.stringify(n) });
  return new Response(await r.text(), { status: r.ok ? 200 : 500, headers: { 'Content-Type': 'application/json' } });
}

// Admin: lihat data turnamen (termasuk tujuan transfer hadiah) & tandai hadiah/refund sudah dikirim.
// Header: Authorization: Bearer <ADMIN_TOKEN>   (npx wrangler secret put ADMIN_TOKEN)
async function admin(request, env, url) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!env.ADMIN_TOKEN || token.length < 16 || token !== env.ADMIN_TOKEN) return new Response('Tidak diizinkan', { status: 401 });
  const id = url.searchParams.get('id') || schedule(Date.now(), CLASSES[url.searchParams.get('class')] || CLASSES.kecil).id;
  if (!/^[A-Za-z0-9-]{1,40}$/.test(id)) return new Response('id tidak valid', { status: 400 });
  const path = url.pathname === '/admin/tournament' ? '/admin/state' : url.pathname === '/admin/mark' ? '/admin/mark' : null;
  if (!path) return new Response('Tidak ditemukan', { status: 404 });
  const stub = env.TOURNAMENT.get(env.TOURNAMENT.idFromName(id));
  return stub.fetch(`https://tournament/tournament${path}?id=${encodeURIComponent(id)}`, { method: request.method, body: request.method === 'POST' ? await request.text() : undefined });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ ok: true });

    if (url.pathname.startsWith('/tournament')) return tournament(request, env, url);
    if (url.pathname === '/payments/midtrans' && request.method === 'POST') return midtransWebhook(request, env);
    if (url.pathname.startsWith('/admin/')) return admin(request, env, url);

    const isWs = request.headers.get('Upgrade') === 'websocket';
    if (!isWs) return new Response('Underground Fight Night server', { status: 200 });
    if (!originAllowed(request, env)) return new Response('Origin tidak diizinkan', { status: 403 });

    if (url.pathname === '/lobby') {
      return env.LOBBY.get(env.LOBBY.idFromName('utama')).fetch(request);
    }
    const m = url.pathname.match(/^\/match\/([A-Za-z0-9-]{8,64})$/);
    if (m) return env.MATCH.get(env.MATCH.idFromName(m[1])).fetch(request);
    return new Response('Tidak ditemukan', { status: 404 });
  },
};
