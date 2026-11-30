// Uji end-to-end: dua pemain bot mencari lawan, dipasangkan, bertarung lewat server, dan menerima hasil.
// Jalankan server lebih dulu: npm run dev   lalu: npm test   (SERVER=ws://host:port untuk server lain)
import assert from 'node:assert/strict';
import { RemoteMatch, packInput } from '../../js/netcode.js';
import { buildFighterDef } from '../../js/progress.js';
import { createBot, botInput } from '../../js/ai.js';

const SERVER = process.env.SERVER || 'ws://localhost:8787';
const look = { skin: '#e8a774', hair: 'spiky', top: 'kaos', topColor: '#ff0000', hands: 'tinju', handsColor: '#ff3b3b', feet: 'sepatu' };

function open(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = (e) => reject(new Error(`gagal terhubung ke ${url}`));
  });
}

async function player(name, style, aiLevel, extra = {}) {
  const log = { name, queue: [], frames: 0, events: 0 };
  const lobby = await open(`${SERVER}/lobby`);
  const matched = await new Promise((resolve) => {
    lobby.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'queue') log.queue.push(m);
      if (m.t === 'matched') resolve(m);
    };
    lobby.send(JSON.stringify({ t: 'join', profile: { name, style, build: 'normal', level: 7, look, ...extra } }));
  });
  log.matched = matched;
  const ws = await open(`${SERVER}/match/${matched.matchId}?key=${matched.key}`);
  const bot = createBot(aiLevel);
  let rm = null, lastSent = -1;
  const end = await new Promise((resolve) => {
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'start') {
        log.start = m;
        const defs = m.players.map((p) => buildFighterDef({ ...p, stats: {} }));
        rm = new RemoteMatch(defs[0], defs[1]);
      } else if (m.t === 's' && rm) {
        rm.apply(m); log.frames++; log.events += (m.ev || []).length;
        const me = rm.fighters[matched.side], op = rm.fighters[1 - matched.side];
        const b = packInput(botInput(bot, me, op));
        if (b !== lastSent) { ws.send(JSON.stringify({ t: 'i', b })); lastSent = b; }
      } else if (m.t === 'end') resolve(m);
    };
  });
  log.end = end; log.final = rm;
  return log;
}

const t0 = Date.now();
const [A, B] = await Promise.all([player('si gepeng<script>', 'tinju', 'sulit'), player('mbak tes', 'silat', 'mudah', { style: 'hack', look: { skin: 'red;evil' } })]);
const secs = ((Date.now() - t0) / 1000).toFixed(1);

assert.equal(A.matched.matchId, B.matched.matchId, 'dipasangkan ke pertandingan yang sama');
assert.notEqual(A.matched.side, B.matched.side, 'sisi berbeda');
assert.equal(A.start.players[A.matched.side].name, 'SI GEPENGSCRIP', 'nama dibersihkan dan dipotong 14 huruf');
assert.equal(B.start.players[B.matched.side].style, 'tinju', 'gaya tidak valid diganti server');
assert.equal(B.start.players[B.matched.side].look.skin, '#e8a774', 'warna tidak valid diganti server');
assert.deepEqual(A.end, B.end, 'kedua pemain menerima hasil yang sama');
assert.ok([0, 1, -1].includes(A.end.winner));
assert.equal(A.end.delta[0] + A.end.delta[1], 0, 'poin rank: yang didapat pemenang = yang hilang dari yang kalah');
assert.ok(A.frames > 60 * 20, 'snapshot diterima tiap frame');
// keadaan akhir di kedua HP identik (server yang menentukan)
assert.deepEqual(A.final.fighters.map((f) => [f.hp, f.wins]), B.final.fighters.map((f) => [f.hp, f.wins]));

const sideOf = (P) => P.matched.side;
const winnerName = A.end.winner === -1 ? 'seri' : [A, B].find((P) => sideOf(P) === A.end.winner).name;
console.log(`Pertandingan online selesai dalam ${secs} dtk: pemenang ${winnerName} (bot sulit vs bot mudah), ` +
  `skor ronde ${A.final.fighters[0].wins}-${A.final.fighters[1].wins}, ${A.frames} snapshot, poin rank ${JSON.stringify(A.end.delta)}, cara: ${A.end.how}`);

// Uji putus koneksi: pemain yang pergi di tengah pertandingan dianggap kalah setelah 10 detik
const quitter = (async () => {
  const lobby = await open(`${SERVER}/lobby`);
  const m = await new Promise((r) => { lobby.onmessage = (e) => { const x = JSON.parse(e.data); if (x.t === 'matched') r(x); }; lobby.send(JSON.stringify({ t: 'join', profile: { name: 'kabur', style: 'tinju' } })); });
  const ws = await open(`${SERVER}/match/${m.matchId}?key=${m.key}`);
  await new Promise((r) => { ws.onmessage = (e) => { if (JSON.parse(e.data).t === 'start') r(); }; });
  await new Promise((r) => setTimeout(r, 2000));
  ws.close();
  return m.side;
})();
const stayer = (async () => {
  const lobby = await open(`${SERVER}/lobby`);
  const m = await new Promise((r) => { lobby.onmessage = (e) => { const x = JSON.parse(e.data); if (x.t === 'matched') r(x); }; lobby.send(JSON.stringify({ t: 'join', profile: { name: 'setia', style: 'silat' } })); });
  const ws = await open(`${SERVER}/match/${m.matchId}?key=${m.key}`);
  const end = await new Promise((r) => { ws.onmessage = (e) => { const x = JSON.parse(e.data); if (x.t === 'end') r(x); }; });
  return { side: m.side, end };
})();
const [qSide, st] = await Promise.all([quitter, stayer]);
assert.equal(st.end.winner, st.side, 'yang bertahan menang');
assert.equal(st.end.how, 'putus');
console.log('Pemain yang keluar di tengah pertandingan dinyatakan kalah setelah 10 detik: OK');
console.log('OK');
process.exit(0);
