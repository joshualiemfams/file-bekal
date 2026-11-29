// Progres pemain: XP, level 1-100, poin stats, koin, misi harian.
// Logika murni; penyimpanan memakai localStorage untuk sekarang.
// Saat online (tahap 2) semua perhitungan ini pindah ke server agar tidak bisa dicurangi.
import { BASE, STYLES, NPCS } from './fighters.js';
import { composeLook, DEFAULT_EQUIP, STARTER_ITEMS, ITEMS, itemById } from './cosmetics.js';
import { START_RANK } from './rank.js';

export const MAX_LEVEL = 100;
export const POINTS_PER_LEVEL = 2;
export const STAT_CAP = 60;

export const STATS = [
  { id: 'tenaga', name: 'Tenaga', desc: 'Damage pukulan, tendangan, dan jurus', per: 0.005 },
  { id: 'darah', name: 'Darah', desc: 'Jumlah darah maksimal', per: 0.005 },
  { id: 'kecepatan', name: 'Kecepatan', desc: 'Kecepatan jalan dan lompat', per: 0.0025 },
  { id: 'jurus', name: 'Jurus', desc: 'Isi meter jurus lebih cepat', per: 0.008 },
];

const BUILD_SCALE = { slim: 0.96, normal: 1, big: 1.08 };

// XP yang dibutuhkan untuk naik dari level L ke L+1
// Level 2 butuh beberapa aktivitas, level 10 beberapa hari, level 100 kira-kira setahun main rutin.
export const xpToNext = (L) => (L >= MAX_LEVEL ? Infinity : 200 + 80 * L + 4 * L * L);

export function statBonus(stats) {
  const b = {};
  for (const s of STATS) b[s.id] = 1 + (stats[s.id] || 0) * s.per;
  return b;
}

// Buat definisi petarung untuk engine dari gaya + stats + tampilan
export function buildFighterDef({ name, style, stats, look, build, level }) {
  const st = STYLES[style];
  const b = statBonus(stats);
  const moves = {};
  for (const [k, m] of Object.entries(st.moves)) {
    moves[k] = { ...m, dmg: Math.round(m.dmg * b.tenaga), meter: m.meter * b.jurus };
  }
  return {
    id: style, name, level, special: st.special, style,
    hp: Math.round(BASE.hp * b.darah), speed: BASE.speed * b.kecepatan, jump: BASE.jump * (1 + (b.kecepatan - 1) * 0.5),
    weight: BASE.weight, scale: BUILD_SCALE[build] || 1, meterGain: b.jurus,
    look: { ...look, build }, moves,
  };
}

// ---------- Profil ----------
const KEY = 'ufn_profile_v1';

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function newProfile({ name, style, skin, build }) {
  return {
    v: 1, name: name.slice(0, 14).toUpperCase(), style, skin, build,
    level: 1, xp: 0, points: 0, coins: 200, rank: START_RANK,
    stats: { tenaga: 0, darah: 0, kecepatan: 0, jurus: 0 },
    owned: [...STARTER_ITEMS], equip: { ...DEFAULT_EQUIP },
    record: { win: 0, lose: 0, draw: 0, trainings: 0 },
    daily: null,
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || p.v !== 1) return null;
    if (typeof p.rank !== 'number') p.rank = START_RANK; // profil lama
    return p;
  } catch { return null; }
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}

export function resetProfile() {
  try { localStorage.removeItem(KEY); } catch { /* abaikan */ }
}

// equal = true: mode Ranked, stats semua pemain disamakan (hanya skill yang menentukan)
export function playerDef(p, { equal = false } = {}) {
  return buildFighterDef({ name: p.name, style: p.style, stats: equal ? {} : p.stats, look: composeLook(p), build: p.build, level: p.level });
}

// NPC dengan level tertentu: poin dibagi otomatis sesuai karakternya
export function npcDef(npc, level, { equal = false } = {}) {
  const total = (level - 1) * POINTS_PER_LEVEL;
  const biasSum = Object.values(npc.statBias).reduce((a, b) => a + b, 0);
  const stats = {};
  for (const s of STATS) stats[s.id] = Math.min(STAT_CAP, Math.floor((total * (npc.statBias[s.id] || 0)) / biasSum));
  return buildFighterDef({ name: npc.name, style: npc.style, stats: equal ? {} : stats, look: npc.look, build: npc.build, level });
}

// ---------- XP, level, hadiah ----------
export function addXp(p, amount) {
  const ups = [];
  if (p.level >= MAX_LEVEL) return ups;
  p.xp += Math.round(amount);
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    p.points += POINTS_PER_LEVEL;
    const coins = 50 + p.level * 5;
    p.coins += coins;
    // kosmetik hadiah level
    const gifts = ITEMS.filter((i) => i.price === 0 && i.level === p.level && !p.owned.includes(i.id));
    for (const g of gifts) p.owned.push(g.id);
    ups.push({ level: p.level, coins, gifts: gifts.map((g) => g.name) });
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
  return ups;
}

export function allocate(p, statId, delta) {
  const cur = p.stats[statId] || 0;
  if (delta > 0 && (p.points <= 0 || cur >= STAT_CAP)) return false;
  if (delta < 0) return false; // poin permanen; reset lewat resetStats
  p.stats[statId] = cur + 1;
  p.points--;
  return true;
}

export const RESET_COST = 300;
export function resetStats(p) {
  const spent = Object.values(p.stats).reduce((a, b) => a + b, 0);
  if (!spent || p.coins < RESET_COST) return false;
  p.coins -= RESET_COST;
  p.points += spent;
  for (const k of Object.keys(p.stats)) p.stats[k] = 0;
  return true;
}

export function buyItem(p, id) {
  const it = itemById(id);
  if (!it || p.owned.includes(id)) return { ok: false, msg: 'Sudah dimiliki.' };
  if (p.level < it.level) return { ok: false, msg: `Butuh level ${it.level}.` };
  if (it.reward) return { ok: false, msg: 'Hanya untuk juara papan skor Blackjack mingguan.' };
  if (it.price === 0) return { ok: false, msg: `Hadiah otomatis di level ${it.level}.` };
  if (p.coins < it.price) return { ok: false, msg: `Koin kurang ${it.price - p.coins}.` };
  p.coins -= it.price;
  p.owned.push(id);
  return { ok: true };
}

export function equipItem(p, id) {
  const it = itemById(id);
  if (!it || !p.owned.includes(id)) return false;
  p.equip[it.slot] = id;
  return true;
}

// ---------- Hadiah pertandingan & latihan ----------
export const TIERS = [
  { id: 'mudah', name: 'Mudah', offset: -3, ai: 'mudah', xpWin: 90, xpLose: 35, coinWin: 30, coinLose: 8 },
  { id: 'sedang', name: 'Sedang', offset: 0, ai: 'sedang', xpWin: 140, xpLose: 50, coinWin: 50, coinLose: 12 },
  { id: 'sulit', name: 'Sulit', offset: 5, ai: 'sulit', xpWin: 220, xpLose: 70, coinWin: 85, coinLose: 18 },
];

export function fightReward(tier, won, draw, roundsWon) {
  const t = TIERS.find((x) => x.id === tier) || TIERS[1];
  const xp = (won ? t.xpWin : draw ? (t.xpWin + t.xpLose) / 2 : t.xpLose) + roundsWon * 15;
  const coins = won ? t.coinWin : draw ? t.coinLose * 2 : t.coinLose;
  return { xp: Math.round(xp), coins };
}

export const TRAINING_BONUS_PER_DAY = 3;

// score = skor minigame. Skala per minigame supaya permainan bagus memberi XP setara.
const TRAIN_SCALE = { combo: 150, refleks: 35, tali: 4.4 };
export const TRAINING_XP_CAP = 120;
export function trainingReward(kind, score, bonus) {
  const base = 15 + score / (TRAIN_SCALE[kind] || 50);
  const xp = Math.round(Math.min(TRAINING_XP_CAP, base) * (bonus ? 2 : 1));
  const coins = Math.round(8 + Math.min(30, xp / 8));
  return { xp, coins };
}

// ---------- Misi harian ----------
const MISSION_POOL = [
  { id: 'menang', text: 'Menang {n} kali di mode Tarung', n: [2, 3], key: 'wins', xp: 150, coins: 120 },
  { id: 'latihan', text: 'Selesaikan {n} sesi latihan', n: [2, 3], key: 'trainings', xp: 120, coins: 100 },
  { id: 'kena', text: 'Daratkan {n} serangan', n: [40, 60], key: 'hits', xp: 120, coins: 100 },
  { id: 'combo', text: 'Buat combo {n} hit', n: [3, 4], key: 'maxCombo', max: true, xp: 150, coins: 120 },
  { id: 'jurus', text: 'Keluarkan jurus {n} kali', n: [4, 6], key: 'specials', xp: 120, coins: 100 },
  { id: 'tahan', text: 'Tahan {n} serangan lawan', n: [15, 25], key: 'blocked', xp: 120, coins: 100 },
  { id: 'ko', text: 'Menang dengan K.O. {n} kali', n: [1, 2], key: 'kos', xp: 160, coins: 130 },
];

function seeded(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

export function ensureDaily(p) {
  const d = today();
  if (p.daily && p.daily.date === d) return p.daily;
  const rng = seeded(d + p.name);
  const pool = [...MISSION_POOL];
  const missions = [];
  while (missions.length < 3) {
    const m = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const n = m.n[Math.floor(rng() * m.n.length)];
    missions.push({ id: m.id, text: m.text.replace('{n}', n), key: m.key, max: !!m.max, target: n, progress: 0, xp: m.xp, coins: m.coins, claimed: false });
  }
  p.daily = { date: d, missions, trainingsToday: 0 };
  return p.daily;
}

// delta: {wins, trainings, hits, maxCombo, specials, blocked, kos}
export function trackMissions(p, delta) {
  const daily = ensureDaily(p);
  for (const m of daily.missions) {
    const v = delta[m.key] || 0;
    if (!v || m.claimed) continue;
    m.progress = Math.min(m.target, m.max ? Math.max(m.progress, v) : m.progress + v);
  }
}

export function claimMission(p, idx) {
  const m = ensureDaily(p).missions[idx];
  if (!m || m.claimed || m.progress < m.target) return null;
  m.claimed = true;
  p.coins += m.coins;
  const ups = addXp(p, m.xp);
  return { xp: m.xp, coins: m.coins, ups };
}

export { NPCS };
