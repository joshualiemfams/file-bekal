// Logika pertarungan murni (tanpa DOM). Deterministik per frame,
// sehingga di tahap 2 bisa dijalankan di server sebagai penentu hasil (anti-cheat).

export const STAGE = { w: 960, h: 540, floor: 470, left: 50, right: 910 };
export const FPS = 60;
const GRAV = 0.9;
const BUFFER = 6; // frame input buffer
const ROUND_TIME = 60; // detik
const ROUNDS_TO_WIN = 2;
const MAX_ROUNDS = 5;
// Format pertandingan turnamen berhadiah: lebih panjang supaya skill lebih menentukan
export const TOURNAMENT_FORMAT = { roundsToWin: 3, roundTime: 90, hpMult: 1.3 };
export const TAHAN_LIVES = 6; // latihan bertahan berakhir setelah kena 6 kali

export const BUTTONS = ['punch', 'kick', 'special', 'dodge'];

export function blankInput() {
  return { left: false, right: false, up: false, block: false, punch: false, kick: false, special: false, dodge: false };
}

export function createFighter(def, side) {
  return {
    def, side, x: 0, y: STAGE.floor, vx: 0, vy: 0, facing: 1,
    hp: def.hp, meter: 0, state: 'idle', st: 0, move: null, moveName: null,
    hasHit: false, stun: 0, combo: 0, airUsed: false, dodgeCd: 0, invuln: 0,
    wins: 0, flash: 0, prev: blankInput(), buf: {}, attackId: 0,
    stats: { hits: 0, maxCombo: 0, damage: 0, blocked: 0, specials: 0, taken: 0, kos: 0 },
  };
}

function resetFighter(f, x, facing) {
  Object.assign(f, {
    x, y: STAGE.floor, vx: 0, vy: 0, facing, hp: f.def.hp, state: 'idle', st: 0,
    move: null, moveName: null, hasHit: false, stun: 0, combo: 0, airUsed: false,
    dodgeCd: 0, invuln: 0, flash: 0, prev: blankInput(), buf: {},
  });
}

const grounded = (f) => f.y >= STAGE.floor - 0.01;
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function setState(f, state) {
  f.state = state;
  f.st = 0;
}

function startMove(f, name, ev) {
  const m = f.def.moves[name];
  f.move = m;
  f.moveName = name;
  f.hasHit = false;
  f.attackId++;
  setState(f, 'attack');
  if (name === 'special') {
    f.meter -= m.cost;
    f.stats.specials++;
    ev.push({ type: 'special', who: f.side, x: f.x, y: f.y - 120 });
  } else {
    ev.push({ type: 'whoosh', who: f.side });
  }
  f.buf = {};
}

// Kendali per fighter berdasarkan input.
function control(f, inp, ev) {
  if (f.def.bag) {
    f.vx = 0;
    if (f.state === 'hitstun' && ++f.st >= f.stun) setState(f, 'idle');
    if (f.flash > 0) f.flash--;
    return;
  }
  // Edge detection & buffer
  for (const b of BUTTONS) {
    if (inp[b] && !f.prev[b]) f.buf[b] = BUFFER;
    else if (f.buf[b] > 0) f.buf[b]--;
  }
  f.prev = { ...inp };

  const dirX = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const forward = dirX * f.facing; // 1 maju, -1 mundur
  if (f.dodgeCd > 0) f.dodgeCd--;
  if (f.invuln > 0) f.invuln--;
  if (f.flash > 0) f.flash--;
  f.st++;

  switch (f.state) {
    case 'idle': case 'walk': case 'block': {
      if (f.buf.special && f.meter >= f.def.moves.special.cost) return startMove(f, 'special', ev);
      if (f.buf.punch) return startMove(f, 'punch', ev);
      if (f.buf.kick) return startMove(f, 'kick', ev);
      if (f.buf.dodge && f.dodgeCd === 0) {
        const d = forward !== 0 ? forward : -1;
        f.vx = d * f.facing * 11;
        f.buf = {};
        f.dodgeDir = d;
        setState(f, 'dodge');
        ev.push({ type: 'dash', who: f.side, x: f.x, y: f.y });
        return;
      }
      if (inp.up) {
        f.vy = -f.def.jump;
        f.vx = dirX * f.def.speed * 1.15;
        f.airUsed = false;
        setState(f, 'jump');
        return;
      }
      if (inp.block) {
        if (f.state !== 'block') setState(f, 'block');
        f.vx = 0;
        return;
      }
      if (dirX !== 0) {
        if (f.state !== 'walk') setState(f, 'walk');
        f.vx = dirX * f.def.speed * (forward < 0 ? 0.8 : 1);
        return;
      }
      if (f.state !== 'idle') setState(f, 'idle');
      f.vx = 0;
      return;
    }
    case 'jump': {
      if (!f.airUsed && (f.buf.punch || f.buf.kick)) {
        f.airUsed = true;
        startMove(f, f.buf.kick ? 'airKick' : 'airPunch', ev);
      }
      return;
    }
    case 'attack': {
      const m = f.move;
      const total = m.startup + m.active + m.recovery;
      const air = !grounded(f) || m.rise;
      if (m.rise && f.st === m.startup) { f.vy = m.rise; f.y -= 1; }
      if (m.lunge && f.st >= m.startup && f.st < m.startup + m.active) f.vx = m.lunge * f.facing;
      else if (!air) f.vx *= 0.6;
      if (m.invuln && f.st >= m.invuln[0] && f.st < m.invuln[1]) f.invuln = Math.max(f.invuln, 1);
      // Cancel: pukulan yang kena bisa disambung tendangan/jurus
      if (m.cancel && f.hasHit && f.st >= m.startup) {
        if (f.buf.special && f.meter >= f.def.moves.special.cost) return startMove(f, 'special', ev);
        if (f.buf.kick && f.moveName === 'punch') return startMove(f, 'kick', ev);
      }
      if (f.st >= total) {
        f.move = null;
        if (!grounded(f)) { f.airUsed = true; setState(f, 'jump'); } else setState(f, 'idle');
      }
      return;
    }
    case 'dodge': {
      f.vx *= 0.9;
      if (f.st >= 3 && f.st < 14) f.invuln = Math.max(f.invuln, 1);
      if (f.st >= 20) { f.dodgeCd = 24; setState(f, 'idle'); f.vx = 0; }
      return;
    }
    case 'hitstun': case 'blockstun': {
      if (grounded(f)) f.vx *= 0.85;
      if (f.air) return; // tunggu mendarat
      if (f.st >= f.stun) {
        f.combo = 0;
        setState(f, inp.block && f.state === 'blockstun' ? 'block' : 'idle');
      }
      return;
    }
    case 'down': {
      f.vx *= 0.8;
      f.invuln = 2;
      if (f.st >= 40) { f.combo = 0; f.invuln = 12; setState(f, 'idle'); }
      return;
    }
    case 'land': {
      f.vx = 0;
      if (f.st >= 5) setState(f, 'idle');
      return;
    }
    default: // ko, win, lose
      f.vx *= 0.9;
  }
}

function physics(f, ev) {
  const wasAir = !grounded(f);
  f.x += f.vx;
  if (wasAir || f.vy < 0) {
    f.vy += GRAV;
    f.y += f.vy;
  }
  if (f.y >= STAGE.floor) {
    f.y = STAGE.floor;
    if (wasAir) {
      f.vy = 0;
      if (f.air) {
        f.air = false;
        if (f.state === 'hitstun') { setState(f, 'down'); ev.push({ type: 'thud', who: f.side, x: f.x, y: f.y }); }
        if (f.state === 'ko') ev.push({ type: 'thud', who: f.side, x: f.x, y: f.y, big: true });
      } else if (f.state === 'jump') {
        setState(f, 'land');
        ev.push({ type: 'land', who: f.side, x: f.x, y: f.y });
      } else if (f.state === 'attack') {
        // mendarat saat serangan udara / uppercut
        const m = f.move;
        if (!m.rise || f.st > m.startup + 2) { f.move = null; setState(f, 'land'); }
      }
    }
  }
  f.x = Math.max(STAGE.left, Math.min(STAGE.right, f.x));
}

export function hurtbox(f) {
  if (f.def.bag) return { l: f.x - 34, r: f.x + 34, t: f.y - 200, b: f.y - 30 };
  if (f.invuln > 0 || f.state === 'down' || f.state === 'ko') return null;
  const s = f.def.scale;
  const h = f.state === 'jump' ? 135 : f.state === 'dodge' ? 120 : 168;
  return { l: f.x - 30 * s, r: f.x + 30 * s, t: f.y - h * s, b: f.y };
}

export function hitbox(f) {
  if (f.state !== 'attack' || f.hasHit) return null;
  const m = f.move;
  if (f.st < m.startup || f.st >= m.startup + m.active) return null;
  const s = f.def.scale;
  const a = f.x + f.facing * 10 * s;
  const b = f.x + f.facing * m.reach * s;
  return { l: Math.min(a, b), r: Math.max(a, b), t: f.y + (m.y - m.h / 2) * s, b: f.y + (m.y + m.h / 2) * s };
}

const overlap = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

function resolveHit(att, def, m, hb, match) {
  const ev = match.events;
  att.hasHit = true;
  const cx = att.facing > 0 ? Math.min(hb.r, def.x) : Math.max(hb.l, def.x);
  const cy = (hb.t + hb.b) / 2;
  const facingAtt = sgn(att.x - def.x) === def.facing || att.x === def.x;
  const blocking = (def.state === 'block' || def.state === 'blockstun') && facingAtt && grounded(def);

  if (blocking) {
    const chip = Math.round(m.dmg * 0.12);
    def.hp = Math.max(1, def.hp - chip);
    setState(def, 'blockstun');
    def.stun = m.blockstun;
    def.vx = att.facing * m.kb * 0.9 * def.def.weight;
    att.meter = Math.min(100, att.meter + m.meter * 0.5);
    def.meter = Math.min(100, def.meter + 4);
    def.stats.blocked++;
    match.hitstop = 4;
    ev.push({ type: 'block', who: def.side, x: cx, y: cy });
    pushOffWall(att, def, m);
    return;
  }

  // Armor: jurus Raja Kos menahan serangan tanpa terpental
  if (def.state === 'attack' && def.move && def.move.armor && def.st < def.move.startup + def.move.active) {
    const dmg = Math.round(m.dmg * 0.6);
    def.hp = Math.max(0, def.hp - dmg);
    def.flash = 6;
    match.hitstop = 6;
    ev.push({ type: 'armor', who: def.side, x: cx, y: cy });
    if (def.hp > 0) return;
  }

  const scaling = Math.max(0.4, 1 - def.combo * 0.12);
  const dmg = Math.round(m.dmg * scaling);
  const power0 = att.moveName === 'special' ? 3 : m.dmg >= 80 ? 2 : 1;
  if (def.def.bag) {
    // samsak: tidak bisa kalah, hanya menghitung damage & combo
    if (def.state !== 'hitstun') def.combo = 0;
    def.combo++;
    def.flash = 5;
    att.stats.hits++;
    att.stats.damage += dmg;
    att.stats.maxCombo = Math.max(att.stats.maxCombo, def.combo);
    att.meter = Math.min(100, att.meter + m.meter);
    setState(def, 'hitstun');
    def.stun = m.hitstun + 6;
    def.swing = (def.swing || 0) + att.facing * (2 + power0 * 3);
    match.hitstop = m.hitstop || 6;
    ev.push({ type: 'hit', who: def.side, x: cx, y: cy, fx: m.fx, power: power0, combo: def.combo, dmg });
    return;
  }
  def.stats.taken++;
  if (match.training === 'tahan' && def.side === 0) {
    // latihan bertahan: darah tidak habis, yang dihitung jumlah kena
    def.hp = def.def.hp + dmg;
  }
  def.hp = Math.max(0, def.hp - dmg);
  def.combo++;
  def.flash = 5;
  att.stats.hits++;
  att.stats.damage += dmg;
  att.stats.maxCombo = Math.max(att.stats.maxCombo, def.combo);
  att.meter = Math.min(100, att.meter + m.meter);
  def.meter = Math.min(100, def.meter + dmg * 0.05 * (def.def.meterGain || 1));
  def.move = null;

  const w = def.def.weight;
  if (def.hp <= 0) {
    setState(def, 'ko');
    def.air = true;
    def.vy = -12;
    def.y -= 1;
    def.vx = att.facing * 7 * w;
    match.hitstop = 20;
    ev.push({ type: 'hit', who: def.side, x: cx, y: cy, fx: 'K.O.!', power: 3, combo: def.combo });
    return;
  }
  if (m.knockdown || m.launch || !grounded(def)) {
    setState(def, 'hitstun');
    def.air = true;
    def.vy = m.launch || -9;
    def.y -= 1;
    def.vx = att.facing * m.kb * w;
    def.stun = 999;
  } else {
    setState(def, 'hitstun');
    def.stun = m.hitstun;
    def.vx = att.facing * m.kb * w;
  }
  match.hitstop = m.hitstop || 7;
  pushOffWall(att, def, m);
  ev.push({ type: 'hit', who: def.side, x: cx, y: cy, fx: m.fx, power: power0, combo: def.combo, dmg });
}

function pushOffWall(att, def, m) {
  if (def.x <= STAGE.left + 1 || def.x >= STAGE.right - 1) {
    if (grounded(att)) att.vx = -att.facing * m.kb * 0.8;
  }
}

function separate(a, b) {
  if (a.state === 'ko' || b.state === 'ko') return;
  if (a.def.bag || b.def.bag) {
    const bag = a.def.bag ? a : b, f = a.def.bag ? b : a;
    const minD = 30 * f.def.scale + 34;
    const dx = f.x - bag.x;
    if (Math.abs(dx) < minD) f.x = bag.x + (dx === 0 ? -1 : sgn(dx)) * minD;
    f.x = Math.max(STAGE.left, Math.min(STAGE.right, f.x));
    return;
  }
  const minD = 30 * a.def.scale + 30 * b.def.scale;
  const dx = b.x - a.x;
  if (Math.abs(dx) >= minD || Math.abs(a.y - b.y) > 110) return;
  const push = (minD - Math.abs(dx)) / 2;
  const d = dx === 0 ? (a.side === 0 ? 1 : -1) : sgn(dx);
  a.x -= d * push;
  b.x += d * push;
  for (const f of [a, b]) f.x = Math.max(STAGE.left, Math.min(STAGE.right, f.x));
  // jika terjepit di dinding, dorong yang satunya
  if (Math.abs(b.x - a.x) < minD - 1) {
    if (a.x <= STAGE.left || a.x >= STAGE.right) b.x = a.x + d * minD;
    else a.x = b.x - d * minD;
  }
}

function autoFace(f, o) {
  if (['idle', 'walk', 'block', 'land', 'jump'].includes(f.state) && grounded(f)) {
    const d = sgn(o.x - f.x);
    if (d) f.facing = d;
  }
}

// ---------- Match ----------
export class Match {
  // opts.training: 'samsak' | 'tahan' (latihan 1 sesi, tanpa ronde)
  // opts.roundTime (detik), opts.roundsToWin, opts.maxRounds, opts.hpMult: format pertandingan (mis. turnamen lebih panjang)
  constructor(defA, defB, opts = {}) {
    this.training = opts.training || null;
    this.roundTime = opts.roundTime || ROUND_TIME;
    this.roundsToWin = opts.roundsToWin || ROUNDS_TO_WIN;
    this.maxRounds = opts.maxRounds || Math.max(MAX_ROUNDS, this.roundsToWin * 2 + 1);
    const hp = opts.hpMult && opts.hpMult !== 1 ? (d) => ({ ...d, hp: Math.round(d.hp * opts.hpMult) }) : (d) => d;
    this.fighters = [createFighter(hp(defA), 0), createFighter(hp(defB), 1)];
    this.round = 0;
    this.events = [];
    this.result = null; // {winner: 0|1|-1}
    this.frame = 0;
    this.newRound();
  }

  newRound() {
    this.round++;
    const [a, b] = this.fighters;
    resetFighter(a, 300, 1);
    resetFighter(b, this.training === 'samsak' ? 600 : 660, -1);
    this.timer = this.roundTime * FPS;
    this.phase = 'intro';
    this.phaseT = 0;
    this.hitstop = 0;
    this.slow = 0;
    this.roundWinner = null;
    this.events.push({ type: 'roundStart', round: this.round });
  }

  update(inputs) {
    this.events = [];
    this.frame++;
    if (this.phase === 'matchEnd') return;
    this.phaseT++;
    if (this.slow > 0) {
      this.slow--;
      if (this.slow % 3 !== 0) return;
    }
    if (this.hitstop > 0) { this.hitstop--; return; }

    const [a, b] = this.fighters;
    const live = this.phase === 'fight';
    const ia = live ? inputs[0] : blankInput();
    const ib = live ? inputs[1] : blankInput();

    if (this.phase === 'intro') {
      if (this.phaseT === 70) this.events.push({ type: 'fightStart' });
      if (this.phaseT >= 70) this.phase = 'fight';
    }

    control(a, ia, this.events);
    control(b, ib, this.events);
    physics(a, this.events);
    physics(b, this.events);
    separate(a, b);

    if (live) {
      // Hitung dulu kedua sisi agar saling-kena (trade) adil
      const boxA = hitbox(a), boxB = hitbox(b);
      const hitA = overlap(boxA, hurtbox(b)) && { m: a.move, box: boxA };
      const hitB = overlap(boxB, hurtbox(a)) && { m: b.move, box: boxB };
      if (hitA) resolveHit(a, b, hitA.m, hitA.box, this);
      if (hitB) resolveHit(b, a, hitB.m, hitB.box, this);
    }

    autoFace(a, b);
    autoFace(b, a);

    if (this.phase === 'fight' && this.training) {
      this.timer--;
      const over = this.timer <= 0 || (this.training === 'tahan' && a.stats.taken >= TAHAN_LIVES);
      if (over) {
        this.phase = 'matchEnd';
        this.result = { winner: 0, training: this.training };
        this.events.push({ type: 'matchEnd', winner: 0 });
      }
    } else if (this.phase === 'fight') {
      this.timer--;
      const koA = a.hp <= 0, koB = b.hp <= 0;
      if (koA || koB) {
        this.endRound(koA && koB ? -1 : koA ? 1 : 0, 'ko');
      } else if (this.timer <= 0) {
        const pa = a.hp / a.def.hp, pb = b.hp / b.def.hp;
        this.endRound(Math.abs(pa - pb) < 0.001 ? -1 : pa > pb ? 0 : 1, 'time');
      }
    } else if (this.phase === 'roundEnd') {
      if (this.phaseT === 70 && this.roundWinner >= 0) {
        const w = this.fighters[this.roundWinner];
        if (w.state !== 'ko') { setState(w, 'win'); w.vx = 0; }
      }
      if (this.phaseT >= 200) {
        const done = a.wins >= this.roundsToWin || b.wins >= this.roundsToWin || this.round >= this.maxRounds;
        if (done) {
          this.phase = 'matchEnd';
          const winner = a.wins === b.wins ? -1 : a.wins > b.wins ? 0 : 1;
          this.result = { winner };
          this.events.push({ type: 'matchEnd', winner });
        } else this.newRound();
      }
    }
  }

  endRound(winner, how) {
    this.phase = 'roundEnd';
    this.phaseT = 0;
    this.roundWinner = winner;
    if (winner === -1) { this.fighters[0].wins++; this.fighters[1].wins++; }
    else {
      this.fighters[winner].wins++;
      if (how === 'ko') this.fighters[winner].stats.kos++;
    }
    if (how === 'ko') this.slow = 90;
    this.events.push({ type: 'roundEnd', winner, how });
  }
}
