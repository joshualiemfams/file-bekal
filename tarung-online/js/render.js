// Gambar kartun 2D: petarung, arena underground, efek, dan HUD.
import { STAGE } from './engine.js';

const INK = '#1a1026';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------- Pose ----------------
// Koordinat relatif telapak kaki, menghadap kanan, y negatif = ke atas.
const BASE = {
  hip: [0, -78], neck: [4, -128], head: [8, -160],
  elbowF: [30, -104], fistF: [42, -128], elbowB: [8, -100], fistB: [26, -136],
  kneeF: [20, -40], footF: [28, 0], kneeB: [-14, -40], footB: [-24, 0],
};
const JOINTS = Object.keys(BASE);

function P(over) {
  const p = {};
  for (const j of JOINTS) p[j] = over[j] ? [...over[j]] : [...BASE[j]];
  return p;
}

function shiftUpper(p, dx, dy) {
  for (const j of ['neck', 'head', 'elbowF', 'fistF', 'elbowB', 'fistB']) { p[j][0] += dx; p[j][1] += dy; }
  return p;
}

function phaseOf(f) {
  const m = f.move;
  if (!m) return { ph: 'none', k: 0 };
  if (f.st < m.startup) return { ph: 'startup', k: f.st / m.startup };
  if (f.st < m.startup + m.active) return { ph: 'active', k: (f.st - m.startup) / m.active };
  return { ph: 'recovery', k: (f.st - m.startup - m.active) / m.recovery };
}

function targetPose(f, t) {
  const bob = Math.sin(t * 0.12 + f.side * 2) * 2.5;
  switch (f.state) {
    case 'idle': case 'land': {
      const p = P({ hip: [0, -78 + bob * 0.5] });
      return shiftUpper(p, 0, bob);
    }
    case 'walk': {
      const ph = t * 0.28;
      const p = P({
        footF: [24 + Math.sin(ph) * 16, -Math.max(0, Math.cos(ph)) * 10],
        footB: [-20 - Math.sin(ph) * 16, -Math.max(0, -Math.cos(ph)) * 10],
        kneeF: [20 + Math.sin(ph) * 8, -42], kneeB: [-12 - Math.sin(ph) * 8, -42],
        hip: [0, -78 + Math.abs(Math.sin(ph)) * -3],
      });
      return shiftUpper(p, 0, Math.abs(Math.sin(ph)) * -3);
    }
    case 'jump':
      return P({
        hip: [0, -84], kneeF: [26, -62], footF: [16, -30], kneeB: [-2, -56], footB: [-22, -32],
        elbowF: [28, -112], fistF: [38, -138], elbowB: [4, -110], fistB: [20, -142],
      });
    case 'block':
    case 'blockstun': {
      const p = P({
        hip: [-2, -72], neck: [2, -122], head: [6, -152],
        elbowF: [26, -118], fistF: [30, -150], elbowB: [18, -112], fistB: [22, -140],
        kneeF: [22, -36], kneeB: [-14, -36],
      });
      return f.state === 'blockstun' ? shiftUpper(p, -4, 2) : p;
    }
    case 'dodge':
      return P({
        hip: [-4, -60], neck: [-10, -104], head: [-14, -134], kneeF: [24, -30], kneeB: [-20, -28], footB: [-34, 0],
        elbowF: [10, -92], fistF: [24, -110], elbowB: [-6, -88], fistB: [10, -112],
      });
    case 'hitstun':
    case 'ko':
    case 'down':
      return P({
        hip: [-4, -76], neck: [-16, -122], head: [-28, -148],
        elbowF: [-2, -136], fistF: [-14, -158], elbowB: [-30, -114], fistB: [-44, -130],
        kneeF: [24, -42], footF: [34, -4], kneeB: [-10, -40],
      });
    case 'win': {
      const hop = Math.abs(Math.sin(t * 0.15)) * -10;
      const p = P({ elbowF: [14, -176], fistF: [12, -214], elbowB: [-14, -112], fistB: [-4, -134] });
      return shiftUpper(p, 0, hop * 0.3);
    }
    case 'attack':
      return attackPose(f);
    default:
      return P({});
  }
}

function attackPose(f) {
  const { ph, k } = phaseOf(f);
  const m = f.move;
  const s = 1; // reach sudah dalam skala petarung, gambar ikut skala
  const R = m.reach * s;
  const name = f.moveName;
  const kind = m.kind;

  if (name === 'punch' || name === 'airPunch') {
    const air = name === 'airPunch';
    if (ph === 'startup') return P({ fistF: [10, -126], elbowF: [6, -108], neck: [0, -128], head: [2, -160], ...(air ? jumpLegs() : {}) });
    const ext = ph === 'active' ? 1 : 1 - k;
    const fy = air ? -100 : -122;
    return P({
      fistF: [lerp(20, R, ext), lerp(-126, fy, ext)], elbowF: [lerp(16, R * 0.58, ext), lerp(-108, fy + 4, ext)],
      neck: [lerp(4, 14, ext), -126], head: [lerp(8, 22, ext), -157],
      fistB: [14, -134], elbowB: [0, -104],
      ...(air ? jumpLegs() : { footB: [-34, 0], kneeB: [-20, -38] }),
    });
  }
  if (name === 'kick' || name === 'airKick') {
    const air = name === 'airKick';
    if (ph === 'startup') return P({ kneeF: [28, -74], footF: [12, -52], hip: [-4, -80], neck: [-4, -128], head: [-4, -160], ...(air ? { kneeB: [-2, -56], footB: [-22, -32] } : {}) });
    const ext = ph === 'active' ? 1 : 1 - k;
    const fy = air ? -55 : -84;
    return P({
      footF: [lerp(14, R, ext), lerp(-52, fy, ext)], kneeF: [lerp(26, R * 0.5, ext), lerp(-72, fy - 6, ext)],
      hip: [-6, -80], neck: [lerp(-4, -16, ext), -124], head: [lerp(-4, -24, ext), -154],
      elbowF: [-2, -108], fistF: [10, -132], elbowB: [-24, -104], fistB: [-34, -120],
      ...(air ? { kneeB: [-6, -56], footB: [-26, -34] } : { kneeB: [-12, -40], footB: [-22, 0] }),
    });
  }
  // special
  if (kind === 'uppercut') {
    if (ph === 'startup') return P({ hip: [0, -62], neck: [8, -108], head: [12, -138], elbowF: [24, -70], fistF: [30, -58], kneeF: [24, -30], kneeB: [-16, -30] });
    return P({
      hip: [0, -84], neck: [6, -134], head: [8, -166], elbowF: [24, -162], fistF: [26, -206],
      elbowB: [-8, -110], fistB: [6, -128], kneeF: [22, -62], footF: [14, -28], kneeB: [-8, -46], footB: [-18, -10],
    });
  }
  if (kind === 'flyingKick') {
    if (ph === 'startup') return P({ hip: [-6, -70], neck: [-16, -118], head: [-22, -148], kneeF: [22, -78], footF: [6, -60] });
    const ext = ph === 'active' ? 1 : 1 - k;
    return P({
      hip: [0, -88], neck: [lerp(-16, -46, ext), lerp(-124, -112, ext)], head: [lerp(-22, -72, ext), lerp(-150, -122, ext)],
      kneeF: [lerp(22, 52, ext), -92], footF: [lerp(10, R, ext), -96], kneeB: [-14, -66], footB: [-34, -50],
      elbowF: [-24, -128], fistF: [-38, -146], elbowB: [-40, -96], fistB: [-56, -104],
    });
  }
  // raja
  if (ph === 'startup') return P({ hip: [-6, -72], neck: [-12, -120], head: [-16, -150], elbowF: [6, -100], fistF: [14, -112], kneeB: [-20, -36], footB: [-34, 0] });
  const run = Math.sin(f.st * 0.6) * 12;
  return P({
    hip: [2, -74], neck: [36, -116], head: [50, -138], elbowF: [44, -96], fistF: [32, -84], elbowB: [24, -92], fistB: [14, -80],
    kneeF: [24 + run * 0.5, -44], footF: [26 + run, 0], kneeB: [-10 - run * 0.5, -40], footB: [-22 - run, 0],
  });
}

function jumpLegs() {
  return { hip: [0, -84], kneeF: [26, -62], footF: [16, -30], kneeB: [-2, -56], footB: [-22, -32] };
}

// ---------------- Primitive ----------------
function limb(ctx, a, b, w, color) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 6;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
}

function blob(ctx, x, y, r, color, ry) {
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, y, r, ry || r, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
}

function chain(ctx, pts, w, colorA, colorB) {
  limb(ctx, pts[0], pts[1], w, colorA);
  limb(ctx, pts[1], pts[2], w * 0.9, colorB || colorA);
}

// ---------------- Kepala ----------------
// look: tampilan hasil kosmetik (lihat cosmetics.js composeLook)
export function drawHead(ctx, look, x, y, lookDir, expr, t, flash) {
  const skin = flash ? '#ffffff' : look.skin;
  const hairC = flash ? '#ffffff' : (look.hairColor || '#1a0f0a');
  const headC = flash ? '#ffffff' : (look.headColor || '#ff3b3b');
  const r = look.build === 'big' ? 27 : 24;
  ctx.save();
  ctx.translate(x, y);
  // rambut belakang / ekor ikat kepala
  if (look.hair === 'kuncir') {
    const sw = Math.sin(t * 0.2) * 6;
    limb(ctx, [-16, -6], [-40, 6 + sw], 12, hairC);
    blob(ctx, -44, 10 + sw, 9, headC);
  }
  if (look.head === 'ikat') {
    const sw = Math.sin(t * 0.25) * 5;
    limb(ctx, [-20, -10], [-40, -2 + sw], 7, headC);
    limb(ctx, [-20, -6], [-36, 10 + sw], 7, headC);
  }
  blob(ctx, 0, 0, r, skin);
  blob(ctx, -10, 4, 7, skin); // telinga
  ctx.strokeStyle = INK; ctx.lineWidth = 3;
  // rambut
  if (look.head !== 'kupluk' && look.head !== 'bandana') {
    ctx.fillStyle = hairC;
    if (look.hair === 'spiky') {
      ctx.beginPath();
      ctx.moveTo(-24, -4);
      for (let i = 0; i <= 6; i++) ctx.lineTo(-24 + i * 8, i % 2 ? -36 : -22);
      ctx.lineTo(24, -6); ctx.quadraticCurveTo(0, -18, -24, -4);
      ctx.fill(); ctx.stroke();
    } else if (look.hair === 'mohawk') {
      ctx.beginPath();
      ctx.moveTo(-18, -14);
      for (let i = 0; i <= 5; i++) ctx.lineTo(-18 + i * 7, i % 2 ? -44 : -30);
      ctx.lineTo(18, -16); ctx.quadraticCurveTo(0, -24, -18, -14);
      ctx.fill(); ctx.stroke();
    } else if (look.hair === 'cepak' || look.hair === 'kuncir') {
      ctx.beginPath(); ctx.arc(0, -1, r + 1, Math.PI * 1.04, Math.PI * 1.96); ctx.quadraticCurveTo(4, -12, -r, -4); ctx.fill(); ctx.stroke();
    } else if (look.hair === 'botak') {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.ellipse(-4, -16, 8, 4, -0.4, 0, 7); ctx.fill();
    }
  }
  // aksesori kepala
  if (look.head === 'ikat') {
    ctx.fillStyle = headC;
    ctx.beginPath(); ctx.rect(-25, -14, 50, 9); ctx.fill(); ctx.stroke();
  } else if (look.head === 'bandana') {
    ctx.fillStyle = headC;
    ctx.beginPath(); ctx.arc(0, -2, r + 1, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = flash ? '#fff' : '#ffcf33';
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * 8, -14 + Math.abs(i) * 2, 2.2, 0, 7); ctx.fill(); }
  } else if (look.head === 'kupluk') {
    ctx.fillStyle = headC;
    ctx.beginPath(); ctx.arc(0, -4, r + 2, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-r - 3, -10, 2 * r + 6, 9, 4); ctx.fill(); ctx.stroke();
    blob(ctx, 0, -r - 6, 6, flash ? '#fff' : '#ffffff');
  }
  // mata
  const ex = 9 + lookDir * 2;
  if (expr === 'ko') {
    ctx.strokeStyle = INK; ctx.lineWidth = 3;
    for (const ox of [ex - 4, ex + 9]) {
      ctx.beginPath(); ctx.moveTo(ox - 4, -6); ctx.lineTo(ox + 4, 2); ctx.moveTo(ox + 4, -6); ctx.lineTo(ox - 4, 2); ctx.stroke();
    }
  } else if (look.face === 'kacamata') {
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.roundRect(ex - 11, -8, 12, 9, 3); ctx.roundRect(ex + 3, -8, 12, 9, 3); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ex - 14, -6); ctx.lineTo(ex + 15, -6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(ex - 8, -7, 3, 3); ctx.fillRect(ex + 6, -7, 3, 3);
  } else {
    for (const ox of [ex - 4, ex + 9]) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(ox, -2, 4.5, expr === 'hurt' ? 2 : 5.5, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(ox + 1.5, -1, 2.2, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
    ctx.beginPath();
    const angry = expr === 'hurt' ? -1 : 1;
    ctx.moveTo(ex - 9, -10 - angry * 2); ctx.lineTo(ex - 1, -8 + angry * 2);
    ctx.moveTo(ex + 4, -8 + angry * 2); ctx.lineTo(ex + 13, -10 - angry * 2);
    ctx.stroke();
  }
  // wajah
  if (look.face === 'jenggot') {
    ctx.fillStyle = hairC; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, 6); ctx.quadraticCurveTo(ex + 4, 40, r - 2, 6); ctx.quadraticCurveTo(ex + 4, 18, -6, 6); ctx.fill(); ctx.stroke();
  }
  if (look.face === 'kumis') {
    ctx.fillStyle = hairC; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(ex + 3, 9, 13, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  if (look.face === 'plester') {
    ctx.save(); ctx.translate(ex + 14, 6); ctx.rotate(0.5);
    ctx.fillStyle = flash ? '#fff' : '#f2d2a9'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    ctx.fillRect(-7, -3, 14, 6); ctx.strokeRect(-7, -3, 14, 6);
    ctx.restore();
  }
  // mulut
  ctx.fillStyle = '#7a1a2a'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  if (expr === 'hurt' || expr === 'ko') {
    ctx.beginPath(); ctx.ellipse(ex + 4, 14, 5, 6, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (expr === 'shout') {
    ctx.beginPath(); ctx.ellipse(ex + 5, 14, 7, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (expr === 'happy') {
    ctx.beginPath(); ctx.arc(ex + 4, 11, 7, 0.1, Math.PI - 0.1); ctx.fill(); ctx.stroke();
  } else if (look.face !== 'kumis') {
    ctx.beginPath(); ctx.moveTo(ex - 2, 14); ctx.lineTo(ex + 10, 12); ctx.stroke();
  }
  ctx.restore();
}

// ---------------- Petarung ----------------
const rstate = new WeakMap();

export function drawFighter(ctx, f, opp, t, floorY = STAGE.floor) {
  if (f.def.bag) return drawBag(ctx, f, t);
  const s = f.def.scale;
  let rs = rstate.get(f);
  const target = targetPose(f, t);
  if (!rs) { rs = { pose: target, koAng: 0, trail: [] }; rstate.set(f, rs); }
  const snap = f.state === 'attack' ? 0.65 : 0.4;
  for (const j of JOINTS) {
    rs.pose[j][0] = lerp(rs.pose[j][0], target[j][0], snap);
    rs.pose[j][1] = lerp(rs.pose[j][1], target[j][1], snap);
  }
  const lying = f.state === 'ko' || f.state === 'down';
  rs.koAng = lerp(rs.koAng, lying && f.y >= floorY - 2 ? Math.PI / 2 : lying ? 0.6 : 0, 0.2);
  const p = rs.pose;
  const flash = f.flash > 0 && f.flash % 2 === 1;

  // bayangan
  const air = clamp((floorY - f.y) / 200, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(f.x, floorY + 4, 46 * s * (1 - air * 0.5), 9 * (1 - air * 0.5), 0, 0, 7); ctx.fill();

  // bayangan gerak saat menghindar / jurus
  const ghost = f.state === 'dodge' || (f.state === 'attack' && f.moveName === 'special');
  if (ghost && t % 3 === 0) rs.trail.push({ x: f.x, y: f.y, life: 10 });
  rs.trail = rs.trail.filter((g) => --g.life > 0);

  const body = (alpha, ox, oy) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(ox, oy);
    ctx.scale(f.facing * s, s);
    if (rs.koAng > 0.01) { ctx.translate(0, -8 * Math.sin(rs.koAng)); ctx.rotate(-rs.koAng); }
    drawBody(ctx, f.def.look, p, f, opp, t, flash);
    ctx.restore();
  };
  for (const g of rs.trail) body(g.life / 30, g.x, g.y);
  const blink = f.invuln > 0 && f.state !== 'down' && f.state !== 'dodge' && t % 4 < 2;
  body(blink ? 0.55 : f.state === 'dodge' ? 0.75 : 1, f.x, f.y);
}

const BUILD = {
  slim: { torso: 26, leg: 13, arm: 11 },
  normal: { torso: 32, leg: 14, arm: 12 },
  big: { torso: 42, leg: 17, arm: 15, belly: true },
};

function darker(hex, k = 0.78) {
  if (!hex || hex[0] !== '#') return hex;
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.round(v * k).toString(16).padStart(2, '0');
  return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

function drawBody(ctx, look, p, f, opp, t, flash) {
  const C = (c) => (flash ? '#ffffff' : c);
  const B = BUILD[look.build] || BUILD.normal;
  const skin = C(look.skin);
  const shade = C(darker(look.skin));
  const top = look.top || 'none';
  const topC = C(look.topColor || '#ffffff');
  const topShade = C(darker(look.topColor || '#ffffff'));
  const shorts = C(look.shorts || '#8a8399');
  const sleeveFull = top === 'silat' || top === 'jaket';
  const sleeveShort = top === 'kaos';

  // kaki belakang
  limb(ctx, p.hip, p.kneeB, B.leg + 3, shorts);
  limb(ctx, p.kneeB, p.footB, B.leg, shade);
  foot(ctx, p.footB, look, shade, flash);
  // lengan belakang
  arm(ctx, p.neck, p.elbowB, p.fistB, B.arm, shade, sleeveFull, sleeveShort, topShade);
  tattooArm(ctx, look, p.neck, p.elbowB, p.fistB, sleeveFull, sleeveShort, flash);
  hand(ctx, p.fistB, look, shade, true, flash);

  // badan
  limb(ctx, p.hip, p.neck, B.torso, top === 'none' ? skin : topC);
  if (B.belly) {
    const mx = (p.hip[0] + p.neck[0]) / 2 + 10, my = (p.hip[1] + p.neck[1]) / 2 + 6;
    blob(ctx, mx, my, 26, top === 'none' ? skin : topC, 24);
    ctx.fillStyle = flash ? '#fff' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.ellipse(mx + 8, my - 6, 7, 4, -0.5, 0, 7); ctx.fill();
  }
  const mx = (p.hip[0] + p.neck[0]) / 2, my = (p.hip[1] + p.neck[1]) / 2;
  if (top === 'none') {
    ctx.strokeStyle = shade; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(mx + 6, my - 10, 7, 0.2, Math.PI - 0.2); ctx.stroke();
    tattooAt(ctx, look.tattoo, mx + 4, my - 2, 0, 1.2, flash);
  } else if (top === 'singlet') {
    ctx.strokeStyle = skin; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.neck[0] + 8, p.neck[1] + 4); ctx.lineTo(p.neck[0] + 12, p.neck[1] + 14); ctx.stroke();
  } else if (top === 'silat') {
    const bx = lerp(p.hip[0], p.neck[0], 0.2), by = lerp(p.hip[1], p.neck[1], 0.2);
    limb(ctx, [bx - 14, by], [bx + 14, by], 7, C(look.trim || '#ffcf33'));
    limb(ctx, [bx - 8, by + 2], [bx - 20, by + 18], 5, C(look.trim || '#ffcf33'));
  } else if (top === 'jaket') {
    ctx.strokeStyle = C(darker(look.topColor, 0.6)); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(p.neck[0] + 6, p.neck[1] + 6); ctx.lineTo(lerp(p.hip[0], p.neck[0], 0.15) + 6, lerp(p.hip[1], p.neck[1], 0.15)); ctx.stroke();
    limb(ctx, [p.neck[0] - 10, p.neck[1] + 2], [p.neck[0] + 12, p.neck[1] + 2], 8, topShade);
  } else if (top === 'kaos') {
    limb(ctx, [p.neck[0] - 6, p.neck[1] + 3], [p.neck[0] + 10, p.neck[1] + 3], 4, topShade);
  }
  // celana
  blob(ctx, p.hip[0], p.hip[1] + 4, B.torso * 0.62, shorts, B.torso * 0.48);
  ctx.strokeStyle = C(look.trim || '#b9b2c9'); ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(p.hip[0] - B.torso * 0.5, p.hip[1] - 6); ctx.lineTo(p.hip[0] + B.torso * 0.5, p.hip[1] - 6); ctx.stroke();

  // kaki depan
  limb(ctx, p.hip, p.kneeF, B.leg + 3, shorts);
  limb(ctx, p.kneeF, p.footF, B.leg, skin);
  foot(ctx, p.footF, look, skin, flash);

  // kepala
  const expr = f.state === 'ko' ? 'ko' : f.state === 'hitstun' || f.state === 'down' ? 'hurt' : f.state === 'win' ? 'happy' : f.state === 'attack' ? 'shout' : 'normal';
  const lookDir = opp ? clamp((opp.y - f.y) / 200, -1, 1) : 0;
  drawHead(ctx, look, p.head[0], p.head[1], lookDir, expr, t, flash);

  // lengan depan
  arm(ctx, p.neck, p.elbowF, p.fistF, B.arm, skin, sleeveFull, sleeveShort, topC);
  tattooArm(ctx, look, p.neck, p.elbowF, p.fistF, sleeveFull, sleeveShort, flash);
  hand(ctx, p.fistF, look, skin, false, flash);
}

function arm(ctx, sh, el, fi, w, skin, full, short, topC) {
  limb(ctx, sh, el, w, full ? topC : skin);
  limb(ctx, el, fi, w * 0.9, full ? topC : skin);
  if (short) limb(ctx, sh, lerp2(sh, el, 0.5), w + 5, topC);
}

function tattooArm(ctx, look, sh, el, fi, full, short, flash) {
  if (!look.tattoo || look.tattoo === 'none' || full) return;
  const [a, b] = short ? [el, fi] : [sh, el];
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const m = lerp2(a, b, short ? 0.45 : 0.6);
  tattooAt(ctx, look.tattoo, m[0], m[1], ang, 0.8, flash);
}

function tattooAt(ctx, kind, x, y, ang, sc, flash) {
  if (!kind || kind === 'none') return;
  const ink = flash ? '#ddd' : '#2a1f4a';
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sc, sc);
  ctx.lineWidth = 1.6; ctx.strokeStyle = ink; ctx.fillStyle = ink;
  switch (kind) {
    case 'bintang': star(ctx, 0, 0, 5, ink); break;
    case 'mawar':
      ctx.fillStyle = flash ? '#eee' : '#d81b4a'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#eee' : '#2f9b4a'; ctx.beginPath(); ctx.ellipse(-6, 2, 3, 1.6, 0.4, 0, 7); ctx.fill();
      break;
    case 'tribal':
      ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-9, 0);
      for (let i = 0; i < 6; i++) ctx.lineTo(-9 + i * 3.6, i % 2 ? -4 : 4);
      ctx.stroke(); break;
    case 'ibu':
      ctx.fillStyle = flash ? '#eee' : '#d81b4a';
      ctx.beginPath(); ctx.moveTo(0, 4); ctx.bezierCurveTo(-9, -2, -4, -8, 0, -3); ctx.bezierCurveTo(4, -8, 9, -2, 0, 4); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 4px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('IBU', 0, 0.5);
      break;
    case 'naga':
      ctx.strokeStyle = flash ? '#eee' : '#1f8a4a'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-10, 0);
      ctx.bezierCurveTo(-6, -6, -2, 6, 2, 0); ctx.bezierCurveTo(5, -5, 8, 3, 10, -1); ctx.stroke();
      ctx.fillStyle = flash ? '#eee' : '#d81b1b'; ctx.beginPath(); ctx.arc(10, -1, 2, 0, 7); ctx.fill();
      break;
    case 'mahkota':
      ctx.fillStyle = flash ? '#eee' : '#ffcc33';
      ctx.beginPath(); ctx.moveTo(-6, 3); ctx.lineTo(-6, -3); ctx.lineTo(-3, 0); ctx.lineTo(0, -5); ctx.lineTo(3, 0); ctx.lineTo(6, -3); ctx.lineTo(6, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
  }
  ctx.restore();
}

function hand(ctx, pt, look, skin, back, flash) {
  const c = flash ? '#fff' : (back ? darker(look.handsColor || '#fff') : look.handsColor || '#fff');
  if (look.hands === 'tinju') {
    blob(ctx, pt[0], pt[1], back ? 13 : 14, c);
    if (!back) {
      ctx.fillStyle = flash ? '#fff' : 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(pt[0] + 3, pt[1] - 5, 5, 3, -0.4, 0, 7); ctx.fill();
    }
  } else if (look.hands === 'perban') {
    blob(ctx, pt[0], pt[1], 10, c);
    ctx.strokeStyle = flash ? '#fff' : 'rgba(26,16,38,0.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pt[0] - 7, pt[1] - 3); ctx.lineTo(pt[0] + 7, pt[1] + 1); ctx.moveTo(pt[0] - 7, pt[1] + 2); ctx.lineTo(pt[0] + 6, pt[1] + 6); ctx.stroke();
  } else {
    blob(ctx, pt[0], pt[1], 10.5, skin);
  }
}

function foot(ctx, pt, look, skin, flash) {
  ctx.strokeStyle = INK; ctx.lineWidth = 3;
  const c = flash ? '#fff' : look.feetColor || '#ffffff';
  if (look.feet === 'sepatu') {
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(pt[0] + 6, pt[1] - 5, 13, 7, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (look.feet === 'sandal') {
    ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(pt[0] + 6, pt[1] - 5, 11, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(pt[0] + 6, pt[1] + 1, 15, 3.5, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(pt[0] + 6, pt[1] - 4, 12, 5.5, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
}

function lerp2(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }

// ---------------- Samsak ----------------
const bagState = new WeakMap();
function drawBag(ctx, f, t) {
  let st = bagState.get(f);
  if (!st) { st = { ang: 0, vel: 0 }; bagState.set(f, st); }
  if (f.swing) { st.vel += f.swing * 0.006; f.swing = 0; }
  st.vel += -st.ang * 0.02; st.vel *= 0.96; st.ang += st.vel;
  const flash = f.flash > 0 && f.flash % 2 === 1;
  const topY = 10, bagTop = f.y - 205, bagBot = f.y - 30;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(f.x + st.ang * 300, STAGE.floor + 4, 40, 8, 0, 0, 7); ctx.fill();
  ctx.save();
  ctx.translate(f.x, topY); ctx.rotate(st.ang);
  ctx.strokeStyle = '#8a8399'; ctx.lineWidth = 4; ctx.setLineDash([8, 5]);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, bagTop - topY); ctx.stroke();
  ctx.setLineDash([]);
  const h = bagBot - bagTop;
  ctx.fillStyle = flash ? '#ffffff' : '#d8323c'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(-36, bagTop - topY, 72, h, 26); ctx.fill(); ctx.stroke();
  ctx.fillStyle = flash ? '#ffffff' : '#2a2438';
  for (const k of [0.18, 0.82]) { ctx.fillRect(-36, bagTop - topY + h * k - 7, 72, 14); ctx.strokeRect(-36, bagTop - topY + h * k - 7, 72, 14); }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-16, bagTop - topY + h * 0.45, 7, 30, 0, 0, 7); ctx.fill();
  comicText(ctx, 'SASANA', 0, bagTop - topY + h * 0.5, 18, '#ffd23f');
  ctx.restore();
}

// ---------------- Arena ----------------
let bgCache = null;
const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const CROWD = Array.from({ length: 46 }, (_, i) => ({
  x: (i % 23) * 44 + (i >= 23 ? 22 : 0) + rand() * 10,
  row: i >= 23 ? 1 : 0, c: ['#3b1d6e', '#5a1f6b', '#1f3a6e', '#6b1f4a', '#2a2a6e'][Math.floor(rand() * 5)],
  ph: rand() * 6, h: 0.85 + rand() * 0.3, arm: rand() < 0.5,
}));

function buildBackground() {
  const c = document.createElement('canvas');
  c.width = STAGE.w; c.height = STAGE.h;
  const g = c.getContext('2d');
  // langit-langit
  let gr = g.createLinearGradient(0, 0, 0, 300);
  gr.addColorStop(0, '#12062b'); gr.addColorStop(1, '#3d1466');
  g.fillStyle = gr; g.fillRect(0, 0, STAGE.w, 330);
  // dinding bata
  for (let y = 70; y < 330; y += 22) {
    for (let x = (y / 22) % 2 ? -30 : 0; x < STAGE.w; x += 60) {
      g.fillStyle = `hsl(${270 + ((x * 7 + y) % 30)}, 45%, ${20 + ((x + y * 3) % 7)}%)`;
      g.fillRect(x + 2, y + 2, 56, 18);
    }
  }
  // pintu rolling
  for (const dx of [30, 750]) {
    g.fillStyle = '#4b4f6e'; g.fillRect(dx, 120, 180, 210);
    g.strokeStyle = '#2a2d45'; g.lineWidth = 3;
    for (let y = 126; y < 330; y += 10) { g.beginPath(); g.moveTo(dx, y); g.lineTo(dx + 180, y); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = 5; g.strokeRect(dx, 120, 180, 210);
  }
  // grafiti
  graffiti(g, 'UNDERGROUND', 480, 150, 58, -0.04, ['#ff3fa4', '#ffd23f', '#33e1ff']);
  graffiti(g, 'FIGHT NIGHT', 480, 205, 34, 0.03, ['#33e1ff', '#7aff5a', '#ffd23f']);
  graffiti(g, 'GANG 7', 120, 170, 26, -0.15, ['#7aff5a', '#ff7a1a']);
  graffiti(g, 'JAGOAN!', 840, 175, 24, 0.12, ['#ffd23f', '#ff3fa4']);
  // lantai beton
  gr = g.createLinearGradient(0, 400, 0, 540);
  gr.addColorStop(0, '#5b5470'); gr.addColorStop(1, '#2a2438');
  g.fillStyle = gr; g.fillRect(0, 400, STAGE.w, 140);
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
  for (let x = -400; x < 1400; x += 90) { g.beginPath(); g.moveTo(480 + (x - 480) * 0.45, 400); g.lineTo(x, 540); g.stroke(); }
  // lingkaran cat arena
  g.strokeStyle = '#ff3b3b'; g.lineWidth = 8;
  g.beginPath(); g.ellipse(480, 478, 330, 46, 0, 0, 7); g.stroke();
  g.strokeStyle = '#ffd23f'; g.lineWidth = 3;
  g.beginPath(); g.ellipse(480, 478, 315, 40, 0, 0, 7); g.stroke();
  // garis hazard di pinggir
  for (const dx of [0, 900]) {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#1a1026' : '#ffd23f';
      g.beginPath(); g.moveTo(dx + i * 10, 400); g.lineTo(dx + i * 10 + 10, 400); g.lineTo(dx + i * 10 - 30, 540); g.lineTo(dx + i * 10 - 40, 540); g.fill();
    }
  }
  // drum oli
  for (const dx of [70, 890]) drum(g, dx, 420);
  return c;
}

function graffiti(g, text, x, y, size, rot, cols) {
  g.save();
  g.translate(x, y); g.rotate(rot);
  g.font = `900 ${size}px "Bangers", "Impact", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.22; g.strokeStyle = INK; g.strokeText(text, 0, 0);
  const gr = g.createLinearGradient(-size * 3, 0, size * 3, 0);
  cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c));
  g.fillStyle = gr; g.fillText(text, 0, 0);
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.6)'; g.strokeText(text, -1, -2);
  g.restore();
}

function drum(g, x, y) {
  g.fillStyle = '#2f6bff'; g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath(); g.rect(x - 28, y - 70, 56, 80); g.fill(); g.stroke();
  g.strokeStyle = '#1d3f99'; g.lineWidth = 4;
  for (const yy of [y - 50, y - 20]) { g.beginPath(); g.moveTo(x - 28, yy); g.lineTo(x + 28, yy); g.stroke(); }
  g.fillStyle = '#1a1026'; g.beginPath(); g.ellipse(x, y - 70, 28, 7, 0, 0, 7); g.fill();
}

export function drawArena(ctx, t, hype) {
  if (!bgCache) bgCache = buildBackground();
  ctx.drawImage(bgCache, 0, 0);
  // lampu gantung warna-warni
  ctx.strokeStyle = '#0a0418'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.quadraticCurveTo(480, 85, 960, 30); ctx.stroke();
  const bulbs = ['#ff3fa4', '#ffd23f', '#33e1ff', '#7aff5a', '#ff7a1a'];
  for (let i = 0; i < 24; i++) {
    const x = 20 + i * 40, u = x / 960;
    const y = 30 + 4 * u * (1 - u) * 55 * 0.98 + 6;
    const on = (Math.floor(t / 20) + i) % 4 !== 0;
    ctx.fillStyle = on ? bulbs[i % 5] : '#333';
    ctx.shadowColor = bulbs[i % 5]; ctx.shadowBlur = on ? 14 : 0;
    ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
  }
  ctx.shadowBlur = 0;
  // neon
  const flick = Math.sin(t * 0.7) > -0.95 || t % 50 > 3;
  neonRect(ctx, 330, 236, 300, 20, '#33e1ff', flick ? 1 : 0.2);
  // penonton
  for (const p of CROWD) {
    const jump = Math.max(0, Math.sin(t * (0.12 + hype * 0.1) + p.ph)) * (4 + hype * 10);
    const y = 360 + p.row * 26 - jump;
    const x = p.x;
    ctx.fillStyle = p.row ? shadeHex(p.c) : p.c;
    ctx.beginPath(); ctx.ellipse(x, y + 30 * p.h, 18, 30 * p.h, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - 6, 12 * p.h, 0, 7); ctx.fill();
    if (p.arm || hype > 0.5) {
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + 10, y + 12); ctx.lineTo(x + 18, y - 20 - jump * 0.5); ctx.stroke();
    }
  }
  // pagar kawat
  ctx.strokeStyle = 'rgba(200,200,230,0.18)'; ctx.lineWidth = 1.5;
  for (let x = -200; x < 1160; x += 22) {
    ctx.beginPath(); ctx.moveTo(x, 320); ctx.lineTo(x + 90, 410); ctx.moveTo(x + 90, 320); ctx.lineTo(x, 410); ctx.stroke();
  }
  ctx.fillStyle = '#20182e'; ctx.fillRect(0, 404, 960, 6);
  // api di drum
  for (const dx of [70, 890]) fire(ctx, dx, 350, t);
}

function shadeHex(c) { return c.replace(/[0-9a-f]{2}/gi, (h) => Math.floor(parseInt(h, 16) * 0.7).toString(16).padStart(2, '0')); }

function neonRect(ctx, x, y, w, h, color, a) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.shadowColor = color; ctx.shadowBlur = 20;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke();
  ctx.restore();
}

function fire(ctx, x, y, t) {
  for (let i = 0; i < 6; i++) {
    const k = ((t * 0.08 + i / 6) % 1);
    const fx = x + Math.sin(t * 0.3 + i * 2) * 10;
    const fy = y - k * 50;
    ctx.fillStyle = k < 0.4 ? '#ffd23f' : k < 0.7 ? '#ff7a1a' : '#ff3b3b';
    ctx.globalAlpha = 1 - k;
    ctx.beginPath(); ctx.arc(fx, fy, 16 * (1 - k) + 4, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------- Efek ----------------
export class FX {
  constructor() { this.parts = []; this.texts = []; this.shake = 0; this.hype = 0; this.flash = 0; }
  hit(x, y, power, text, color) {
    const n = 8 + power * 6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 5 * power;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 24 + Math.random() * 12, max: 36, kind: i % 3 ? 'spark' : 'star', c: ['#ffd23f', '#ffffff', color || '#ff3fa4'][i % 3], r: 3 + Math.random() * 4 });
    }
    if (text) this.texts.push({ text, x: x + (Math.random() - 0.5) * 30, y: y - 30, t: 0, max: 40, size: 34 + power * 10, rot: (Math.random() - 0.5) * 0.4, c: ['#ffd23f', '#ff3fa4', '#33e1ff', '#7aff5a'][Math.floor(Math.random() * 4)] });
    this.shake = Math.max(this.shake, 3 + power * 4);
    this.hype = Math.min(1, this.hype + 0.15 * power);
    if (power >= 3) this.flash = 6;
  }
  block(x, y) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      this.parts.push({ x, y, vx: Math.cos(a) * 4, vy: Math.sin(a) * 4, life: 14, max: 14, kind: 'spark', c: '#33e1ff', r: 3 });
    }
    this.texts.push({ text: 'TAHAN!', x, y: y - 20, t: 0, max: 26, size: 24, rot: 0, c: '#33e1ff' });
    this.shake = Math.max(this.shake, 2);
  }
  dust(x, y, n = 6) {
    for (let i = 0; i < n; i++) this.parts.push({ x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 2, life: 22, max: 22, kind: 'dust', c: 'rgba(220,210,240,0.7)', r: 6 + Math.random() * 6 });
  }
  pop(text, x, y, c, size = 30) { this.texts.push({ text, x, y, t: 0, max: 50, size, rot: 0, c }); }
  update() {
    for (const p of this.parts) { p.x += p.vx; p.y += p.vy; p.vy += p.kind === 'dust' ? -0.02 : 0.25; p.vx *= 0.94; p.life--; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const t of this.texts) t.t++;
    this.texts = this.texts.filter((t) => t.t < t.max);
    this.shake *= 0.85; if (this.shake < 0.3) this.shake = 0;
    this.hype *= 0.993;
    if (this.flash > 0) this.flash--;
  }
  draw(ctx) {
    for (const p of this.parts) {
      ctx.globalAlpha = Math.min(1, p.life / p.max * 1.5);
      ctx.fillStyle = p.c;
      if (p.kind === 'star') star(ctx, p.x, p.y, p.r * 1.6, p.c);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.kind === 'dust' ? p.r * (1.5 - p.life / p.max) : p.r * (p.life / p.max), 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      const k = t.t / t.max;
      const sc = k < 0.15 ? lerp(0.3, 1.25, k / 0.15) : k < 0.25 ? lerp(1.25, 1, (k - 0.15) / 0.1) : 1;
      ctx.save();
      ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      ctx.translate(t.x, t.y - k * 20); ctx.rotate(t.rot); ctx.scale(sc, sc);
      comicText(ctx, t.text, 0, 0, t.size, t.c);
      ctx.restore();
    }
  }
}

function star(ctx, x, y, r, c) {
  ctx.fillStyle = c; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

export function comicText(ctx, text, x, y, size, color, align = 'center') {
  ctx.font = `${size}px "Bangers", "Impact", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.2); ctx.strokeStyle = INK;
  ctx.strokeText(text, x + 3, y + 4);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

// ---------------- HUD ----------------
const hudTrail = [1, 1];

// Tata letak HUD: landscape (lebar 960) atau portrait (lebar 540, pita atas setinggi 120)
function hudGeom(w) {
  if (w >= 700) {
    return { w, barW: 360, barH: 26, barY: 26, barX: 70, portR: 30, portX: 38, portY: 42, nameSize: 22, timerY: 44, timerR: 32,
      meterW: 200, meterY: 512, meterX: 30, meterLabel: 18, showSpecial: true };
  }
  return { w, barW: (w / 2) - 100, barH: 22, barY: 16, barX: 64, portR: 26, portX: 32, portY: 34, nameSize: 17, timerY: 36, timerR: 28,
    meterW: (w / 2) - 40, meterY: 98, meterX: 16, meterLabel: 14, showSpecial: false };
}

export function drawHUD(ctx, match, t, labels, w = 960) {
  const [a, b] = match.fighters;
  const g = { ...hudGeom(w), rtw: match.roundsToWin || 2 };
  bar(ctx, a, 0, t, labels[0], g);
  bar(ctx, b, 1, t, labels[1], g);
  const sec = Math.ceil(match.timer / 60);
  ctx.fillStyle = '#1a1026'; ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(w / 2, g.timerY, g.timerR, 0, 7); ctx.fill(); ctx.stroke();
  comicText(ctx, String(Math.max(0, sec)), w / 2, g.timerY + 2, g.timerR * 1.1, sec <= 10 && t % 30 < 15 ? '#ff3b3b' : '#ffffff');
  meter(ctx, a, 0, t, g);
  meter(ctx, b, 1, t, g);
}

function bar(ctx, f, side, t, label, g) {
  const W = g.barW, H = g.barH, y = g.barY;
  const x = side === 0 ? g.barX : g.w - g.barX - W;
  const pct = f.hp / f.def.hp;
  hudTrail[side] = pct < hudTrail[side] ? lerp(hudTrail[side], pct, 0.04) : pct;
  const sk = H * 0.55;
  const shape = (w) => {
    ctx.beginPath();
    if (side === 0) { ctx.moveTo(x + W - w, y); ctx.lineTo(x + W, y); ctx.lineTo(x + W - sk, y + H); ctx.lineTo(x + W - w - sk, y + H); }
    else { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w + sk, y + H); ctx.lineTo(x + sk, y + H); }
    ctx.closePath();
  };
  ctx.fillStyle = '#1a1026'; shape(W); ctx.fill();
  ctx.fillStyle = '#ffffff'; shape(W * hudTrail[side]); ctx.fill();
  const gr = ctx.createLinearGradient(0, y, 0, y + H);
  const low = pct < 0.3;
  gr.addColorStop(0, low ? '#ff7a7a' : '#fff07a'); gr.addColorStop(1, low ? '#d81b1b' : '#ff9d1a');
  ctx.fillStyle = gr; shape(W * pct); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 4; shape(W); ctx.stroke();
  // potret
  const px = side === 0 ? g.portX : g.w - g.portX, py = g.portY, r = g.portR;
  ctx.fillStyle = f.def.look.accent || '#33e1ff'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(px, py, r - 2, 0, 7); ctx.clip();
  const k = r / 31;
  ctx.translate(px, py + 6 * k); ctx.scale((side === 0 ? 0.95 : -0.95) * k, 0.95 * k);
  drawHead(ctx, f.def.look, -6, 0, 0, f.hp <= 0 ? 'ko' : pct < 0.3 ? 'hurt' : 'normal', t, false);
  ctx.restore();
  // nama
  const nx = side === 0 ? x + 4 : x + W - 4;
  const name = (label || f.def.name) + (f.def.level ? `  LV ${f.def.level}` : '');
  // perkecil nama panjang agar tidak menabrak bintang ronde
  ctx.font = `${g.nameSize}px "Bangers", Impact, sans-serif`;
  const room = W - (g.rtw || 2) * 22 - 14;
  const size = Math.max(10, Math.min(g.nameSize, g.nameSize * room / Math.max(1, ctx.measureText(name).width)));
  comicText(ctx, name, nx, y + H + g.nameSize * 0.85, size, '#ffffff', side === 0 ? 'left' : 'right');
  // ronde menang
  for (let i = 0; i < (g.rtw || 2); i++) {
    const cx = side === 0 ? x + W - 16 - i * 22 : x + 16 + i * 22;
    ctx.fillStyle = i < f.wins ? '#ffd23f' : '#3a2a55';
    star(ctx, cx, y + H + g.nameSize * 0.8, g.nameSize * 0.45, ctx.fillStyle);
  }
}

function meter(ctx, f, side, t, g) {
  const W = g.meterW, H = 12, y = g.meterY;
  const x = side === 0 ? g.meterX : g.w - g.meterX - W;
  const pct = f.meter / 100;
  const ready = f.meter >= f.def.moves.special.cost;
  ctx.fillStyle = '#1a1026'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, W, H, 6); ctx.fill();
  const fw = W * pct;
  if (fw > 0) {
    ctx.fillStyle = ready ? (t % 20 < 10 ? '#33e1ff' : '#7aff5a') : '#2f9bff';
    ctx.beginPath(); ctx.roundRect(side === 0 ? x : x + W - fw, y, fw, H, 6); ctx.fill();
  }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + W / 2, y + 2); ctx.lineTo(x + W / 2, y + H - 2); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x, y, W, H, 6); ctx.stroke();
  const label = ready ? (g.showSpecial ? `JURUS SIAP! (${f.def.special})` : 'JURUS SIAP!') : 'JURUS';
  comicText(ctx, label, side === 0 ? x : x + W, y - 10, g.meterLabel, ready ? '#7aff5a' : '#c9b8ff', side === 0 ? 'left' : 'right');
}
