// Papan skor mingguan latihan. Reset setiap Senin 00:00 WIB.
// Satu dokumen per pemain: scores/<id> = { name, level, style, skin, week, best:{combo,refleks,tali}, prev:{week,best} }.
// Di halaman claude.ai memakai penyimpanan bersama (db). Di tempat lain jatuh ke penyimpanan lokal
// (hanya skor sendiri) sampai server sendiri tersedia (tahap 2).

const WIB = 7 * 3600 * 1000;
const LOCAL_KEY = 'ufn_scores_local_v1';
export const GAMES = ['combo', 'refleks', 'tali', 'blackjack'];

// Kunci minggu ISO berdasarkan waktu WIB, mis. "2026-W48"
export function weekKey(ms = Date.now()) {
  const d = new Date(ms + WIB);
  const day = (d.getUTCDay() + 6) % 7; // Senin = 0
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = 1 + Math.floor((thursday - yearStart) / 86400000 / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function prevWeekKey(ms = Date.now()) { return weekKey(ms - 7 * 86400000); }

// Milidetik sampai Senin 00:00 WIB berikutnya
export function msToReset(ms = Date.now()) {
  const d = new Date(ms + WIB);
  const day = (d.getUTCDay() + 6) % 7;
  const nextMonday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 7);
  return nextMonday - (ms + WIB);
}

export function formatCountdown(ms) {
  const h = Math.floor(ms / 3600000);
  const d = Math.floor(h / 24);
  return d > 0 ? `${d} hari ${h % 24} jam` : `${h} jam ${Math.floor((ms % 3600000) / 60000)} menit`;
}

export class Leaderboard {
  constructor() {
    this.mode = 'loading'; // 'global' | 'local' | 'loading'
    this.uid = null;
    this.docs = new Map(); // id -> data
    this.listeners = new Set();
    this.canWrite = true;
    this.error = '';
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(); }

  async init() {
    const use = window.claude?.use;
    let db = null, user = null;
    if (typeof use === 'function') {
      try { [db, user] = await Promise.all([use('db'), use('user')]); } catch { db = null; }
    }
    if (db && user) this.uid = await user.id();
    if (!db || !this.uid) { this.startLocal(); return; }
    this.db = db;
    this.mode = 'global';
    const weeks = [weekKey(), prevWeekKey()];
    const timer = setTimeout(() => { this.error = 'Papan skor belum bisa dimuat. Coba lagi nanti.'; this.emit(); }, 10000);
    this.unsub = db.collection('scores').where('week', 'in', weeks).limit(1000).onSnapshot((snap) => {
      if (!snap.metadata.fromCache) { clearTimeout(timer); this.error = ''; }
      this.docs = new Map(snap.docs.map((d) => [d.id, d.data()]));
      this.emit();
    }, (e) => {
      clearTimeout(timer);
      this.error = e.code === 'revoked' ? '' : 'Papan skor tidak tersedia saat ini.';
      this.emit();
    });
    this.emit();
  }

  startLocal() {
    this.mode = 'local';
    this.uid = 'saya';
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) this.docs = new Map([['saya', JSON.parse(raw)]]);
    } catch { /* abaikan */ }
    this.emit();
  }

  myDoc() { return this.docs.get(this.uid) || null; }

  // Skor terbaik minggu ini untuk pemain ini
  myBest(game) {
    const d = this.myDoc();
    return d && d.week === weekKey() ? d.best?.[game] || 0 : 0;
  }

  // Kirim skor; hanya ditulis kalau rekor pribadi minggu ini. Mengembalikan {record, rank, total}.
  async submit(game, score, meta) {
    const week = weekKey();
    const cur = this.myDoc();
    let best = {}, prev = cur?.prev || null;
    if (cur && cur.week === week) best = { ...cur.best };
    else if (cur && cur.week === prevWeekKey()) prev = { week: cur.week, best: cur.best };
    const record = score > (best[game] || 0);
    if (record) {
      best[game] = score;
      const doc = { name: meta.name, level: meta.level, style: meta.style, skin: meta.skin, week, best, updatedAt: Date.now() };
      if (prev) doc.prev = prev;
      this.docs.set(this.uid, doc);
      if (this.mode === 'global') {
        try { await this.db.doc(`scores/${this.uid}`).set(doc); }
        catch (e) {
          this.canWrite = false;
          this.error = e.code === 'invalid_argument' ? 'Skormu tersimpan di perangkat ini saja: akunmu belum punya izin menulis papan skor.' : 'Skor belum terkirim. Coba lagi nanti.';
        }
      } else {
        try { localStorage.setItem(LOCAL_KEY, JSON.stringify(doc)); } catch { /* abaikan */ }
      }
      this.emit();
    }
    const rows = this.rows(game);
    const idx = rows.findIndex((r) => r.id === this.uid);
    return { record, rank: idx + 1, total: rows.length };
  }

  // Baris papan skor, terurut. game = 'combo'|'refleks'|'tali'; which = 'current'|'previous'
  rows(game, which = 'current') {
    const want = which === 'current' ? weekKey() : prevWeekKey();
    const out = [];
    for (const [id, d] of this.docs) {
      let best = null;
      if (d.week === want) best = d.best;
      else if (d.prev?.week === want) best = d.prev.best;
      if (!best) continue;
      const score = best[game] || 0;
      if (score > 0) out.push({ id, name: String(d.name || 'JAGOAN'), level: d.level || 1, style: d.style, skin: d.skin, score, me: id === this.uid });
    }
    out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return out;
  }

  top(game) { return this.rows(game)[0] || null; }
}
