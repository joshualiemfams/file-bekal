// Tes tanpa browser: node test/sim.mjs
import assert from 'node:assert/strict';
import { Match } from '../js/engine.js';
import { NPCS } from '../js/fighters.js';
import { createBot, botInput } from '../js/ai.js';
import { newProfile, playerDef, npcDef, addXp, xpToNext, allocate, buyItem, equipItem, ensureDaily, trackMissions, claimMission, MAX_LEVEL, STAT_CAP, trainingReward, fightReward } from '../js/progress.js';
import { ITEMS } from '../js/cosmetics.js';
import { createMinigame } from '../js/minigames.js';
import { Leaderboard, weekKey, prevWeekKey, msToReset } from '../js/leaderboard.js';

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
console.log(`Engine samsak: ${ms.fighters[0].stats.damage} damage, ${(fr / 60).toFixed(1)}s`);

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
const gifts = ITEMS.filter((i) => i.price === 0 && i.level > 1 && !i.reward).every((i) => q.owned.includes(i.id));
assert.ok(!q.owned.includes('jaket-raja-meja'), 'hadiah blackjack tidak didapat dari level');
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


// 7) Minigame: pemain sempurna vs pemain diam
const fxStub = { pop() {}, hit() {}, block() {}, dust() {}, shake: 0 };
const sfxStub = new Proxy({}, { get: () => () => {} });
const keys = { punch: 'J', kick: 'K', block: 'S', dodge: 'SPASI', up: 'W' };
const ctxMG = () => ({ playerDef: playerDef(p), bagDef: BAG, npcDefPick: npcDef(NPCS[0], 1), fx: fxStub, sfx: sfxStub, keys, rng });
const blank = () => ({ punch: false, kick: false, block: false, up: false, dodge: false });

function play(id, brain, limit = 60 * 60 * 10) {
  const mg = createMinigame(id, ctxMG());
  let f = 0;
  while (!mg.done && f < limit) { const pressed = brain(mg); mg.update({ held: pressed, pressed }); f++; }
  assert.ok(mg.done, `${id} selesai`);
  return { mg, sec: f / 60 };
}
const idle = () => blank();
const perfectCombo = (mg) => {
  const pr = blank();
  for (const n of mg.notes) if (!n.judged && n.t === mg.frame + 1) pr[n.type] = true;
  return pr;
};
const perfectRefleks = (mg) => { const pr = blank(); if (mg.phase === 'tell' && mg.pt === 9) pr[mg.kind] = true; return pr; };
const perfectTali = (mg) => {
  const pr = blank();
  const step = (Math.PI * 2) / mg.period;
  const toBottom = (Math.PI * 2 - (mg.theta % (Math.PI * 2))) / step;
  if (mg.air === 0 && mg.pause <= 0 && Math.abs(toBottom - 13) < 0.5) pr.up = true;
  return pr;
};
const report = {};
for (const [id, brain] of [['combo', perfectCombo], ['refleks', perfectRefleks], ['tali', perfectTali]]) {
  const good = play(id, brain, 60 * 60 * 3);
  const bad = play(id, idle);
  const xpGood = trainingReward(id, good.mg.score, false).xp, xpBad = trainingReward(id, bad.mg.score, false).xp;
  report[id] = { 'skor (main bagus)': good.mg.score, 'XP bagus': xpGood, 'skor (diam)': bad.mg.score, 'XP diam': xpBad, 'durasi diam (dtk)': bad.sec.toFixed(0) };
  assert.ok(good.mg.score > bad.mg.score * 5 + 100, `${id}: main bagus jauh lebih tinggi`);
}
console.table(report);
// Menekan tombol asal-asalan di Combo Kilat tidak menguntungkan
const spam = play('combo', (mg) => { const pr = blank(); if (mg.frame % 3 === 0) pr.punch = true; return pr; });
console.log(`Combo Kilat dipencet asal: skor ${spam.mg.score}, berhenti setelah ${spam.sec.toFixed(0)} dtk`);
assert.ok(spam.mg.score < report.combo['skor (main bagus)'] / 4, 'spam tidak menguntungkan');

// 8) Kecepatan naik level: satu sesi latihan terbaik dengan bonus tidak boleh lebih dari level 2
const fresh = newProfile({ name: 'baru', style: 'tinju', skin: '#e8a774', build: 'normal' });
addXp(fresh, trainingReward('combo', 1e9, true).xp);
console.log(`Satu latihan maksimal (bonus x2) dari level 1 -> level ${fresh.level}`);
assert.ok(fresh.level <= 2, 'tidak naik level terlalu cepat');

// 9) Papan skor mingguan
const t0 = Date.UTC(2026, 10, 29, 16, 59); // Minggu 23:59 WIB
assert.notEqual(weekKey(t0), weekKey(t0 + 2 * 60000), 'minggu berganti Senin 00:00 WIB');
assert.equal(prevWeekKey(t0 + 2 * 60000), weekKey(t0));
assert.ok(msToReset(t0) <= 60000 && msToReset(t0) > 0, 'hitung mundur reset');
const lb = new Leaderboard(); lb.mode = 'local'; lb.uid = 'saya';
lb.docs.set('lain1', { name: 'A', level: 3, week: weekKey(), best: { combo: 5000 } });
lb.docs.set('lain2', { name: 'B', level: 5, week: prevWeekKey(), best: { combo: 99999 } });
let res = await lb.submit('combo', 3000, { name: 'SAYA', level: 2, style: 'tinju', skin: '#fff' });
assert.deepEqual([res.record, res.rank, res.total], [true, 2, 2], 'skor minggu lalu tidak ikut');
res = await lb.submit('combo', 1000, { name: 'SAYA', level: 2 });
assert.equal(res.record, false, 'skor lebih rendah tidak menimpa rekor');
res = await lb.submit('combo', 8000, { name: 'SAYA', level: 2 });
assert.equal(res.rank, 1, 'skor tertinggi jadi nomor 1');
assert.equal(lb.rows('combo', 'previous')[0].name, 'B', 'juara minggu lalu tercatat');

// 10) Mode Ranked: stats disamakan
const strong = newProfile({ name: 'kuat', style: 'tinju', skin: '#fff', build: 'normal' });
addXp(strong, 5_000_000);
for (let i = 0; i < 60; i++) { allocate(strong, 'tenaga', 1); allocate(strong, 'darah', 1); }
const weak = newProfile({ name: 'lemah', style: 'tinju', skin: '#fff', build: 'normal' });
const rs = playerDef(strong, { equal: true }), rw = playerDef(weak, { equal: true });
assert.equal(rs.hp, rw.hp, 'darah sama di Ranked');
assert.equal(rs.moves.punch.dmg, rw.moves.punch.dmg, 'damage sama di Ranked');
assert.ok(playerDef(strong).hp > playerDef(weak).hp, 'mode Bebas tetap memakai stats');
assert.equal(npcDef(NPCS[0], 80, { equal: true }).hp, rw.hp, 'NPC juga disamakan');

// 11) Rank & divisi
const { divisionOf, rankDelta, botRankChange, BOT_RANK_CAP } = await import('../js/rank.js');
assert.equal(divisionOf(1000).name, 'Anak Gang');
assert.equal(divisionOf(1460).name, 'Raja Wilayah');
assert.ok(rankDelta(1000, 1400, 1) > rankDelta(1000, 1000, 1), 'menang lawan kuat lebih banyak');
assert.ok(rankDelta(1400, 1000, 0) < rankDelta(1000, 1000, 0), 'kalah dari lawan lemah lebih rugi');
let rp = 1000;
for (let i = 0; i < 500; i++) rp += botRankChange(rp, 'sulit', 1);
assert.equal(rp, BOT_RANK_CAP, 'lawan bot tidak bisa melewati batas');
console.log(`Rank: 500x menang lawan bot sulit -> ${rp} (${divisionOf(rp).name})`);

// 12) Turnamen: jadwal, bracket, juara 3, hadiah
const T = await import('../js/tournament.js');
const sch = T.schedule(Date.UTC(2026, 11, 1, 12, 50)); // 1 Des 19.50 WIB (masa check-in)
assert.equal(sch.id, 'kecil-2026-12-01'); assert.equal(sch.phase, 'checkin');
assert.equal(T.schedule(Date.UTC(2026, 11, 1, 2, 0)).phase, 'registration');
assert.equal(T.schedule(Date.UTC(2026, 11, 2, 2, 0)).id, 'kecil-2026-12-03', 'kelas kecil: 2 hari kemudian');
const sb = T.schedule(Date.UTC(2026, 11, 5, 13, 0), T.CLASSES.besar); // Sabtu 5 Des 20.00 WIB
assert.equal(sb.id, 'besar-2026-12-05'); assert.equal(sb.phase, 'registration');
assert.equal(T.schedule(Date.UTC(2026, 11, 6, 2, 0), T.CLASSES.besar).id, 'besar-2026-12-12', 'kelas besar: seminggu sekali');
assert.equal(T.classOf('kecil-2026-12-01').slots, 16); assert.equal(T.classOf('besar-2026-12-05').slots, 32);
const ek = T.economics(10, T.CLASSES.kecil); assert.equal(ek.margin, 45000); assert.equal(ek.breakEven, 7);
assert.equal(T.schedule(Date.UTC(2026, 11, 1, 14, 0)).phase, 'started');
assert.deepEqual(T.seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
const eco = T.economics(32); assert.equal(eco.margin, 250000); assert.equal(eco.breakEven, 16);
for (let n = 2; n <= 32; n++) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, rank: 1000 + Math.floor(rng() * 600) }));
  const br = T.buildBracket(players);
  let guard = 0;
  while (!T.isFinished(br) && guard++ < 100) {
    const ready = T.allMatches(br).filter((m) => m.status === 'ready');
    assert.ok(ready.length, `n=${n}: selalu ada pertandingan yang bisa dimainkan`);
    for (const m of ready) T.reportResult(br, m.id, rng() < 0.5 ? m.a : m.b);
  }
  const st = T.standings(br);
  assert.ok(st, `n=${n}: turnamen selesai`);
  assert.equal(new Set(st.map((x) => x.id)).size, st.length, 'juara berbeda-beda');
  assert.equal(st.length, n >= 3 ? 3 : 2, `n=${n}: jumlah juara`);
  const played = T.allMatches(br).filter((m) => m.how === 'selesai').length;
  assert.equal(played, n - 1 + (n >= 4 ? 1 : 0), `n=${n}: jumlah pertandingan (gugur + perebutan juara 3)`);
  if (n === 32) {
    const top = [...players].sort((a, b) => b.rank - a.rank);
    assert.ok(br.rounds[0].some((m) => m.a === top[0].id && m.b === top[31].id), 'unggulan 1 lawan unggulan 32');
  }
}
const pay = T.payouts((() => { const b = T.buildBracket([{ id: 'a', rank: 1 }, { id: 'b', rank: 2 }, { id: 'c', rank: 3 }, { id: 'd', rank: 4 }]); for (const m of T.allMatches(b).filter((x) => x.status === 'ready')) T.reportResult(b, m.id, m.a); for (const m of T.allMatches(b).filter((x) => x.status === 'ready')) T.reportResult(b, m.id, m.a); return b; })());
assert.deepEqual(pay.map((x) => x.amount), [100000, 80000, 50000]);
console.log('Turnamen: bracket 2-32 peserta, bye, perebutan juara 3, hadiah: OK');

// 13) Blackjack arcade (chip virtual)
const BJ = await import('../js/blackjack.js');
const C = (r) => ({ r, s: '♠' });
assert.deepEqual(BJ.handValue([C('A'), C('K')]), { total: 21, soft: true });
assert.deepEqual(BJ.handValue([C('A'), C('A'), C('9')]), { total: 21, soft: true });
assert.deepEqual(BJ.handValue([C('A'), C('9'), C('5')]), { total: 15, soft: false });
assert.ok(BJ.isBlackjack([C('A'), C('Q')]) && !BJ.isBlackjack([C('7'), C('7'), C('7')]));
// strategi dasar sederhana: berdiri di 17+, atau 12-16 bila dealer menunjukkan 2-6
let shoe = null, net = 0, hands = 200000, bjCount = 0;
for (let i = 0; i < hands; i++) {
  const r = new BJ.BlackjackRound(shoe, 10, rng); shoe = r.shoe;
  const up = BJ.cardValue(r.dealer[0]);
  while (r.state === 'player') {
    const v = BJ.handValue(r.player).total;
    if (v === 11 && r.player.length === 2) r.double();
    else if (v >= 17 || (v >= 12 && up >= 2 && up <= 6)) r.stand();
    else r.hit();
  }
  if (r.result.outcome === 'blackjack') bjCount++;
  assert.ok(BJ.handValue(r.dealer).total >= 17 || r.result.outcome === 'bust' || BJ.isBlackjack(r.player) || BJ.isBlackjack(r.dealer), 'dealer main sampai 17');
  net += r.result.payout - r.bet;
}
const edge = (net / (hands * 10)) * 100;
console.log(`Blackjack: ${hands} tangan, hasil rata-rata ${edge.toFixed(2)}% per taruhan, blackjack ${(bjCount / hands * 100).toFixed(1)}%`);
assert.ok(edge > -5 && edge < 1, 'peluang wajar seperti blackjack sungguhan');
assert.ok(bjCount / hands > 0.04 && bjCount / hands < 0.055, 'frekuensi blackjack wajar (~4,7%)');
const prof = { chips: 120 };
assert.equal(BJ.dailyRefill(prof, '2026-11-29'), 880); assert.equal(prof.chips, 1000);
assert.equal(BJ.dailyRefill(prof, '2026-11-29'), 0, 'isi ulang sekali sehari');
prof.chips = 5000; assert.equal(BJ.dailyRefill(prof, '2026-11-30'), 0, 'tidak isi ulang bila masih banyak');

// 14) Format turnamen lebih panjang: menang 3 ronde, 90 detik, darah +30%
const { TOURNAMENT_FORMAT } = await import('../js/engine.js');
const mtour = new Match(npcDef(NPCS[0], 1, { equal: true }), npcDef(NPCS[1], 1, { equal: true }), TOURNAMENT_FORMAT);
assert.equal(mtour.fighters[0].hp, 1300); assert.equal(mtour.timer, 90 * 60);
const fT = run(mtour, [createBot('sedang', rng), createBot('sedang', rng)], 60 * 60 * 20);
assert.ok(Math.max(mtour.fighters[0].wins, mtour.fighters[1].wins) >= 3 || mtour.round >= mtour.maxRounds, 'butuh 3 kemenangan ronde');
const mreg = new Match(npcDef(NPCS[0], 1, { equal: true }), npcDef(NPCS[1], 1, { equal: true }));
const fR = run(mreg, [createBot('sedang', rng), createBot('sedang', rng)]);
console.log(`Durasi (bot vs bot): biasa ${(fR / 60).toFixed(0)} dtk, turnamen ${(fT / 60).toFixed(0)} dtk (${mtour.round} ronde)`);

console.log('OK');
