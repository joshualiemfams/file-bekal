// Uji turnamen end-to-end (mode uji coba): 8 pemain bot daftar, check-in, bracket berjalan otomatis
// lewat server pertandingan, satu pemain tidak hadir (WO), sampai juara 1-3 dan hadiah.
// Jalankan server dulu (npm run dev, dengan .dev.vars TOURNAMENT_DEV=1) lalu: node test/tournament.test.mjs
import assert from 'node:assert/strict';
import { RemoteMatch, packInput } from '../../js/netcode.js';
import { buildFighterDef } from '../../js/progress.js';
import { createBot, botInput } from '../../js/ai.js';
import { CLASSES, BOT_PRIZE_STATUS } from '../../js/tournament.js';

const HTTP = process.env.SERVER_HTTP || 'http://localhost:8787';
const WS = HTTP.replace(/^http/, 'ws');
const CLS = CLASSES[process.env.TCLASS || 'besar'];
const N = Number(process.env.N || 8);
const TID = `${CLS.id}-uji-` + Date.now().toString(36);
const api = async (path, body) => {
  const r = await fetch(`${HTTP}/tournament${path}?id=${TID}`, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  return r.json();
};
const open = (url) => new Promise((res, rej) => { const ws = new WebSocket(url); ws.onopen = () => res(ws); ws.onerror = () => rej(new Error(url)); });

async function playMatch(a, level) {
  const ws = await open(`${WS}/match/${a.matchId}?key=${a.key}`);
  const bot = createBot(level);
  let rm = null, side = 0, last = -1;
  return new Promise((resolve) => {
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'start') { side = m.you; rm = new RemoteMatch(...m.players.map((p) => buildFighterDef({ ...p, stats: {} }))); }
      else if (m.t === 's' && rm) {
        rm.apply(m);
        const b = packInput(botInput(bot, rm.fighters[side], rm.fighters[1 - side]));
        if (b !== last) { ws.send(JSON.stringify({ t: 'i', b })); last = b; }
      } else if (m.t === 'end') { ws.close(); resolve(m.winner === side); }
    };
  });
}

async function player(i, opts = {}) {
  const name = `BOT ${i}`;
  const reg = await api('/register', { profile: { name, style: ['tinju', 'silat', 'jalanan'][i % 3] }, rank: 1000 + i * 40, adult: true });
  assert.ok(reg.entryId, `daftar ${name}: ${JSON.stringify(reg)}`);
  if (!opts.noCheckin) assert.equal((await api('/checkin', { entryId: reg.entryId })).ok, true);
  const live = await open(`${WS}/tournament/live?id=${TID}&entry=${reg.entryId}`);
  const played = [];
  live.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'yourMatch' && !played.includes(m.matchId)) {
      played.push(m.matchId);
      if (opts.noShow) return; // tidak masuk arena
      await playMatch(m, i % 2 ? 'sulit' : 'sedang');
    }
  };
  return { name, entryId: reg.entryId, live, played };
}

const t0 = Date.now();
// BOT 2: check-in tapi tidak masuk arena. BOT 5: bayar tapi tidak check-in. Keduanya diganti bot pengganti.
const players = await Promise.all(Array.from({ length: N }, (_, i) => player(i, { noShow: i === 2, noCheckin: i === 5 })));
let info = await api('');
assert.equal(info.registered, N); assert.equal(info.checkedIn, N - 1); assert.equal(info.status, 'open');
const st = await api('/dev/start', {});
assert.equal(st.status, 'running');

// penonton: tanpa entry, menonton satu pertandingan live
const spectate = (async () => {
  let live = null;
  for (let i = 0; i < 20 && !live; i++) {
    const cur = await api('');
    live = cur.bracket?.rounds.flatMap((r) => r.matches).find((m) => m.status === 'live' && m.watch);
    if (!live) await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(live, 'ada pertandingan live untuk ditonton');
  assert.ok(!JSON.stringify(live).includes('key'), 'kunci pemain tidak bocor ke penonton');
  const ws = await open(`${WS}/match/${live.watch}?watch=1`);
  const got = { start: null, snaps: 0, end: null };
  await new Promise((resolve) => {
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'start') got.start = m;
      else if (m.t === 's') { got.snaps++; if (got.snaps === 1) ws.send(JSON.stringify({ t: 'i', b: 255 })); } // tombol dari penonton diabaikan
      else if (m.t === 'end') { got.end = m; resolve(); }
    };
    ws.onclose = () => resolve();
  });
  assert.equal(got.start?.you, -1, 'penonton tidak punya sisi');
  assert.ok(got.snaps > 100, `penonton menerima siaran (${got.snaps} snapshot)`);
  assert.ok(got.end, 'penonton menerima hasil');
  return `${live.a} vs ${live.b}: ${got.snaps} snapshot`;
})();

for (let i = 0; i < 400; i++) {
  info = await api('');
  if (info.status === 'done') break;
  await new Promise((r) => setTimeout(r, 1500));
}
console.log(`Penonton menonton ${await spectate}: OK`);
assert.equal(info.status, 'done', 'turnamen selesai');
assert.deepEqual(info.payouts.map((p) => p.amount), CLS.prizes);
// publik hanya melihat nama & nominal; status pembayaran hanya untuk juara itu sendiri
for (const p of info.payouts) assert.deepEqual(Object.keys(p).sort(), ['amount', 'name', 'place'], 'info publik tanpa status hadiah');
assert.ok(!JSON.stringify(info).includes(BOT_PRIZE_STATUS), 'status hadiah bot tidak tampil publik');
const mine = async (entryId) => (await (await fetch(`${HTTP}/tournament?id=${TID}&entry=${entryId}`)).json()).you;
for (const p of info.payouts) {
  const you = await mine(players.find((x) => x.name === p.name).entryId);
  p.bot = you.bot;
  if (you.bot) assert.equal(you.prize, null, 'peserta yang digantikan bot tidak mendapat hadiah');
  else assert.deepEqual(you.prize, { place: p.place, amount: p.amount, status: 'menunggu data pencairan' });
}
// bot pengganti
const allM = [...info.bracket.rounds.flatMap((r) => r.matches), info.bracket.bronze];
assert.ok(!JSON.stringify(info.bracket).includes('(bot)'), 'bagan memakai nama pendaftar');
for (const n of ['BOT 2', 'BOT 5']) {
  const ms = allM.filter((m) => m.a === n || m.b === n);
  assert.ok(ms.length >= 1, `${n} ada di bagan`);
  assert.ok(ms.every((m) => m.how !== 'wo'), `${n}: dimainkan bot, bukan WO`);
}
assert.ok(players[2].played.length >= 1, 'BOT 2 sempat dipanggil ke arena');
assert.equal(players[5].played.length, 0, 'yang tidak check-in tidak dipanggil');
// juara 1 manusia mengisi e-wallet (tanpa KTP); pemain lain tidak bisa mengisi untuk juara
const human = info.payouts.find((p) => !p.bot);
assert.ok(human, 'ada juara manusia');
const champ = players.find((p) => p.name === human.name);
const loser = players.find((p) => !info.payouts.some((x) => x.name === p.name) && p.name !== 'BOT 2' && p.name !== 'BOT 5');
const botChamp = info.payouts.find((p) => p.bot);
if (botChamp) {
  const owner = players.find((p) => p.name === botChamp.name);
  assert.ok((await api('/payout-info', { entryId: owner.entryId, method: 'DANA', number: '081234567890', owner: 'Tidak Hadir' })).error, 'hadiah posisi bot tidak bisa dicairkan');
  console.log(`  Bot pengganti meraih juara ${botChamp.place}: hadiah tidak dibayarkan: OK`);
}
assert.ok((await api('/payout-info', { entryId: loser.entryId, method: 'DANA', number: '081234567890', owner: 'Orang Lain' })).error);
assert.ok((await api('/payout-info', { entryId: champ.entryId, method: 'DANA', number: '0812-3456-7890', owner: 'Si Juara' })).ok);
info = await api('');
assert.equal((await mine(champ.entryId)).prize.status, 'diproses');
assert.ok(!JSON.stringify(info).includes('081234567890'), 'nomor e-wallet tidak bocor ke info publik');
assert.equal(new Set(info.standings.map((s) => s.name)).size, 3);
assert.ok(info.bracket.bronze.status === 'done', 'perebutan juara 3 dimainkan');
console.log(`${CLS.name}, ${N} pemain, selesai dalam ${((Date.now() - t0) / 1000).toFixed(0)} dtk`);
for (const r of info.bracket.rounds) console.log(`  ${r.name}: ${r.matches.map((m) => `${m.a} vs ${m.b} -> ${m.winner}${m.how === 'wo' ? ' (WO)' : ''}`).join(' | ')}`);
console.log(`  Perebutan juara 3: ${info.bracket.bronze.a} vs ${info.bracket.bronze.b} -> ${info.bracket.bronze.winner}`);
console.log(`  Juara: ${info.payouts.map((p) => `${p.place}. ${p.name} Rp${p.amount.toLocaleString('id-ID')} ${p.bot ? ' (bot, tidak dibayarkan)' : ''}`).join(', ')}`);
for (const p of players) p.live.close();

// Batal bila peserta kurang dari minimal (uji coba: minimal 2) -> HTM dikembalikan
const TID2 = TID + '-sepi';
const reg = await (await fetch(`${HTTP}/tournament/register?id=${TID2}`, { method: 'POST', body: JSON.stringify({ profile: { name: 'SENDIRI' }, adult: true }) })).json();
await fetch(`${HTTP}/tournament/checkin?id=${TID2}`, { method: 'POST', body: JSON.stringify({ entryId: reg.entryId }) });
const c = await (await fetch(`${HTTP}/tournament/dev/start?id=${TID2}`, { method: 'POST', body: '{}' })).json();
const ci = await (await fetch(`${HTTP}/tournament?id=${TID2}`)).json();
assert.equal(c.status, 'cancelled'); assert.equal(ci.refunded, 1);
console.log('Peserta kurang dari minimal: turnamen batal, HTM dikembalikan: OK');
// tanpa pernyataan 18+ ditolak
assert.ok((await (await fetch(`${HTTP}/tournament/register?id=${TID2}-x`, { method: 'POST', body: JSON.stringify({ profile: { name: 'BOCIL' } }) })).json()).error);
// hasil pertandingan tidak bisa dikirim dari luar
assert.equal((await fetch(`${HTTP}/tournament/result?id=${TID}`, { method: 'POST', body: '{}' })).status, 403);
console.log('OK');
process.exit(0);
