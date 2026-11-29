// Pintu masuk Worker: meneruskan koneksi ke Lobby (antrian) atau MatchRoom (pertandingan).
export { Lobby } from './lobby.js';
export { MatchRoom } from './match.js';

function originAllowed(request, env) {
  const list = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) return true;
  return list.includes(request.headers.get('Origin') || '');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({ ok: true });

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
