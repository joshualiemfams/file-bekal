// Identitas pemain: akun Supabase (terverifikasi) atau tamu (data dari klien, dibersihkan dulu).
import { STYLES } from '../../js/fighters.js';
import { START_RANK } from '../../js/rank.js';

const BUILDS = ['slim', 'normal', 'big'];
const LOOK_WORDS = {
  hair: ['cepak', 'botak', 'spiky', 'kuncir', 'mohawk'],
  head: ['none', 'ikat', 'bandana', 'kupluk'],
  face: ['none', 'kumis', 'jenggot', 'plester', 'kacamata'],
  top: ['none', 'kaos', 'singlet', 'silat', 'jaket'],
  hands: ['perban', 'tinju', 'kosong'],
  feet: ['sandal', 'nyeker', 'sepatu'],
  tattoo: ['none', 'bintang', 'mawar', 'tribal', 'ibu', 'naga', 'mahkota'],
};
const LOOK_COLORS = ['skin', 'hairColor', 'headColor', 'topColor', 'shorts', 'trim', 'handsColor', 'feetColor', 'accent'];
const HEX = /^#[0-9a-fA-F]{6}$/;

export function cleanName(v) {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9 ._-]/g, '').trim().slice(0, 14);
  return s || 'JAGOAN';
}

export function cleanProfile(p = {}) {
  const look = {};
  const src = p.look && typeof p.look === 'object' ? p.look : {};
  for (const [k, words] of Object.entries(LOOK_WORDS)) if (words.includes(src[k])) look[k] = src[k];
  for (const k of LOOK_COLORS) if (HEX.test(src[k] || '')) look[k] = src[k];
  if (!look.skin) look.skin = '#e8a774';
  return {
    name: cleanName(p.name),
    style: STYLES[p.style] ? p.style : 'tinju',
    build: BUILDS.includes(p.build) ? p.build : 'normal',
    level: Math.max(1, Math.min(100, Math.floor(Number(p.level) || 1))),
    look,
  };
}

// Mengembalikan { uid, verified, profile, rank }
export async function identify(env, token, guestProfile, guestRank) {
  if (token && env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    try {
      const u = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      });
      if (u.ok) {
        const user = await u.json();
        const row = await fetchProfile(env, user.id);
        if (row) {
          return { uid: user.id, verified: true, rank: row.rank ?? START_RANK, profile: cleanProfile(row) };
        }
      }
    } catch { /* jatuh ke mode tamu */ }
  }
  // tamu: rank dari HP dipakai hanya untuk mencari lawan yang setara (tidak disimpan di server)
  const r = Math.round(Number(guestRank));
  return { uid: null, verified: false, rank: Number.isFinite(r) ? Math.max(0, Math.min(3000, r)) : START_RANK, profile: cleanProfile(guestProfile) };
}

async function fetchProfile(env, uid) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}&select=name,style,build,look,level,rank`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  if (!r.ok) return null;
  const rows = await r.json();
  return rows[0] || null;
}

// Simpan hasil Ranked: poin rank & riwayat (lewat fungsi SQL record_match)
export async function recordMatch(env, payload) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return false;
  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/record_match`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return r.ok;
  } catch { return false; }
}
