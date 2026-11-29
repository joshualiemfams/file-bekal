// Tes tanpa browser: node test/sim.mjs
import assert from 'node:assert/strict';
import { Match } from '../js/engine.js';
import { NPCS } from '../js/fighters.js';
import { createBot, botInput } from '../js/ai.js';
import { newProfile, playerDef, npcDef, addXp, xpToNext, allocate, buyItem, equipItem, ensureDaily, trackMissions, claimMission, MAX_LEVEL, STAT_CAP, trainingReward, fightReward } from '../js/progress.js';
import { ITEMS } from '../js/cosmetics.js';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

function run(m, bots, limit = 60 * 60 * 8) {
  let frames = 0;
  while (m.phase !== 'matchEnd' && frames < limit) {
    const [a, b] = m.fighters;
    m.update([bots[0] ? botInput(bots[0], a, b) : {}, bots[1] ? botInput(bots[1], b, a) : {}]);
    for (const f of m.fighters) {
      assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y), 'posisi valid');
      assert.ok(f.x >= 50 && f.x <= 910 && f.y <= 470, `posisi dalam arena (${f.x},${f.y})`);
    }
    frames++;
  }
  assert.equal(m.phase, 'matchEnd', 'pertandingan selesai');
  return frames;
}

// 1) Semua NPC lawan semua NPC, tiap level kesulitan
const table = {};
for (const A of NPCS) for (const B of NPCS) for (const lv of ['mudah', 'sedang', 'sulit']) {
  const m = new Match(npcDef(A, 10), npcDef(B, 10));
  const f = run(m, [createBot(lv, rng), createBot('sedang', rng)]);
  table[`${A.id} vs ${B.id} (${lv})`] = `menang=${m.result.winner} skor=${m.fighters[0].wins}-${m.fighters[1].wins} ${(f / 60).toFixed(0)}s`;
}
console.table(table);

// 2) Stats berpengaruh: level 60 dengan stats penuh vs level 1 (bot sama)
let wins = 0;
for (let i = 0; i < 10; i++) {
  const m = new Match(npcDef(NPCS[0], 60), npcDef(NPCS[0], 1));
  run(m, [createBot('sedang', rng), createBot('sedang', rng)]);
  if (m.result.winner === 0) wins++;
}
console.log(`Level 60 vs level 1 (bot setara): menang ${wins}/10`);
assert.ok(wins >= 6, 'stats lebih tinggi harus lebih sering menang');

// 3) Latihan samsak: samsak tidak bergerak, damage tercatat, selesai 30 detik
const p = newProfile({ name: 'tes', style: 'tinju', skin: '#e8a774', build: 'normal' });
const BAG = { bag: true, name: 'SAMSAK', hp: 1, speed: 0, jump: 0, weight: 0, scale: 1, look: {}, moves: { special: { cost: 999 } } };
const ms = new Match(playerDef(p), BAG, { training: 'samsak', roundTime: 30 });
const fr = run(ms, [createBot('sulit', rng), null]);
assert.equal(ms.fighters[1].x, 600, 'samsak tetap di tempat');
assert.ok(ms.fighters[0].stats.damage > 0, 'damage ke samsak tercatat');
console.log(`Samsak: ${ms.fighters[0].stats.damage} damage, combo ${ms.fighters[0].stats.maxCombo}, ${(fr / 60).toFixed(1)}s, XP ${trainingReward('samsak', ms.fighters[0].stats.damage, false).xp}`);

// 4) Latihan bertahan: pemain diam terus diserang -> selesai setelah 6 kali kena
const mt = new Match(playerDef(p), npcDef(NPCS[2], 1), { training: 'tahan', roundTime: 30 });
run(mt, [null, createBot('sparring', rng)]);
console.log(`Tahan (pemain diam): kena ${mt.fighters[0].stats.taken}, darah ${mt.fighters[0].hp}`);
assert.ok(mt.fighters[0].hp > 0, 'darah tidak habis saat latihan bertahan');

// 5) Progres: XP, level maks 100, poin stats, cap stats
const q = newProfile({ name: 'lvl', style: 'silat', skin: '#e8a774', build: 'slim' });
const ups = addXp(q, 10_000_000);
assert.equal(q.level, MAX_LEVEL, 'level maksimal 100');
assert.equal(q.points, (MAX_LEVEL - 1) * 2, 'poin stats 2 per level');
assert.deepEqual(addXp(q, 1000), [], 'tidak naik lagi setelah 100');
for (let i = 0; i < 100; i++) allocate(q, 'tenaga', 1);
assert.equal(q.stats.tenaga, STAT_CAP, 'stats dibatasi 60');
const gifts = ITEMS.filter((i) => i.price === 0 && i.level > 1).every((i) => q.owned.includes(i.id));
assert.ok(gifts, 'semua hadiah level didapat');
let total = 0; for (let L = 1; L < MAX_LEVEL; L++) total += xpToNext(L);
console.log(`Total XP ke level 100: ${total.toLocaleString('id-ID')} (≈ ${Math.round(total / fightReward('sedang', true, false, 2).xp)} kemenangan tingkat sedang)`);
let toTen = 0; for (let L = 1; L < 10; L++) toTen += xpToNext(L);
console.log(`XP ke level 10: ${toTen} (≈ ${Math.round(toTen / fightReward('sedang', true, false, 2).xp)} kemenangan)`);

// 6) Toko & misi
const r = newProfile({ name: 'toko', style: 'tinju', skin: '#e8a774', build: 'normal' });
assert.equal(buyItem(r, 'tato-naga').ok, false, 'tato naga terkunci level');
r.coins = 1000;
assert.equal(buyItem(r, 'kaos-hitam').ok, true);
assert.equal(r.coins, 850);
assert.ok(equipItem(r, 'kaos-hitam'));
const d = ensureDaily(r);
assert.equal(d.missions.length, 3);
trackMissions(r, { wins: 5, trainings: 5, hits: 100, maxCombo: 9, specials: 10, blocked: 50, kos: 5 });
assert.ok(claimMission(r, 0), 'misi bisa diklaim');
assert.equal(claimMission(r, 0), null, 'tidak bisa klaim dua kali');

console.log('OK');
