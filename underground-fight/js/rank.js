// Poin rank & divisi untuk mode Ranked. Dipakai klien dan server (tanpa DOM).
// Rumus Elo: menang lawan yang lebih kuat memberi poin lebih banyak.

export const START_RANK = 1000;

export const DIVISIONS = [
  { id: 'anak-gang', name: 'Anak Gang', min: 0, color: '#b9b2c9' },
  { id: 'jagoan-pasar', name: 'Jagoan Pasar', min: 1100, color: '#33e1ff' },
  { id: 'preman-terminal', name: 'Preman Terminal', min: 1250, color: '#7aff5a' },
  { id: 'raja-wilayah', name: 'Raja Wilayah', min: 1450, color: '#ffd23f' },
  { id: 'legenda', name: 'Legenda Bawah Tanah', min: 1700, color: '#ff3fa4' },
];

export function divisionOf(points) {
  let d = DIVISIONS[0];
  for (const x of DIVISIONS) if (points >= x.min) d = x;
  return d;
}

export function nextDivision(points) {
  return DIVISIONS.find((x) => x.min > points) || null;
}

// result: 1 menang, 0.5 seri, 0 kalah
export function rankDelta(my, opp, result, k = 32) {
  const expected = 1 / (1 + 10 ** ((opp - my) / 400));
  return Math.round(k * (result - expected));
}

// Lawan bot: rating bot per kemampuan, faktor K lebih kecil, dan dibatasi di bawah Raja Wilayah.
// Dua divisi teratas hanya bisa dicapai lewat Ranked online melawan pemain sungguhan.
export const BOT_RATING = { mudah: 900, sedang: 1100, sulit: 1350 };
export const BOT_RANK_CAP = 1449;

export function botRankChange(points, tier, result) {
  const d = rankDelta(points, BOT_RATING[tier] ?? 1100, result, 16);
  const next = Math.max(0, Math.min(Math.max(points, BOT_RANK_CAP), points + d));
  return next - points;
}
