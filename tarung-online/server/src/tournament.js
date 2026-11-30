// TournamentRoom: satu turnamen Fight Night (Tarung Online) (satu Durable Object per tanggal).
// Pendaftaran -> check-in -> bracket otomatis -> tiap pertandingan dijalankan MatchRoom -> juara & hadiah.
import { DurableObject } from 'cloudflare:workers';
import { classOf, schedule, buildBracket, reportResult, allMatches, findMatch, isFinished, payouts, standings, roundName, BOT_PRIZE_STATUS } from '../../js/tournament.js';
import { identify } from './identity.js';
import { midtransEnabled, createQrisCharge, makeOrderId, paymentOutcome } from './payments.js';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

export class TournamentRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.dev = env.TOURNAMENT_DEV === '1';
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get('state')) || null;
    });
  }

  // konfigurasi kelas (kecil/besar) dari awalan id turnamen
  C() { return classOf(this.state?.id); }

  cfg() {
    const c = this.C();
    return { ...c, minPlayers: this.dev ? Number(this.env.TOURNAMENT_MIN || 2) : c.minPlayers };
  }

  async save() { await this.ctx.storage.put('state', this.state); }

  init(id) {
    if (!this.state) this.state = { id, status: 'open', entries: {}, bracket: null, payouts: null, refunds: null, log: [] };
  }

  phase() {
    if (this.state.status !== 'open') return this.state.status;
    if (this.dev) return 'registration+checkin';
    const s = schedule(Date.now(), this.C());
    return s.id === this.state.id ? s.phase : 'closed';
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    this.init(id);
    if (this.state.status === 'open') this.dropExpired();

    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const entry = url.searchParams.get('entry') || '';
      this.ctx.acceptWebSocket(server, [entry || 'penonton']);
      server.send(JSON.stringify({ t: 'state', info: this.info(entry) }));
      this.sendAssignment(entry);
      return new Response(null, { status: 101, webSocket: client });
    }

    const path = url.pathname.replace(/^\/tournament/, '');
    try {
      if (request.method === 'GET' && path === '') return json(this.info(url.searchParams.get('entry')));
      const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
      if (path === '/register') return json(await this.register(body));
      if (path === '/checkin') return json(await this.checkin(body));
      if (path === '/payout-info') return json(await this.payoutInfo(body));
      if (path === '/paid') return json(await this.onPayment(body));
      if (path === '/admin/state') return json(this.adminState());
      if (path === '/admin/mark') return json(await this.adminMark(body));
      if (path === '/result') return json(await this.onResult(body));
      if (path === '/dev/start' && this.dev) return json(await this.start());
      if (path === '/alarm-check') return json({ ok: true });
    } catch (e) {
      return json({ error: e.message || 'Terjadi kesalahan' }, 400);
    }
    return json({ error: 'Tidak ditemukan' }, 404);
  }

  // ---------- pendaftaran ----------
  async register({ token, profile, rank, adult }) {
    const ph = this.phase();
    if (!['registration', 'registration+checkin', 'checkin'].includes(ph)) throw new Error('Pendaftaran belum dibuka atau sudah ditutup.');
    if (adult !== true) throw new Error('Peserta wajib menyatakan berusia 18 tahun ke atas.');
    const who = await identify(this.env, token, profile, rank);
    if (!who.verified && !this.dev) throw new Error('Turnamen berhadiah wajib masuk dengan akun (login Google).');
    this.dropExpired();
    const entries = Object.values(this.state.entries);
    if (who.uid && entries.some((e) => e.uid === who.uid)) throw new Error('Akun ini sudah terdaftar.');
    // slot dihitung dari yang sudah lunas + yang sedang dalam batas waktu bayar
    if (entries.length >= this.C().slots) throw new Error('Slot penuh.');
    const free = this.dev && this.env.TOURNAMENT_DEV_FREE === '1';
    if (!free && !midtransEnabled(this.env)) throw new Error('Pembayaran HTM belum aktif. Coba lagi nanti.');
    const entryId = crypto.randomUUID();
    const entry = {
      uid: who.uid, verified: who.verified, name: who.profile.name, rank: who.rank, profile: who.profile,
      paid: free, checkedIn: false, registeredAt: Date.now(), payment: null,
    };
    if (!free) {
      const orderId = makeOrderId(this.state.id, entryId);
      entry.payment = await createQrisCharge(this.env, { orderId, amount: this.C().fee, name: entry.name, tournamentId: this.state.id });
      this.state.orders = { ...(this.state.orders || {}), [orderId]: entryId };
    }
    this.state.entries[entryId] = entry;
    await this.save();
    await this.scheduleStart();
    this.broadcast();
    return { entryId, paid: free, payment: entry.payment && { qrUrl: entry.payment.qrUrl, qrString: entry.payment.qrString, expiresAt: entry.payment.expiresAt, amount: entry.payment.amount } };
  }

  // Pendaftaran yang tidak dibayar sampai batas waktu: slot dilepas
  dropExpired() {
    const now = Date.now();
    for (const [id, e] of Object.entries(this.state.entries)) {
      if (!e.paid && e.payment && e.payment.expiresAt + 60000 < now) delete this.state.entries[id];
    }
  }

  // Dari webhook Midtrans (sudah diverifikasi tanda tangannya oleh Worker)
  async onPayment(n) {
    const entryId = this.state.orders?.[n.order_id];
    const e = entryId && this.state.entries[entryId];
    const outcome = paymentOutcome(n);
    if (!e) {
      // pembayaran masuk untuk pendaftaran yang sudah dilepas/turnamen lewat: catat untuk dikembalikan
      if (outcome === 'paid') { this.state.strayPayments = [...(this.state.strayPayments || []), { orderId: n.order_id, at: Date.now() }]; await this.save(); }
      return { ok: true };
    }
    if (Number(n.gross_amount) !== this.C().fee) return { ok: false, reason: 'nominal tidak cocok' };
    if (outcome === 'paid' && !e.paid) {
      e.paid = true; e.paidAt = Date.now(); e.payment.transactionId = n.transaction_id || null;
      this.log(`${e.name} terdaftar (HTM lunas).`);
    } else if (outcome === 'failed' && !e.paid) {
      delete this.state.entries[entryId];
    }
    await this.save();
    this.broadcast();
    return { ok: true };
  }

  // ---------- admin (dipanggil Worker setelah token admin dicek) ----------
  adminState() {
    const st = this.state;
    return {
      id: st.id, status: st.status,
      entries: Object.entries(st.entries).map(([id, e]) => ({ entryId: id, name: e.name, uid: e.uid, paid: e.paid, checkedIn: e.checkedIn, orderId: e.payment?.orderId || null, transactionId: e.payment?.transactionId || null })),
      payouts: st.payouts || null,        // termasuk tujuan transfer pemenang
      refunds: st.refunds || null,
      strayPayments: st.strayPayments || null,
    };
  }

  async adminMark({ kind, place, entryId }) {
    if (kind === 'payout') {
      const p = this.state.payouts?.find((x) => x.place === Number(place));
      if (!p) throw new Error('Juara tidak ditemukan.');
      p.status = 'dibayar'; p.paidAt = Date.now();
      this.log(`Hadiah juara ${p.place} sudah dikirim.`);
    } else if (kind === 'refund') {
      const r = this.state.refunds?.find((x) => x.entryId === entryId);
      if (!r) throw new Error('Data pengembalian tidak ditemukan.');
      r.status = 'dikembalikan'; r.at = Date.now();
    } else throw new Error('Jenis tidak dikenal.');
    await this.save();
    this.broadcast();
    return { ok: true };
  }

  async checkin({ entryId }) {
    const e = this.state.entries[entryId];
    if (!e) throw new Error('Pendaftaran tidak ditemukan.');
    if (!e.paid) throw new Error('HTM belum lunas.');
    const ph = this.phase();
    if (ph !== 'checkin' && ph !== 'registration+checkin') throw new Error('Check-in dibuka 15 menit sebelum mulai.');
    e.checkedIn = true;
    await this.save();
    this.broadcast();
    return { ok: true };
  }

  // Pemenang mengisi tujuan transfer hadiah (tanpa KTP). Disimpan di server, tidak ditampilkan ke pemain lain.
  async payoutInfo({ entryId, method, number, owner }) {
    const p = this.state.payouts?.find((x) => x.id === entryId);
    if (!p) throw new Error('Kamu tidak termasuk juara turnamen ini.');
    if (p.bot) throw new Error('Posisi ini diraih bot pengganti, hadiahnya tidak dibayarkan.');
    const METHODS = ['DANA', 'OVO', 'GoPay', 'ShopeePay', 'Bank BCA', 'Bank BRI', 'Bank Mandiri', 'Bank BNI'];
    const num = String(number || '').replace(/[^0-9]/g, '');
    const name = String(owner || '').replace(/[^A-Za-z .'-]/g, '').trim().slice(0, 60);
    if (!METHODS.includes(method)) throw new Error('Pilih e-wallet atau bank tujuan.');
    if (num.length < 8 || num.length > 20) throw new Error('Nomor HP/rekening tidak valid.');
    if (name.length < 3) throw new Error('Isi nama pemilik akun.');
    p.account = { method, number: num, owner: name, at: Date.now() };
    p.status = 'diproses';
    this.log(`Data pencairan juara ${p.place} diterima.`);
    await this.save();
    this.broadcast();
    return { ok: true };
  }

  async scheduleStart() {
    if (this.dev) return;
    const s = schedule(Date.now(), this.C());
    if (s.id !== this.state.id) return;
    const cur = await this.ctx.storage.getAlarm();
    if (!cur) await this.ctx.storage.setAlarm(s.start);
  }

  async alarm() {
    await this.ready;
    if (this.state?.status === 'open') await this.start();
  }

  // ---------- jalannya turnamen ----------
  async start() {
    if (this.state.status !== 'open') throw new Error('Turnamen sudah dimulai atau dibatalkan.');
    const cfg = this.cfg();
    const humans = Object.values(this.state.entries).filter((e) => e.paid && e.checkedIn).length;
    if (humans < cfg.minPlayers) {
      this.state.status = 'cancelled';
      // semua yang sudah bayar dikembalikan penuh (termasuk yang tidak check-in)
      this.state.refunds = Object.entries(this.state.entries).filter(([, e]) => e.paid).map(([id, e]) => ({ entryId: id, name: e.name, uid: e.uid, amount: this.C().fee, orderId: e.payment?.orderId || null, transactionId: e.payment?.transactionId || null, status: 'perlu dikembalikan' }));
      this.log(`Dibatalkan: hanya ${humans} peserta check-in (minimal ${cfg.minPlayers}). HTM dikembalikan.`);
      await this.save();
      this.broadcast();
      return { status: 'cancelled', players: humans };
    }
    // yang sudah bayar tapi tidak check-in tetap di bagan, dimainkan bot pengganti
    const players = Object.entries(this.state.entries)
      .filter(([, e]) => e.paid)
      .map(([id, e]) => { if (!e.checkedIn) e.bot = true; return { id, name: e.name, rank: e.rank }; });
    this.state.status = 'running';
    this.state.bracket = buildBracket(players);
    const bots = players.length - humans;
    this.log(`Dimulai dengan ${players.length} peserta${bots ? ` (${bots} tidak check-in, diganti bot)` : ''}.`);
    await this.save();
    for (const m of allMatches(this.state.bracket).filter((x) => x.status === 'ready')) await this.launch(m);
    this.broadcast();
    return { status: 'running', players: players.length };
  }

  async launch(m) {
    const matchId = `${this.state.id}-${m.id}-${crypto.randomUUID().slice(0, 8)}`;
    const entries = [m.a, m.b];
    const keys = [crypto.randomUUID(), crypto.randomUUID()];
    const players = entries.map((eid, side) => {
      const e = this.state.entries[eid];
      return { side, key: keys[side], uid: e.uid, verified: e.verified, rank: e.rank, profile: e.profile, bot: !!e.bot };
    });
    const stub = this.env.MATCH.get(this.env.MATCH.idFromName(matchId));
    await stub.fetch('https://match/init', {
      method: 'POST',
      body: JSON.stringify({ matchId, players, joinTimeoutMs: (this.dev && this.env.TOURNAMENT_NOSHOW ? Number(this.env.TOURNAMENT_NOSHOW) : this.C().noShowSeconds) * 1000, tournament: { id: this.state.id, match: m.id, entries } }),
    });
    m.status = 'live';
    m.live = { matchId, keys: { [entries[0]]: keys[0], [entries[1]]: keys[1] } };
    await this.save();
    for (const eid of entries) this.sendAssignment(eid);
  }

  async onResult({ match, winnerEntry, how, absent }) {
    const b = this.state.bracket;
    if (!b) throw new Error('Turnamen belum berjalan.');
    const m = findMatch(b, match);
    if (!m || m.status === 'done') return { ok: true };
    const name = (id) => this.state.entries[id]?.name || '-';
    // tidak masuk arena saat dipanggil: posisinya dimainkan bot sampai akhir turnamen
    for (const eid of absent || []) {
      const e = this.state.entries[eid];
      if (e && !e.bot && (eid === m.a || eid === m.b)) { e.bot = true; this.log(`${e.name} tidak masuk arena, diganti bot.`); }
    }
    const fresh = reportResult(b, match, winnerEntry, how);
    delete m.live;
    this.log(`${m.id === 'BRONZE' ? 'Perebutan juara 3' : roundName(b.rounds[m.round].length)}: ${name(winnerEntry)} menang${how === 'wo' ? ' (WO)' : ''}.`);
    if (isFinished(b)) {
      this.state.status = 'done';
      this.state.payouts = payouts(b, this.C()).map((p) => {
        const e = this.state.entries[p.id];
        // hadiah posisi yang diraih bot pengganti tidak dibayarkan
        return { ...p, name: name(p.id), uid: e?.uid || null, bot: !!e?.bot, status: e?.bot ? BOT_PRIZE_STATUS : 'menunggu data pencairan' };
      });
      this.log(`Selesai. Juara: ${this.state.payouts.map((p) => `${p.place}. ${p.name}`).join(', ')}.`);
    }
    await this.save();
    for (const nm of fresh) await this.launch(nm);
    this.broadcast();
    return { ok: true };
  }

  log(text) {
    this.state.log.push({ at: Date.now(), text });
    if (this.state.log.length > 100) this.state.log.shift();
  }

  // ---------- data untuk HP ----------
  info(entryId) {
    const st = this.state, s = schedule(Date.now(), this.C());
    const entries = Object.values(st.entries);
    // bagan selalu memakai nama pendaftar, juga bila posisinya dimainkan bot pengganti
    const name = (id) => st.entries[id]?.name || null;
    const watch = (m) => (m.status === 'live' && m.live ? m.live.matchId : undefined);
    const b = st.bracket;
    const me = entryId && st.entries[entryId];
    return {
      id: st.id, cls: this.C().id, name: this.C().name, when: this.C().when, status: st.status, phase: this.phase(), dev: this.dev,
      start: s.id === st.id ? s.start : null, checkinOpen: s.id === st.id ? s.checkinOpen : null, regOpen: s.id === st.id ? s.regOpen : null,
      fee: this.C().fee, prizes: this.C().prizes, slots: this.C().slots, minPlayers: this.cfg().minPlayers,
      registered: entries.filter((e) => e.paid).length, pending: entries.filter((e) => !e.paid).length, checkedIn: entries.filter((e) => e.checkedIn).length,
      players: entries.filter((e) => e.paid).map((e) => ({ name: e.name, rank: e.rank, checkedIn: e.checkedIn })),
      bracket: b && {
        rounds: b.rounds.map((r) => ({ name: roundName(r.length), matches: r.map((m) => ({ id: m.id, a: name(m.a), b: name(m.b), winner: name(m.winner), status: m.status, how: m.how, watch: watch(m) })) })),
        bronze: b.bronze && { id: 'BRONZE', a: name(b.bronze.a), b: name(b.bronze.b), winner: name(b.bronze.winner), status: b.bronze.status, how: b.bronze.how, watch: watch(b.bronze) },
      },
      standings: b && isFinished(b) ? standings(b).map((x) => ({ place: x.place, name: name(x.id) })) : null,
      // publik: hanya nama & nominal. Status pembayaran hanya untuk juara yang bersangkutan (you.prize) dan admin.
      payouts: st.payouts && st.payouts.map(({ place, name: n, amount }) => ({ place, name: n, amount })),
      refunded: st.refunds ? st.refunds.length : 0,
      log: st.log.slice(-8),
      you: me ? {
        entryId, name: me.name, paid: me.paid, checkedIn: me.checkedIn, alive: b ? this.alive(entryId) : null, bot: !!me.bot,
        prize: (() => { const p = st.payouts?.find((x) => x.id === entryId && !x.bot); return p ? { place: p.place, amount: p.amount, status: p.status } : null; })(),
        payment: !me.paid && me.payment ? { qrUrl: me.payment.qrUrl, qrString: me.payment.qrString, expiresAt: me.payment.expiresAt, amount: me.payment.amount } : null,
      } : null,
    };
  }

  // masih bertanding? (kalah di semifinal masih ikut perebutan juara 3)
  alive(eid) {
    const b = this.state.bracket;
    const lost = allMatches(b).filter((m) => m.status === 'done' && m.winner && m.winner !== eid && (m.a === eid || m.b === eid));
    if (!lost.length) return !isFinished(b);
    return lost.length === 1 && this.isSemi(lost[0]) && b.bronze && b.bronze.status !== 'done';
  }

  isSemi(m) { return m.round === this.state.bracket.rounds.length - 2; }

  sendAssignment(eid) {
    if (!eid || !this.state.bracket || this.state.entries[eid]?.bot) return;
    const m = allMatches(this.state.bracket).find((x) => x.status === 'live' && x.live && x.live.keys[eid]);
    if (!m) return;
    const opp = m.a === eid ? m.b : m.a;
    const msg = {
      t: 'yourMatch', matchId: m.live.matchId, key: m.live.keys[eid],
      stage: m.id === 'BRONZE' ? 'Perebutan juara 3' : roundName(this.state.bracket.rounds[m.round].length),
      opponent: { name: this.state.entries[opp]?.name, rank: this.state.entries[opp]?.rank },
    };
    for (const ws of this.ctx.getWebSockets(eid)) { try { ws.send(JSON.stringify(msg)); } catch { /* abaikan */ } }
  }

  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const [tag] = this.ctx.getTags(ws);
      try { ws.send(JSON.stringify({ t: 'state', info: this.info(tag === 'penonton' ? null : tag) })); } catch { /* abaikan */ }
    }
  }

  async webSocketMessage(ws, raw) {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === 'ping') ws.send(JSON.stringify({ t: 'pong', c: msg.c }));
  }
}
