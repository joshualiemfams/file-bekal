// Format data jaringan, dipakai bersama oleh server dan HP (tanpa DOM).
// HP hanya mengirim tombol yang ditekan; server menjalankan engine dan mengirim snapshot tiap frame.
import { createFighter, blankInput } from './engine.js';

const BTN = ['left', 'right', 'up', 'block', 'punch', 'kick', 'special', 'dodge'];

export function packInput(inp) {
  let b = 0;
  BTN.forEach((k, i) => { if (inp[k]) b |= 1 << i; });
  return b;
}

export function unpackInput(b) {
  const inp = blankInput();
  BTN.forEach((k, i) => { inp[k] = !!(b & (1 << i)); });
  return inp;
}

const r1 = (v) => Math.round(v * 10) / 10;

// Snapshot ringkas dari Match (server)
export function encodeSnapshot(m) {
  return {
    t: 's', f: m.frame, ph: m.phase, pt: m.phaseT, tm: m.timer, r: m.round, rw: m.roundWinner,
    res: m.result ? m.result.winner : null,
    F: m.fighters.map((f) => [r1(f.x), r1(f.y), f.facing, f.hp, Math.round(f.meter), f.state, f.st, f.moveName || '', f.flash, f.invuln, f.wins, f.combo]),
    ev: m.events.length ? m.events : undefined,
  };
}

// Tiruan Match di HP: diisi dari snapshot server, dibaca oleh renderer yang sama dengan mode offline.
export class RemoteMatch {
  constructor(defA, defB, roundTime = 60, { roundsToWin = 2, hpMult = 1 } = {}) {
    const hp = hpMult !== 1 ? (d) => ({ ...d, hp: Math.round(d.hp * hpMult) }) : (d) => d;
    this.fighters = [createFighter(hp(defA), 0), createFighter(hp(defB), 1)];
    this.roundsToWin = roundsToWin;
    this.phase = 'intro'; this.phaseT = 0; this.timer = roundTime * 60; this.round = 1;
    this.roundWinner = null; this.result = null; this.events = []; this.frame = 0;
    this.roundTime = roundTime; this.training = null; this.online = true;
  }

  apply(s) {
    this.frame = s.f; this.phase = s.ph; this.phaseT = s.pt; this.timer = s.tm; this.round = s.r;
    this.roundWinner = s.rw; this.result = s.res === null || s.res === undefined ? null : { winner: s.res };
    this.events = s.ev || [];
    s.F.forEach((a, i) => {
      const f = this.fighters[i];
      [f.x, f.y, f.facing, f.hp, f.meter, f.state, f.st] = a;
      f.moveName = a[7] || null;
      f.move = f.moveName ? f.def.moves[f.moveName] : null;
      [f.flash, f.invuln, f.wins, f.combo] = a.slice(8);
    });
  }
}
