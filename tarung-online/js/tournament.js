// Turnamen "Fight Night" Tarung Online (kelas Kecil & Besar): gugur (single elimination), perebutan juara 3.
// Logika murni (tanpa DOM, tanpa jaringan): dipakai server dan HP.

const HOUR = 3600 * 1000;
const WIB = 7 * HOUR;

const BASE = {
  fee: 15000,             // HTM (Rp)
  regOpenHours: 24,       // pendaftaran dibuka 24 jam sebelum mulai
  checkinMinutes: 15,     // check-in 15 menit terakhir sebelum mulai
  noShowSeconds: 120,     // tidak masuk arena dalam 2 menit = digantikan bot pengganti
};

// Bot pengganti untuk peserta yang tidak check-in atau tidak masuk arena saat dipanggil.
// Level dari js/ai.js. Hadiah untuk posisi yang diraih bot tidak dibayarkan (menjadi milik penyelenggara).
export const BOT_LEVEL = 'sulit';
export const BOT_PRIZE_STATUS = 'tidak dibayarkan (bot)';

// Dua kelas turnamen. Hadiah tetap, diumumkan sebelum pendaftaran.
// Kurang dari minPlayers yang check-in: dibatalkan, HTM dikembalikan penuh.
export const CLASSES = {
  kecil: {
    ...BASE, id: 'kecil', name: 'Fight Night Kecil', when: 'Setiap 2 hari, 20.00 WIB',
    prizes: [60000, 30000, 15000], slots: 16, minPlayers: 8,           // titik impas 7 peserta
    everyHours: 48, anchor: Date.UTC(2026, 11, 1, 20, 0) - WIB,        // Selasa 1 Des 2026 20.00 WIB
  },
  besar: {
    ...BASE, id: 'besar', name: 'Fight Night Besar', when: 'Setiap Sabtu, 21.00 WIB',
    prizes: [100000, 80000, 50000], slots: 32, minPlayers: 18,         // titik impas 16 peserta
    everyHours: 168, anchor: Date.UTC(2026, 11, 5, 21, 0) - WIB,       // Sabtu 5 Des 2026 21.00 WIB
  },
};

export const TOURNEY = CLASSES.besar; // nilai bawaan lama
export const classOf = (id) => CLASSES[String(id).split('-')[0]] || CLASSES.kecil;

export const rupiah = (n) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

function idFor(start) {
  const d = new Date(start + WIB);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// Turnamen yang relevan saat ini: yang sedang berjalan (maks. 3 jam setelah mulai) atau yang berikutnya.
export function schedule(now = Date.now(), cfg = CLASSES.kecil) {
  const period = cfg.everyHours * HOUR;
  let k = Math.ceil((now - cfg.anchor - 3 * HOUR) / period);
  if (k < 0) k = 0;
  const start = cfg.anchor + k * period;
  const regOpen = start - cfg.regOpenHours * HOUR;
  const checkinOpen = start - cfg.checkinMinutes * 60 * 1000;
  let phase;
  if (now < regOpen) phase = 'upcoming';
  else if (now < checkinOpen) phase = 'registration';
  else if (now < start) phase = 'checkin';
  else phase = 'started';
  return { id: `${cfg.id}-${idFor(start)}`, cls: cfg.id, number: k + 1, start, regOpen, checkinOpen, phase };
}

export function economics(players, cfg = TOURNEY) {
  const revenue = players * cfg.fee;
  const prizes = cfg.prizes.reduce((a, b) => a + b, 0);
  return { revenue, prizes, margin: revenue - prizes, breakEven: Math.ceil(prizes / cfg.fee) };
}

// Urutan unggulan standar: unggulan 1 dan 2 baru bisa bertemu di final.
export function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

const ROUND_NAMES = { 1: 'Final', 2: 'Semifinal', 4: 'Perempat final', 8: '16 besar', 16: '32 besar' };
export const roundName = (matchesInRound) => ROUND_NAMES[matchesInRound] || `Babak ${matchesInRound * 2} besar`;

// players: [{id, name, rank}] yang sudah check-in. Unggulan berdasarkan poin rank.
export function buildBracket(players) {
  const seeded = [...players].sort((a, b) => b.rank - a.rank || String(a.id).localeCompare(String(b.id)));
  let size = 2;
  while (size < seeded.length) size *= 2;
  const order = seedOrder(size);
  const slots = order.map((s) => seeded[s - 1] || null);
  const rounds = [];
  let count = size / 2;
  for (let r = 0; count >= 1; r++, count /= 2) {
    rounds.push(Array.from({ length: count }, (_, i) => ({ id: `R${r}M${i}`, round: r, index: i, a: null, b: null, winner: null, status: 'pending', how: null })));
  }
  rounds[0].forEach((m, i) => { m.a = slots[2 * i]?.id ?? null; m.b = slots[2 * i + 1]?.id ?? null; });
  const bracket = {
    size, rounds,
    bronze: rounds.length >= 2 ? { id: 'BRONZE', round: rounds.length - 1, index: 0, a: null, b: null, winner: null, status: 'pending', how: null } : null,
    players: Object.fromEntries(seeded.map((p, i) => [p.id, { ...p, seed: i + 1 }])),
  };
  // bye: pemain tanpa lawan di babak pertama langsung lolos
  for (const m of rounds[0]) {
    if (m.a && !m.b) settle(bracket, m, m.a, 'bye');
    else if (!m.a && m.b) settle(bracket, m, m.b, 'bye');
    else if (!m.a && !m.b) { m.status = 'done'; m.how = 'kosong'; }
  }
  refreshReady(bracket);
  return bracket;
}

export function allMatches(b) {
  return [...b.rounds.flat(), ...(b.bronze ? [b.bronze] : [])];
}

export function findMatch(b, id) { return allMatches(b).find((m) => m.id === id) || null; }

function settle(b, m, winner, how) {
  m.winner = winner; m.status = 'done'; m.how = how;
  const loser = winner === m.a ? m.b : m.a;
  if (m.id === 'BRONZE') return;
  const last = b.rounds.length - 1;
  if (m.round < last) {
    const next = b.rounds[m.round + 1][Math.floor(m.index / 2)];
    if (m.index % 2 === 0) next.a = winner; else next.b = winner;
    // babak berikutnya yang lawannya pasti kosong (cabang kosong) langsung diselesaikan
    const sibling = b.rounds[m.round][m.index ^ 1];
    if (sibling.status === 'done' && !sibling.winner && next.status !== 'done') settle(b, next, winner, 'bye');
  }
  if (m.round === last - 1 && b.bronze && loser) {
    if (m.index === 0) b.bronze.a = loser; else b.bronze.b = loser;
  }
}

function refreshReady(b) {
  for (const m of allMatches(b)) {
    if (m.status === 'pending' && m.a && m.b) m.status = 'ready';
  }
  // perebutan juara 3 tanpa lawan (semifinal bye): pemain yang ada otomatis juara 3
  const semis = b.rounds[b.rounds.length - 2];
  if (b.bronze && semis && semis.every((s) => s.status === 'done') && b.bronze.status === 'pending') {
    const only = b.bronze.a || b.bronze.b;
    if (only && !(b.bronze.a && b.bronze.b)) settle(b, b.bronze, only, 'bye');
  }
}

// Laporan hasil dari server pertandingan. Mengembalikan daftar pertandingan yang baru siap dimainkan.
export function reportResult(b, matchId, winnerId, how = 'selesai') {
  const m = findMatch(b, matchId);
  if (!m || m.status === 'done') return [];
  if (winnerId !== m.a && winnerId !== m.b) throw new Error('Pemenang bukan peserta pertandingan ini');
  const before = new Set(allMatches(b).filter((x) => x.status === 'ready' || x.status === 'live').map((x) => x.id));
  settle(b, m, winnerId, how);
  refreshReady(b);
  return allMatches(b).filter((x) => x.status === 'ready' && !before.has(x.id));
}

export function isFinished(b) {
  const final = b.rounds[b.rounds.length - 1][0];
  return final.status === 'done' && (!b.bronze || b.bronze.status === 'done');
}

export function standings(b) {
  if (!isFinished(b)) return null;
  const final = b.rounds[b.rounds.length - 1][0];
  const out = [{ place: 1, id: final.winner }];
  const second = final.winner === final.a ? final.b : final.a;
  if (second) out.push({ place: 2, id: second });
  if (b.bronze?.winner) out.push({ place: 3, id: b.bronze.winner });
  return out;
}

export function payouts(b, cfg = TOURNEY) {
  const s = standings(b);
  return s ? s.filter((x) => x.place <= cfg.prizes.length).map((x) => ({ ...x, amount: cfg.prizes[x.place - 1] })) : null;
}
