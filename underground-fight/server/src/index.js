// Pintu masuk Worker: meneruskan koneksi ke Lobby (antrian) atau MatchRoom (pertandingan).
export { Lobby } from './lobby.js';
export { MatchRoom } from './match.js';
export { TournamentRoom } from './tournament.js';
import { schedule } from '../../js/tournament.js';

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
  let id = schedule(Date.now()).id;
  const asked = url.searchParams.get('id');
  if (asked && env.TOURNAMENT_DEV === '1' && /^[A-Za-z0-9-]{1,40}$/.test(asked)) id = asked;
  // hasil pertandingan hanya boleh dari server sendiri (MatchRoom), bukan dari luar
  if (url.pathname === '/tournament/result') return new Response('Dilarang', { status: 403 });
  const inner = new URL(url);
  inner.searchParams.set('id', id);
  const res = await env.TOURNAMENT.get(env.TOURNAMENT.idFromName(id)).fetch(new Request(inner, request));
  return res.webSocket ? res : cors(request, env, res);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ ok: true });

    if (url.pathname.startsWith('/tournament')) return tournament(request, env, url);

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
