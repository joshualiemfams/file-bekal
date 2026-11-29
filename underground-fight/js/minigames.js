// Minigame latihan berbasis skill (timing & refleks). Skor dipakai untuk papan skor mingguan.
// Tiap minigame: update(act) per frame, draw(ctx, t), done, score, summary().
// act = { held: {punch,kick,block,up,dodge,...}, pressed: {...} }
import { createFighter, STAGE } from './engine.js';
import { drawFighter, comicText } from './render.js';

const FLOOR = STAGE.floor;
const INK = '#1a1026';

export const MINIGAMES = [
  { id: 'combo', name: 'Combo Kilat', desc: 'Tekan tombol yang tepat saat ikon masuk lingkaran. Makin pas, makin besar skornya. Salah tekan bikin semangat turun. 30 detik.' },
  { id: 'refleks', name: 'Refleks Tangkis', desc: 'Lawan menyerang tiba-tiba: tahan, hindar, atau lompat sesuai aba-aba. Awas tipuan. 30 detik, 3 nyawa.' },
  { id: 'tali', name: 'Lompat Tali', desc: 'Lompat tepat saat tali lewat bawah. Tali makin cepat dan temponya berubah-ubah. 30 detik, 3 nyawa.' },
];

export function createMinigame(id, ctx) {
  if (id === 'combo') return new ComboKilat(ctx);
  if (id === 'refleks') return new RefleksTangkis(ctx);
  return new LompatTali(ctx);
}

// Pose sintetis untuk petarung (memakai renderer yang sama dengan pertarungan)
function pose(f, state, moveName) {
  f.state = state;
  if (state === 'attack') {
    f.moveName = moveName;
    f.move = f.def.moves[moveName];
    f.st = f.move.startup + 1;
  } else { f.move = null; f.moveName = null; f.st = 0; }
}

function bar(ctx, x, y, w, h, pct, color) {
  ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  if (pct > 0) { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x + 2, y + 2, Math.max(h - 4, (w - 4) * Math.min(1, pct)), h - 4, (h - 4) / 2); ctx.fill(); }
}

function timer(ctx, frames, L) {
  const sec = Math.max(0, Math.ceil(frames / 60));
  comicText(ctx, String(sec), L.w / 2, L.portrait ? 92 : 44, 40, sec <= 5 ? '#ff3b3b' : '#ffffff');
}

function score(ctx, v, L) {
  comicText(ctx, `SKOR ${v.toLocaleString('id-ID')}`, 20, 38, L.portrait ? 28 : 34, '#ffd23f', 'left');
}

function hearts(ctx, x, y, lives, max) {
  for (let i = 0; i < max; i++) {
    const cx = x + i * 30, r = 11;
    ctx.fillStyle = i < lives ? '#ff3b3b' : '#3a2a55'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, y + r);
    ctx.bezierCurveTo(cx - r * 1.8, y - r * 0.2, cx - r * 0.8, y - r * 1.6, cx, y - r * 0.5);
    ctx.bezierCurveTo(cx + r * 0.8, y - r * 1.6, cx + r * 1.8, y - r * 0.2, cx, y + r);
    ctx.fill(); ctx.stroke();
  }
}

// ======================= Combo Kilat =======================
const NOTE = {
  punch: { color: '#ff3b3b', label: 'PUKUL' },
  kick: { color: '#2f6bff', label: 'TENDANG' },
  block: { color: '#2fd37a', label: 'TAHAN' },
};

class ComboKilat {
  constructor({ playerDef, bagDef, fx, sfx, keys, rng = Math.random }) {
    this.id = 'combo';
    this.fx = fx; this.sfx = sfx; this.keys = keys; this.rng = rng;
    this.me = createFighter(playerDef, 0); this.me.x = 400; this.me.y = FLOOR; this.me.facing = 1;
    this.bag = createFighter(bagDef, 1); this.bag.x = 520; this.bag.y = FLOOR;
    this.frame = -90; // hitung mundur
    this.duration = 30 * 60;
    this.notes = [];
    this.nextBeat = 30;
    this.score = 0; this.combo = 0; this.maxCombo = 0; this.spirit = 100;
    this.counts = { perfect: 0, good: 0, miss: 0 };
    this.poseT = 0; this.done = false; this.endReason = '';
    this.targetX = 190; this.laneY = 160;
    this.focusX = 410; this.view = { l: 0, r: STAGE.w };
  }
  get progress() { return Math.max(0, this.frame) / this.duration; }
  mult() { return Math.min(4, 1 + Math.floor(this.combo / 10) * 0.5); }

  spawn() {
    const p = this.progress;
    const interval = Math.round(36 - p * 20); // 36 -> 16 frame
    const travel = Math.round(95 - p * 35);
    const types = ['punch', 'kick', 'block'];
    const type = types[Math.floor(this.rng() * 3)];
    const t = this.frame + travel;
    this.notes.push({ type, t, travel, judged: false });
    if (p > 0.3 && this.rng() < 0.25) {
      const t2 = t + Math.max(9, Math.round(14 - p * 5));
      this.notes.push({ type: types[Math.floor(this.rng() * 3)], t: t2, travel, judged: false });
      this.nextBeat = this.frame + interval + 10;
    } else this.nextBeat = this.frame + interval;
  }

  judge(text, color, pts, keepCombo) {
    if (keepCombo) { this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); }
    else this.combo = 0;
    this.score += Math.round(pts * this.mult());
    this.fx.pop(text, this.targetX, this.laneY - 60, color, 26);
  }

  update(act) {
    if (this.done) return;
    this.frame++;
    if (this.poseT > 0 && --this.poseT === 0) pose(this.me, 'idle');
    if (this.frame < 0) return;
    if (this.frame >= this.duration || this.spirit <= 0) {
      this.done = true; this.endReason = this.spirit <= 0 ? 'Semangat habis!' : 'Waktu habis!';
      return;
    }
    if (this.frame >= this.nextBeat && this.frame < this.duration - 100) this.spawn();

    for (const a of ['punch', 'kick', 'block']) {
      if (!act.pressed[a]) continue;
      let best = null, bd = 99;
      for (const n of this.notes) {
        if (n.judged) continue;
        const d = Math.abs(n.t - this.frame);
        if (d < bd) { bd = d; best = n; }
      }
      if (!best || bd > 12) {
        this.judge('MELESET', '#c9b8ff', 0, false); this.spirit -= 6; this.sfx.block();
        continue;
      }
      best.judged = true;
      if (best.type !== a) {
        this.judge('SALAH!', '#ff3b3b', 0, false); this.spirit -= 12; this.counts.miss++; this.sfx.thud();
        continue;
      }
      if (bd <= 4) { this.judge('PAS!', '#ffd23f', 100, true); this.counts.perfect++; this.spirit = Math.min(100, this.spirit + 3); }
      else if (bd <= 9) { this.judge('BAGUS', '#33e1ff', 50, true); this.counts.good++; this.spirit = Math.min(100, this.spirit + 1); }
      else { this.judge('KURANG PAS', '#c9b8ff', 20, true); this.counts.good++; }
      // animasi
      if (a === 'block') { pose(this.me, 'block'); this.fx.block(this.me.x + 40, FLOOR - 140); this.sfx.block(); }
      else {
        pose(this.me, 'attack', a);
        this.bag.flash = 5; this.bag.swing = (this.bag.swing || 0) + (a === 'kick' ? 8 : 5);
        this.fx.hit(this.bag.x - 30, FLOOR - (a === 'kick' ? 90 : 130), bd <= 4 ? 2 : 1, null, '#ffd23f');
        this.sfx.hit(bd <= 4 ? 2 : 1);
      }
      this.poseT = 12;
    }
    for (const n of this.notes) {
      if (!n.judged && this.frame - n.t > 12) {
        n.judged = true; this.combo = 0; this.spirit -= 12; this.counts.miss++;
        this.fx.pop('LEWAT', this.targetX, this.laneY - 60, '#ff7a7a', 24);
      }
    }
    this.notes = this.notes.filter((n) => !n.judged || this.frame - n.t < 2);
  }

  draw(ctx, t) {
    drawFighter(ctx, this.bag, null, t);
    drawFighter(ctx, this.me, null, t);
    // jalur
    const { l, r } = this.view;
    ctx.fillStyle = 'rgba(18,6,43,0.75)'; ctx.fillRect(l, this.laneY - 44, r - l, 88);
    ctx.strokeStyle = '#ff3fa4'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(l, this.laneY - 44); ctx.lineTo(r, this.laneY - 44); ctx.moveTo(l, this.laneY + 44); ctx.lineTo(r, this.laneY + 44); ctx.stroke();
    // target
    const pulse = 1 + Math.max(0, Math.sin(t * 0.3)) * 0.04;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(this.targetX, this.laneY, 34 * pulse, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(this.targetX, this.laneY, 44, 0, 7); ctx.stroke();
    // not
    for (const n of this.notes) {
      if (n.judged) continue;
      const x = this.targetX + ((n.t - this.frame) / n.travel) * (r - this.targetX + 40);
      if (x > r + 40) continue;
      const N = NOTE[n.type];
      ctx.fillStyle = N.color; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, this.laneY, 28, 0, 7); ctx.fill(); ctx.stroke();
      comicText(ctx, this.keys[n.type], x, this.laneY + 1, 28, '#ffffff');
      ctx.font = '800 11px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.fillText(N.label, x, this.laneY + 40);
    }
    if (this.combo >= 3) comicText(ctx, `${this.combo} COMBO`, this.bag.x + 20, FLOOR - 228, 28 + Math.min(14, this.combo), '#ff3fa4');
    if (this.frame < 0) comicText(ctx, this.frame < -30 ? 'SIAP...' : 'MULAI!', this.focusX, 330, 80, '#ffd23f');
  }

  hud(ctx, t, L) {
    score(ctx, this.score, L);
    comicText(ctx, `x${this.mult()}`, 20, 78, 24, '#7aff5a', 'left');
    comicText(ctx, 'SEMANGAT', L.w - 20, 28, 16, '#ffffff', 'right');
    bar(ctx, L.w - 20 - (L.portrait ? 170 : 200), 40, L.portrait ? 170 : 200, 16, this.spirit / 100, this.spirit < 30 ? '#ff3b3b' : '#7aff5a');
    timer(ctx, this.duration - Math.max(0, this.frame), L);
  }

  summary() {
    return [['Skor', this.score.toLocaleString('id-ID')], ['Pas / Bagus / Gagal', `${this.counts.perfect} / ${this.counts.good} / ${this.counts.miss}`], ['Combo terpanjang', this.maxCombo]];
  }
}

// ======================= Refleks Tangkis =======================
const ATTACKS = {
  block: { text: 'TAHAN!', color: '#ffd23f', move: 'punch' },
  dodge: { text: 'HINDAR!', color: '#ff3b3b', move: 'special' },
  up: { text: 'LOMPAT!', color: '#33e1ff', move: 'kick' },
};

class RefleksTangkis {
  constructor({ playerDef, npcDefPick, fx, sfx, keys, rng = Math.random }) {
    this.id = 'refleks';
    this.fx = fx; this.sfx = sfx; this.keys = keys; this.rng = rng;
    this.me = createFighter(playerDef, 0); this.me.x = 380; this.me.y = FLOOR; this.me.facing = 1;
    this.op = createFighter(npcDefPick, 1); this.op.x = 590; this.op.y = FLOOR; this.op.facing = -1;
    this.phase = 'count'; this.pt = -90;
    this.lives = 3; this.score = 0; this.streak = 0; this.success = 0; this.best = 0;
    this.reactSum = 0; this.feintsDodged = 0;
    this.done = false; this.endReason = '';
    this.window = 44;
    this.jumpT = 0;
    this.timeLeft = 30 * 60;
    this.focusX = 485;
  }
  setPhase(p, len) { this.phase = p; this.pt = 0; this.len = len; }
  nextWait() { this.setPhase('wait', 20 + Math.floor(this.rng() * 45)); pose(this.op, 'idle'); }

  fail(text) {
    this.lives--; this.streak = 0;
    pose(this.me, 'hitstun'); this.me.flash = 6;
    this.fx.hit(this.me.x + 10, FLOOR - 120, 2, text, '#ff3b3b');
    this.sfx.hit(2);
    this.fx.shake = 8;
    this.setPhase('resolve', 40);
  }

  update(act) {
    if (this.done) return;
    this.pt++;
    if (this.jumpT > 0) this.jumpT--;
    this.me.y = FLOOR - (this.jumpT > 0 ? Math.sin((1 - this.jumpT / 30) * Math.PI) * 90 : 0);
    if (this.me.flash > 0) this.me.flash--;
    const any = act.pressed.block || act.pressed.dodge || act.pressed.up;
    if (this.phase !== 'count' && --this.timeLeft <= 0 && this.phase !== 'tell') { this.done = true; this.endReason = 'Waktu habis!'; return; }

    switch (this.phase) {
      case 'count':
        if (this.pt >= 0) this.nextWait();
        return;
      case 'wait':
        if (any) { this.fail('KEPANCING!'); return; }
        if (this.pt >= this.len) {
          pose(this.op, 'attack', 'punch'); this.op.st = 0; // ancang-ancang
          this.setPhase('pre', 12 + Math.floor(this.rng() * 10));
        }
        return;
      case 'pre':
        if (any) { this.fail('KEPANCING!'); return; }
        if (this.pt >= this.len) {
          if (this.rng() < 0.2 && this.success >= 2) {
            this.fx.pop('TIPUAN!', this.op.x, FLOOR - 220, '#a23bff', 34);
            this.feintsDodged++;
            this.nextWait();
            return;
          }
          const keys = ['block', 'block', 'dodge', 'up'];
          this.kind = keys[Math.floor(this.rng() * keys.length)];
          const A = ATTACKS[this.kind];
          pose(this.op, 'attack', A.move); this.op.st = 1;
          this.setPhase('tell', this.window);
        }
        return;
      case 'tell': {
        let pressed = null;
        for (const k of ['block', 'dodge', 'up']) if (act.pressed[k]) pressed = k;
        if (pressed) {
          if (pressed !== this.kind) { this.fail('SALAH!'); return; }
          const remain = 1 - this.pt / this.window;
          this.streak++; this.success++; this.best = Math.max(this.best, this.streak);
          this.reactSum += this.pt;
          const pts = Math.round((100 + 100 * remain) * Math.min(2, 1 + this.streak * 0.1));
          this.score += pts;
          this.window = Math.max(16, Math.round(44 - this.success * 2.2));
          if (pressed === 'block') { pose(this.me, 'block'); this.fx.block(this.me.x + 40, FLOOR - 140); this.sfx.block(); }
          else if (pressed === 'dodge') { pose(this.me, 'dodge'); this.me.invuln = 20; this.fx.dust(this.me.x, FLOOR); this.sfx.whoosh(); }
          else { pose(this.me, 'jump'); this.jumpT = 30; this.sfx.whoosh(); }
          pose(this.op, 'attack', ATTACKS[this.kind].move); this.op.st = this.op.move.startup + 1;
          this.fx.pop(remain > 0.6 ? `KILAT! +${pts}` : `+${pts}`, this.me.x, FLOOR - 230, remain > 0.6 ? '#ffd23f' : '#7aff5a', 28);
          this.setPhase('resolve', 30);
          return;
        }
        if (this.pt >= this.window) {
          pose(this.op, 'attack', ATTACKS[this.kind].move); this.op.st = this.op.move.startup + 1;
          this.fail('KENA!');
        }
        return;
      }
      case 'resolve':
        if (this.pt >= this.len) {
          pose(this.me, 'idle'); this.me.invuln = 0;
          if (this.lives <= 0) { this.done = true; this.endReason = 'Nyawa habis!'; return; }
          this.nextWait();
        }
    }
  }

  draw(ctx, t) {
    drawFighter(ctx, this.op, this.me, t);
    drawFighter(ctx, this.me, this.op, t);
    if (this.phase === 'pre') {
      comicText(ctx, '?', this.op.x, FLOOR - 230, 54 + (this.pt % 10), '#ffffff');
    }
    if (this.phase === 'tell') {
      const A = ATTACKS[this.kind];
      const k = 1 - this.pt / this.window;
      const cx = this.op.x, cy = FLOOR - 240;
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(cx, cy, 52, 0, 7); ctx.fill();
      ctx.strokeStyle = A.color; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(cx, cy, 48, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
      comicText(ctx, A.text, cx, cy - 6, 28, A.color);
      comicText(ctx, this.keys[this.kind + 'Long'] || this.keys[this.kind], cx, cy + 22, 20, '#ffffff');
    }
    if (this.phase === 'count') comicText(ctx, this.pt < -30 ? 'SIAP...' : 'AWAS!', this.focusX, 300, 80, '#ffd23f');
  }

  hud(ctx, t, L) {
    score(ctx, this.score, L);
    hearts(ctx, 32, 80, this.lives, 3);
    if (this.streak >= 2) comicText(ctx, `${this.streak} BERUNTUN`, L.w - 20, 36, L.portrait ? 24 : 30, '#ff3fa4', 'right');
    comicText(ctx, `Batas reaksi ${Math.round((this.window / 60) * 1000)} ms`, L.w - 20, 78, 16, '#c9b8ff', 'right');
    timer(ctx, this.timeLeft, L);
    if ((this.phase === 'wait' || this.phase === 'count') && this.success === 0) comicText(ctx, 'Jangan tekan sebelum ada aba-aba!', L.w / 2, L.h - 26, 22, '#ffffff');
  }

  summary() {
    const avg = this.success ? Math.round((this.reactSum / this.success / 60) * 1000) : 0;
    return [['Skor', this.score.toLocaleString('id-ID')], ['Serangan dihadapi', this.success], ['Beruntun terbaik', this.best], ['Rata-rata reaksi', avg ? `${avg} ms` : '-']];
  }
}

// ======================= Lompat Tali =======================
const AIRTIME = 26;

class LompatTali {
  constructor({ playerDef, fx, sfx, rng = Math.random }) {
    this.id = 'tali';
    this.fx = fx; this.sfx = sfx; this.rng = rng;
    this.me = createFighter(playerDef, 0); this.me.x = 480; this.me.y = FLOOR; this.me.facing = 1;
    this.theta = Math.PI; // mulai di atas
    this.period = 72; // frame per putaran
    this.lives = 3; this.score = 0; this.combo = 0; this.maxCombo = 0; this.jumps = 0; this.perfect = 0;
    this.air = 0; this.pause = 90; this.done = false; this.endReason = '';
    this.left = 250; this.right = 710; this.pivotY = 330; this.R = 140;
    this.tempoT = 0;
    this.timeLeft = 30 * 60;
    this.focusX = 480;
  }

  update(act) {
    if (this.done) return;
    if (this.air > 0) this.air--;
    const h = this.air > 0 ? Math.sin(((AIRTIME - this.air) / AIRTIME) * Math.PI) * 70 : 0;
    this.me.y = FLOOR - h;
    pose(this.me, this.air > 0 ? 'jump' : 'idle');
    if (this.me.flash > 0) this.me.flash--;
    if (act.pressed.up && this.air === 0 && this.pause <= 0) { this.air = AIRTIME; this.sfx.whoosh(); }
    if (this.jumps > 0 || this.lives < 3 || this.pause <= 0) {
      if (--this.timeLeft <= 0) { this.done = true; this.endReason = 'Waktu habis!'; return; }
    }
    if (this.pause > 0) { this.pause--; return; }

    // tempo: makin cepat, kadang berubah mendadak
    this.tempoT++;
    const base = Math.max(34, 72 - this.jumps * 2);
    if (this.tempoT > 150 && this.rng() < 0.015) { this.surge = 75; this.tempoT = 0; }
    if (this.surge > 0) this.surge--;
    this.period = this.surge > 0 ? base * 0.7 : base;

    const prev = this.theta;
    this.theta += (Math.PI * 2) / this.period;
    // tali lewat bawah saat theta melewati kelipatan 2π
    if (Math.floor(prev / (Math.PI * 2)) !== Math.floor(this.theta / (Math.PI * 2))) {
      const airF = AIRTIME - this.air; // frame sejak lompat
      if (this.air > 0 && airF >= 3 && airF <= AIRTIME - 3) {
        const perfect = Math.abs(airF - AIRTIME / 2) <= 4;
        this.jumps++; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
        const pts = Math.round((perfect ? 20 : 10) * (1 + Math.floor(this.combo / 10) * 0.5));
        this.score += pts;
        if (perfect) { this.perfect++; this.fx.pop('PAS!', this.me.x, FLOOR - 220, '#ffd23f', 26); }
      } else {
        this.lives--; this.combo = 0;
        this.me.flash = 8; this.fx.hit(this.me.x, FLOOR - 20, 1, 'NYANGKUT!', '#ff3b3b'); this.sfx.thud();
        this.fx.shake = 6;
        if (this.lives <= 0) { this.done = true; this.endReason = 'Nyawa habis!'; return; }
        this.pause = 70; this.theta = Math.PI;
      }
    }
  }

  rope(ctx, front) {
    const s = Math.sin(this.theta);
    if ((s > 0) !== front) return;
    const midY = this.pivotY - this.R * Math.cos(this.theta + Math.PI);
    const cy = 2 * midY - this.pivotY;
    ctx.strokeStyle = this.surge > 0 ? '#ff3fa4' : '#ffd23f'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(this.left, this.pivotY); ctx.quadraticCurveTo(480, cy, this.right, this.pivotY); ctx.stroke();
  }

  draw(ctx, t) {
    // tiang pemegang tali
    for (const x of [this.left, this.right]) {
      ctx.fillStyle = '#4b4f6e'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.rect(x - 8, this.pivotY, 16, FLOOR - this.pivotY); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(x, this.pivotY, 12, 0, 7); ctx.fill(); ctx.stroke();
    }
    this.rope(ctx, false);
    drawFighter(ctx, this.me, null, t);
    this.rope(ctx, true);
    if (this.surge > 0) comicText(ctx, 'NGEBUT!', this.focusX, 140, 44, '#ff3fa4');
  }

  hud(ctx, t, L) {
    score(ctx, this.score, L);
    hearts(ctx, 32, 80, this.lives, 3);
    comicText(ctx, `${this.jumps} LOMPATAN`, L.w - 20, 36, L.portrait ? 24 : 30, '#33e1ff', 'right');
    if (this.combo >= 5) comicText(ctx, `${this.combo} BERUNTUN`, L.w - 20, 76, 20, '#ff3fa4', 'right');
    timer(ctx, this.timeLeft, L);
    if (this.pause > 0 && this.jumps === 0 && this.lives === 3) comicText(ctx, L.portrait ? 'Tekan ▲ saat tali di bawah' : 'Lompat (W / ↑) saat tali di bawah', L.w / 2, L.h - 26, 22, '#ffffff');
  }

  summary() {
    return [['Skor', this.score.toLocaleString('id-ID')], ['Lompatan', this.jumps], ['Lompatan pas', this.perfect], ['Beruntun terbaik', this.maxCombo]];
  }
}
