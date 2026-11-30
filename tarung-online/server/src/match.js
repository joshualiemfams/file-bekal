// MatchRoom: satu pertandingan online. Server yang menjalankan engine (anti-cheat),
// HP hanya mengirim tombol. Mode Ranked: stats disamakan.
import { DurableObject } from 'cloudflare:workers';
import { Match, FPS, TOURNAMENT_FORMAT } from '../../js/engine.js';
import { buildFighterDef } from '../../js/progress.js';
import { encodeSnapshot, unpackInput } from '../../js/netcode.js';
import { rankDelta, divisionOf } from '../../js/rank.js';
import { recordMatch } from './identity.js';
import { createBot, botInput } from '../../js/ai.js';
import { BOT_LEVEL } from '../../js/tournament.js';

const JOIN_TIMEOUT_MS = 15000;
const RECONNECT_MS = 10000;
const MAX_WATCHERS = 300;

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
    this.bots = [null, null];     // turnamen: bot pengganti untuk peserta yang tidak hadir
    this.absent = [];             // entry turnamen yang digantikan bot di pertandingan ini
    this.watchers = new Set();    // penonton (hanya pertandingan turnamen)
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/init') {
      const { matchId, players, tournament, joinTimeoutMs } = await request.json();
      this.matchId = matchId;
      this.players = players;
      this.tournament = tournament || null;
      this.createdAt = Date.now();
      for (const p of players) if (p.bot) this.bots[p.side] = createBot(BOT_LEVEL);
      if (this.bots[0] && this.bots[1]) { this.start(); return new Response('ok'); }
      // ranked: batalkan bila pemain tidak datang. turnamen: yang tidak datang diganti bot
      this.joinTimer = setTimeout(() => this.cancelIfNotStarted(), joinTimeoutMs || JOIN_TIMEOUT_MS);
      return new Response('ok');
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Perlu WebSocket', { status: 426 });
    if (!this.players) return new Response('Pertandingan tidak ditemukan', { status: 404 });
    if (url.searchParams.get('watch') === '1') return this.watch();
    const key = url.searchParams.get('key');
    const p = this.players.find((x) => x.key === key);
    if (!p) return new Response('Kunci tidak valid', { status: 403 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const side = p.side;
    if (this.bots[side]) {
      // posisi ini sudah dimainkan bot (terlambat masuk arena)
      server.send(JSON.stringify({ t: 'cancel', message: 'Kamu terlambat masuk arena. Posisimu dimainkan bot pengganti.' }));
      server.close(1000, 'diganti bot');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (this.sockets[side]) { try { this.sockets[side].close(1000, 'diganti'); } catch { /* abaikan */ } }
    this.sockets[side] = server;
    this.goneAt[side] = 0;
    server.addEventListener('message', (e) => this.onMessage(side, e.data));
    server.addEventListener('close', () => this.onClose(side, server));
    server.addEventListener('error', () => this.onClose(side, server));

    if (this.match) this.sendStart(side); // menyambung kembali
    else if ([0, 1].every((s) => this.sockets[s] || this.bots[s])) this.start();
    return new Response(null, { status: 101, webSocket: client });
  }

  // Penonton: hanya menerima keadaan pertandingan, tidak bisa mengirim tombol
  watch() {
    if (!this.tournament) return new Response('Hanya pertandingan turnamen yang bisa ditonton', { status: 403 });
    if (this.ended) return new Response('Pertandingan sudah selesai', { status: 410 });
    if (this.watchers.size >= MAX_WATCHERS) return new Response('Penonton penuh', { status: 503 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.watchers.add(server);
    const drop = () => this.watchers.delete(server);
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);
    server.addEventListener('message', (e) => {
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.t === 'ping') { try { server.send(JSON.stringify({ t: 'pong', c: msg.c })); } catch { /* abaikan */ } }
    });
    if (this.match) server.send(JSON.stringify(this.startMsg(-1)));
    else server.send(JSON.stringify({ t: 'wait', message: 'Menunggu kedua petarung masuk arena...' }));
    return new Response(null, { status: 101, webSocket: client });
  }

  toWatchers(text) {
    for (const ws of this.watchers) { try { ws.send(text); } catch { this.watchers.delete(ws); } }
  }

  publicPlayers() {
    return this.players.map((p, s) => ({ ...p.profile, rank: p.rank, division: divisionOf(p.rank).name, verified: p.verified, bot: !!this.bots[s] }));
  }

  format() { return this.tournament ? TOURNAMENT_FORMAT : { roundsToWin: 2, roundTime: 60, hpMult: 1 }; }

  startMsg(you) {
    const f = this.format();
    return { t: 'start', you, players: this.publicPlayers(), mode: this.tournament ? 'tournament' : 'ranked', roundTime: f.roundTime, roundsToWin: f.roundsToWin, hpMult: f.hpMult, fps: FPS };
  }

  sendStart(side) { this.send(side, this.startMsg(side)); }

  start() {
    clearTimeout(this.joinTimer);
    if (this.match) return;
    const defs = this.players.map((p) => buildFighterDef({
      name: p.profile.name, style: p.profile.style, stats: {}, look: p.profile.look, build: p.profile.build, level: p.profile.level,
    }));
    this.match = new Match(defs[0], defs[1], this.format());
    this.sendStart(0); this.sendStart(1);
    this.toWatchers(JSON.stringify(this.startMsg(-1)));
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
    const [f0, f1] = m.fighters;
    m.update([
      this.bots[0] ? botInput(this.bots[0], f0, f1) : unpackInput(this.inputs[0]),
      this.bots[1] ? botInput(this.bots[1], f1, f0) : unpackInput(this.inputs[1]),
    ]);
    const snap = JSON.stringify(encodeSnapshot(m));
    for (const s of [0, 1]) if (this.sockets[s]) { try { this.sockets[s].send(snap); } catch { /* abaikan */ } }
    if (this.watchers.size) this.toWatchers(snap);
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
    // poin rank hanya berubah untuk yang benar-benar bermain (bukan bot pengganti)
    const d0 = this.bots[0] ? 0 : rankDelta(a.rank, b.rank, score);
    const d1 = this.bots[1] ? 0 : rankDelta(b.rank, a.rank, 1 - score);
    const uid = (p, s) => (this.bots[s] ? null : p.uid);
    const persisted = await recordMatch(this.env, {
      match_id: this.matchId, p1: uid(a, 0), p2: uid(b, 1), winner, delta1: uid(a, 0) ? d0 : 0, delta2: uid(b, 1) ? d1 : 0, how,
    });
    const stats = this.match ? this.match.fighters.map((f) => f.stats) : [null, null];
    const msg = { t: 'end', winner, how, delta: [d0, d1], ranks: [a.rank + d0, b.rank + d1], verified: [a.verified, b.verified], persisted, stats, bots: this.bots.map(Boolean) };
    this.send(0, msg); this.send(1, msg);
    this.toWatchers(JSON.stringify({ ...msg, delta: undefined, ranks: undefined }));
    if (this.tournament) await this.reportToTournament(winner, how);
    setTimeout(() => {
      for (const s of [0, 1]) { try { this.sockets[s]?.close(1000, 'selesai'); } catch { /* abaikan */ } }
      for (const ws of this.watchers) { try { ws.close(1000, 'selesai'); } catch { /* abaikan */ } }
      this.watchers.clear();
    }, 1500);
  }

  async reportToTournament(winner, how) {
    const t = this.tournament;
    const stub = this.env.TOURNAMENT.get(this.env.TOURNAMENT.idFromName(t.id));
    await stub.fetch(`https://tournament/tournament/result?id=${encodeURIComponent(t.id)}`, {
      method: 'POST', body: JSON.stringify({ match: t.match, winnerEntry: t.entries[winner], how, absent: this.absent }),
    });
  }

  async cancelIfNotStarted() {
    if (this.match || this.ended) return;
    if (this.tournament) {
      // peserta yang tidak masuk arena digantikan bot pengganti; pertandingan tetap dimainkan
      for (const s of [0, 1]) {
        if (!this.sockets[s] && !this.bots[s]) {
          this.bots[s] = createBot(BOT_LEVEL);
          this.goneAt[s] = 0;
          this.absent.push(this.tournament.entries[s]);
        }
      }
      this.start();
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
      // ranked: batal. turnamen: tunggu batas waktu masuk arena, lalu diganti bot
      if (!this.match && !this.tournament) this.cancelIfNotStarted();
    }
  }

  send(side, obj) {
    const ws = this.sockets[side];
    if (!ws) return;
    try { ws.send(JSON.stringify(obj)); } catch { /* abaikan */ }
  }
}
