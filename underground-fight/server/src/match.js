// MatchRoom: satu pertandingan online. Server yang menjalankan engine (anti-cheat),
// HP hanya mengirim tombol. Mode Ranked: stats disamakan.
import { DurableObject } from 'cloudflare:workers';
import { Match, FPS, TOURNAMENT_FORMAT } from '../../js/engine.js';
import { buildFighterDef } from '../../js/progress.js';
import { encodeSnapshot, unpackInput } from '../../js/netcode.js';
import { rankDelta, divisionOf } from '../../js/rank.js';
import { recordMatch } from './identity.js';

const JOIN_TIMEOUT_MS = 15000;
const RECONNECT_MS = 10000;

export class MatchRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = null;
    this.sockets = [null, null];
    this.inputs = [0, 0];
    this.match = null;
    this.loop = null;
    this.ended = false;
    this.goneAt = [0, 0];
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/init') {
      const { matchId, players, tournament, joinTimeoutMs } = await request.json();
      this.matchId = matchId;
      this.players = players;
      this.tournament = tournament || null;
      this.createdAt = Date.now();
      // batalkan (atau WO untuk turnamen) bila pemain tidak datang
      this.joinTimer = setTimeout(() => this.cancelIfNotStarted(), joinTimeoutMs || JOIN_TIMEOUT_MS);
      return new Response('ok');
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Perlu WebSocket', { status: 426 });
    if (!this.players) return new Response('Pertandingan tidak ditemukan', { status: 404 });
    const key = url.searchParams.get('key');
    const p = this.players.find((x) => x.key === key);
    if (!p) return new Response('Kunci tidak valid', { status: 403 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const side = p.side;
    if (this.sockets[side]) { try { this.sockets[side].close(1000, 'diganti'); } catch { /* abaikan */ } }
    this.sockets[side] = server;
    this.goneAt[side] = 0;
    server.addEventListener('message', (e) => this.onMessage(side, e.data));
    server.addEventListener('close', () => this.onClose(side, server));
    server.addEventListener('error', () => this.onClose(side, server));

    if (this.match) this.sendStart(side); // menyambung kembali
    else if (this.sockets[0] && this.sockets[1]) this.start();
    return new Response(null, { status: 101, webSocket: client });
  }

  publicPlayers() {
    return this.players.map((p) => ({ ...p.profile, rank: p.rank, division: divisionOf(p.rank).name, verified: p.verified }));
  }

  format() { return this.tournament ? TOURNAMENT_FORMAT : { roundsToWin: 2, roundTime: 60, hpMult: 1 }; }

  sendStart(side) {
    const f = this.format();
    this.send(side, { t: 'start', you: side, players: this.publicPlayers(), mode: this.tournament ? 'tournament' : 'ranked', roundTime: f.roundTime, roundsToWin: f.roundsToWin, hpMult: f.hpMult, fps: FPS });
  }

  start() {
    clearTimeout(this.joinTimer);
    const defs = this.players.map((p) => buildFighterDef({
      name: p.profile.name, style: p.profile.style, stats: {}, look: p.profile.look, build: p.profile.build, level: p.profile.level,
    }));
    this.match = new Match(defs[0], defs[1], this.format());
    this.sendStart(0); this.sendStart(1);
    const step = 1000 / FPS;
    let last = Date.now(), acc = 0;
    this.loop = setInterval(() => {
      const now = Date.now();
      acc += Math.min(250, now - last); last = now;
      while (acc >= step && !this.ended) { this.tick(); acc -= step; }
    }, step);
  }

  tick() {
    const m = this.match;
    // pemain yang terputus terlalu lama dianggap menyerah
    for (const s of [0, 1]) {
      if (this.goneAt[s] && Date.now() - this.goneAt[s] > RECONNECT_MS) return this.finish(1 - s, 'putus');
    }
    m.update([unpackInput(this.inputs[0]), unpackInput(this.inputs[1])]);
    const snap = JSON.stringify(encodeSnapshot(m));
    for (const s of [0, 1]) if (this.sockets[s]) { try { this.sockets[s].send(snap); } catch { /* abaikan */ } }
    if (m.phase === 'matchEnd') this.finish(m.result.winner, 'selesai');
  }

  async finish(winner, how) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.loop);
    // turnamen tidak boleh seri: pemenang = damage total lebih besar, lalu unggulan lebih tinggi (sisi 0)
    if (winner === -1 && this.tournament) {
      const [s0, s1] = this.match.fighters.map((f) => f.stats.damage);
      winner = s1 > s0 ? 1 : 0;
      how = 'damage';
    }
    const [a, b] = this.players;
    const score = winner === -1 ? 0.5 : winner === 0 ? 1 : 0;
    const d0 = rankDelta(a.rank, b.rank, score);
    const d1 = rankDelta(b.rank, a.rank, 1 - score);
    const persisted = await recordMatch(this.env, {
      match_id: this.matchId, p1: a.uid, p2: b.uid, winner, delta1: a.uid ? d0 : 0, delta2: b.uid ? d1 : 0, how,
    });
    const stats = this.match ? this.match.fighters.map((f) => f.stats) : [null, null];
    const msg = { t: 'end', winner, how, delta: [d0, d1], ranks: [a.rank + d0, b.rank + d1], verified: [a.verified, b.verified], persisted, stats };
    this.send(0, msg); this.send(1, msg);
    if (this.tournament) await this.reportToTournament(winner, how);
    setTimeout(() => { for (const s of [0, 1]) { try { this.sockets[s]?.close(1000, 'selesai'); } catch { /* abaikan */ } } }, 1500);
  }

  async reportToTournament(winner, how) {
    const t = this.tournament;
    const stub = this.env.TOURNAMENT.get(this.env.TOURNAMENT.idFromName(t.id));
    await stub.fetch(`https://tournament/tournament/result?id=${encodeURIComponent(t.id)}`, {
      method: 'POST', body: JSON.stringify({ match: t.match, winnerEntry: t.entries[winner], how }),
    });
  }

  async cancelIfNotStarted() {
    if (this.match) return;
    if (this.tournament) {
      // WO: yang hadir menang; bila keduanya tidak hadir, unggulan lebih tinggi (sisi 0) lolos
      const here = [0, 1].filter((s) => this.sockets[s]);
      const winner = here.length === 1 ? here[0] : 0;
      this.ended = true;
      const msg = { t: 'end', winner, how: 'wo', delta: [0, 0], ranks: this.players.map((p) => p.rank), verified: this.players.map((p) => p.verified), persisted: false, stats: [null, null] };
      for (const s of here) this.send(s, msg);
      await this.reportToTournament(winner, 'wo');
      return;
    }
    this.ended = true;
    for (const s of [0, 1]) {
      this.send(s, { t: 'cancel', message: 'Lawan tidak tersambung. Coba cari lagi.' });
      try { this.sockets[s]?.close(1000, 'batal'); } catch { /* abaikan */ }
    }
  }

  onMessage(side, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === 'i' && Number.isInteger(msg.b) && msg.b >= 0 && msg.b < 256) this.inputs[side] = msg.b;
    else if (msg.t === 'ping') this.send(side, { t: 'pong', c: msg.c });
    else if (msg.t === 'forfeit' && this.match && !this.ended) this.finish(1 - side, 'menyerah');
  }

  onClose(side, ws) {
    if (this.sockets[side] !== ws) return;
    this.sockets[side] = null;
    this.inputs[side] = 0;
    if (!this.ended) {
      this.goneAt[side] = Date.now();
      if (!this.match) this.cancelIfNotStarted();
    }
  }

  send(side, obj) {
    const ws = this.sockets[side];
    if (!ws) return;
    try { ws.send(JSON.stringify(obj)); } catch { /* abaikan */ }
  }
}
