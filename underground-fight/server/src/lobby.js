// Lobby: antrian matchmaking. Memasangkan pemain dengan poin rank yang mirip;
// rentang pencarian melebar seiring lama menunggu.
import { DurableObject } from 'cloudflare:workers';
import { identify } from './identity.js';
import { divisionOf } from '../../js/rank.js';

const TICK_MS = 1000;
export const rankWindow = (waitMs) => Math.min(600, 100 + Math.floor(waitMs / 1000) * 50);

export class Lobby extends DurableObject {
  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ state: 'connected' });
    return new Response(null, { status: 101, webSocket: client });
  }

  online() { return this.ctx.getWebSockets().length; }

  waiting() {
    return this.ctx.getWebSockets()
      .map((ws) => ({ ws, a: ws.deserializeAttachment() }))
      .filter((x) => x.a && x.a.state === 'waiting');
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const a = ws.deserializeAttachment() || {};
    if (msg.t === 'join' && a.state !== 'waiting') {
      const who = await identify(this.env, msg.token, msg.profile, msg.rank);
      // satu akun hanya boleh antre sekali
      if (who.uid) {
        for (const w of this.waiting()) if (w.a.uid === who.uid && w.ws !== ws) this.drop(w.ws, 'Akunmu antre dari perangkat lain.');
      }
      ws.serializeAttachment({ state: 'waiting', since: Date.now(), ...who });
      send(ws, { t: 'queue', online: this.online(), waitingSec: 0, rank: who.rank, verified: who.verified });
      await this.matchmake();
      await this.ensureAlarm();
    } else if (msg.t === 'leave') {
      ws.serializeAttachment({ state: 'connected' });
      ws.close(1000, 'keluar antrian');
    } else if (msg.t === 'ping') {
      send(ws, { t: 'pong', c: msg.c });
    }
  }

  drop(ws, reason) {
    send(ws, { t: 'error', message: reason });
    ws.serializeAttachment({ state: 'connected' });
    try { ws.close(1000, 'dropped'); } catch { /* sudah tertutup */ }
  }

  async webSocketClose(ws) { ws.serializeAttachment({ state: 'closed' }); }
  async webSocketError(ws) { ws.serializeAttachment({ state: 'closed' }); }

  async alarm() {
    await this.matchmake();
    const now = Date.now();
    for (const { ws, a } of this.waiting()) send(ws, { t: 'queue', online: this.online(), waitingSec: Math.floor((now - a.since) / 1000) });
    await this.ensureAlarm();
  }

  async ensureAlarm() {
    if (!this.waiting().length) return;
    const cur = await this.ctx.storage.getAlarm();
    if (!cur) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
  }

  async matchmake() {
    const now = Date.now();
    const list = this.waiting().sort((x, y) => x.a.since - y.a.since);
    const used = new Set();
    for (let i = 0; i < list.length; i++) {
      if (used.has(i)) continue;
      const A = list[i];
      let best = -1, bestDiff = Infinity;
      for (let j = i + 1; j < list.length; j++) {
        if (used.has(j)) continue;
        const B = list[j];
        if (A.a.uid && A.a.uid === B.a.uid) continue;
        const diff = Math.abs(A.a.rank - B.a.rank);
        const win = Math.max(rankWindow(now - A.a.since), rankWindow(now - B.a.since));
        if (diff <= win && diff < bestDiff) { best = j; bestDiff = diff; }
      }
      if (best < 0) continue;
      used.add(i); used.add(best);
      await this.startMatch(A, list[best]);
    }
  }

  async startMatch(A, B) {
    const matchId = crypto.randomUUID();
    const keys = [crypto.randomUUID(), crypto.randomUUID()];
    const players = [A, B].map((p, side) => ({ side, key: keys[side], uid: p.a.uid, verified: p.a.verified, rank: p.a.rank, profile: p.a.profile }));
    const stub = this.env.MATCH.get(this.env.MATCH.idFromName(matchId));
    const r = await stub.fetch('https://match/init', { method: 'POST', body: JSON.stringify({ matchId, players }) });
    if (!r.ok) return;
    [A, B].forEach((p, side) => {
      const opp = players[1 - side];
      p.ws.serializeAttachment({ state: 'matched' });
      send(p.ws, {
        t: 'matched', matchId, key: keys[side], side,
        opponent: { name: opp.profile.name, level: opp.profile.level, rank: opp.rank, division: divisionOf(opp.rank).name, verified: opp.verified },
      });
      try { p.ws.close(1000, 'matched'); } catch { /* abaikan */ }
    });
  }
}

function send(ws, obj) {
  try { ws.send(JSON.stringify(obj)); } catch { /* koneksi sudah tutup */ }
}
