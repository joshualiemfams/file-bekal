import { Match, createFighter, STAGE } from './engine.js';
import { FIGHTERS } from './fighters.js';
import { createBot, botInput } from './ai.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { drawArena, drawFighter, drawHUD, FX, comicText, drawHead } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const touchUI = document.getElementById('touch');
const input = new Input();
const sfx = new Sfx();
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
input.bindTouch(touchUI);

let scale = 1;
function resize() {
  scale = Math.min(innerWidth / STAGE.w, innerHeight / STAGE.h);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.style.width = `${STAGE.w * scale}px`;
  canvas.style.height = `${STAGE.h * scale}px`;
  canvas.width = Math.round(STAGE.w * scale * dpr);
  canvas.height = Math.round(STAGE.h * scale * dpr);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
}
addEventListener('resize', resize);
resize();
// tombol jeda/suara diletakkan di bawah timer agar tidak menutupi HUD
const topbar = document.getElementById('topbar');
function placeTopbar() {
  const r = canvas.getBoundingClientRect();
  const inFight = document.body.dataset.scene === 'fight';
  topbar.style.left = `${inFight ? r.left + r.width / 2 : r.right - 30}px`;
  topbar.style.top = `${r.top + (inFight ? 84 : 10) * scale}px`;
}
addEventListener('resize', placeTopbar);
placeTopbar();

// ---------- Klik / ketuk di canvas ----------
let clicks = [];
let buttons = [];
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  const r = canvas.getBoundingClientRect();
  clicks.push({ x: ((e.clientX - r.left) / r.width) * STAGE.w, y: ((e.clientY - r.top) / r.height) * STAGE.h });
});
addEventListener('keydown', () => sfx.unlock());
function button(id, x, y, w, h) { buttons.push({ id, x, y, w, h }); return id; }
function clicked() {
  for (const c of clicks) for (const b of buttons) if (c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) return b.id;
  return clicks.length ? 'bg' : null;
}

// ---------- State ----------
const LEVELS = ['mudah', 'sedang', 'sulit'];
const game = {
  scene: 'title', t: 0,
  sel: { p1: 0, p2: 1, mode: 'bot', level: 1, focus: 0, step: 1 },
  match: null, bot: null, fx: new FX(), paused: false, endT: 0, fightT: -1, combo: [null, null],
};
const preview = FIGHTERS.map((d, i) => { const f = createFighter(d, 0); f.x = 0; f.y = 0; return f; });

function startMatch() {
  const s = game.sel;
  input.twoPlayer = s.mode === 'teman';
  const p2 = s.mode === 'bot' ? Math.floor(Math.random() * FIGHTERS.length) : s.p2;
  game.match = new Match(FIGHTERS[s.p1], FIGHTERS[p2]);
  game.bot = s.mode === 'bot' ? createBot(LEVELS[s.level]) : null;
  game.fx = new FX();
  game.paused = false;
  game.endT = 0;
  game.fightT = -1;
  setScene('fight');
}

function setScene(s) {
  game.scene = s;
  game.t = 0;
  topbar.classList.remove('hide');
  document.body.dataset.scene = s;
  touchUI.classList.toggle('show', s === 'fight' && isTouch);
  document.getElementById('pauseBtn').classList.toggle('show', s === 'fight');
  placeTopbar();
}

document.getElementById('pauseBtn').addEventListener('click', () => { if (game.scene === 'fight') game.paused = !game.paused; });
const muteBtn = document.getElementById('muteBtn');
muteBtn.addEventListener('click', () => { sfx.unlock(); sfx.muted = !sfx.muted; muteBtn.textContent = sfx.muted ? '🔇' : '🔊'; });

// ---------- Update ----------
function step() {
  game.t++;
  const hit = clicked();
  ({ title: stepTitle, select: stepSelect, fight: stepFight })[game.scene](hit);
  clicks = [];
  input.endFrame();
  game.fx.update();
}

function stepTitle(hit) {
  if (hit || input.consume('Enter', 'Space', 'KeyJ')) { sfx.confirm(); setScene('select'); }
}

function stepSelect(hit) {
  const s = game.sel;
  const pickKey = s.step === 1 ? 'p1' : 'p2';
  if (input.consume('Escape')) { if (s.step === 2) s.step = 1; else setScene('title'); return; }
  if (input.consume('ArrowUp', 'KeyW')) { s.focus = (s.focus + 3) % 4; sfx.blip(); }
  if (input.consume('ArrowDown', 'KeyS')) { s.focus = (s.focus + 1) % 4; sfx.blip(); }
  const lr = input.consume('ArrowLeft', 'KeyA') ? -1 : input.consume('ArrowRight', 'KeyD') ? 1 : 0;
  if (lr) {
    sfx.blip();
    if (s.focus === 0) s[pickKey] = (s[pickKey] + lr + 3) % 3;
    if (s.focus === 1) { s.mode = s.mode === 'bot' ? 'teman' : 'bot'; s.step = 1; }
    if (s.focus === 2) s.level = Math.max(0, Math.min(2, s.level + lr));
  }
  let go = input.consume('Enter', 'KeyJ', 'Space');
  if (go && s.focus === 1) { s.mode = s.mode === 'bot' ? 'teman' : 'bot'; s.step = 1; go = false; sfx.blip(); }
  if (go && s.focus === 2) { s.level = (s.level + 1) % 3; go = false; sfx.blip(); }
  if (hit && hit.startsWith('card')) { s[pickKey] = +hit.slice(4); s.focus = 0; sfx.blip(); }
  if (hit === 'mode-bot') { s.mode = 'bot'; s.step = 1; sfx.blip(); }
  if (hit === 'mode-teman') { s.mode = 'teman'; sfx.blip(); }
  if (hit && hit.startsWith('lvl')) { s.level = +hit.slice(3); sfx.blip(); }
  if (hit === 'back') { if (s.step === 2) s.step = 1; else setScene('title'); }
  if (go || hit === 'start') {
    sfx.confirm();
    if (s.mode === 'teman' && s.step === 1) { s.step = 2; s.focus = 0; return; }
    startMatch();
    s.step = 1;
  }
}

function stepFight(hit) {
  const m = game.match;
  if (input.consume('Escape', 'KeyP')) { game.paused = !game.paused; sfx.blip(); }
  if (game.paused) {
    if (hit === 'resume' || input.consume('Enter')) game.paused = false;
    if (hit === 'menu' || input.consume('KeyQ')) setScene('select');
    return;
  }
  topbar.classList.toggle('hide', m.phase === 'matchEnd');
  if (m.phase === 'matchEnd') {
    game.endT++;
    if (game.endT > 50) {
      if (hit === 'again' || input.consume('Enter', 'KeyR')) { sfx.confirm(); startMatch(); return; }
      if (hit === 'change' || input.consume('Escape', 'KeyM')) { sfx.blip(); setScene('select'); return; }
    }
  }
  const [a, b] = m.fighters;
  const inp = input.players();
  if (game.bot) inp[1] = botInput(game.bot, b, a);
  m.update(inp);
  if (m.phase === 'intro' && m.phaseT === 1) game.fightT = -1;
  for (const e of m.events) handleEvent(e, m);
}

function handleEvent(e, m) {
  const fx = game.fx;
  switch (e.type) {
    case 'hit': {
      fx.hit(e.x, e.y, e.power, e.fx, m.fighters[1 - e.who].def.style.accent);
      sfx.hit(e.power);
      if (e.combo >= 2) game.combo[1 - e.who] = { n: e.combo, t: 60 };
      break;
    }
    case 'block': fx.block(e.x, e.y); sfx.block(); break;
    case 'armor': fx.pop('KEBAL!', e.x, e.y - 30, '#7aff5a', 28); sfx.block(); break;
    case 'whoosh': sfx.whoosh(); break;
    case 'special': sfx.special(); fx.pop(m.fighters[e.who].def.special.toUpperCase() + '!', e.x, e.y - 60, '#ffd23f', 30); break;
    case 'dash': fx.dust(e.x, e.y); sfx.whoosh(); break;
    case 'land': fx.dust(e.x, e.y, 4); break;
    case 'thud': fx.dust(e.x, e.y, e.big ? 16 : 10); fx.shake = Math.max(fx.shake, e.big ? 10 : 5); sfx.thud(); break;
    case 'roundStart': sfx.bell(); break;
    case 'fightStart': game.fightT = 0; sfx.fight(); break;
    case 'roundEnd': if (e.how === 'ko') { sfx.bell(); fx.hype = 1; } break;
  }
}

// ---------- Render ----------
function render() {
  buttons = [];
  ctx.save();
  const fx = game.fx;
  if (fx.shake) ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  drawArena(ctx, game.t, fx.hype);
  ({ title: renderTitle, select: renderSelect, fight: renderFight })[game.scene]();
  ctx.restore();
  if (fx.flash) { ctx.fillStyle = `rgba(255,255,255,${fx.flash / 10})`; ctx.fillRect(0, 0, STAGE.w, STAGE.h); }
}

function dim(a = 0.55) { ctx.fillStyle = `rgba(18,6,43,${a})`; ctx.fillRect(0, 0, STAGE.w, STAGE.h); }

function renderTitle() {
  const t = game.t;
  for (const [i, x, face] of [[0, 190, 1], [2, 770, -1]]) {
    const f = preview[i]; f.x = x; f.y = STAGE.floor; f.facing = face; f.state = 'idle';
    drawFighter(ctx, f, null, t);
  }
  dim(0.35);
  ctx.save();
  ctx.translate(480, 170); ctx.rotate(-0.05); ctx.scale(1 + Math.sin(t * 0.05) * 0.02, 1 + Math.sin(t * 0.05) * 0.02);
  comicText(ctx, 'UNDERGROUND', 0, 0, 110, '#ffd23f');
  ctx.restore();
  comicText(ctx, 'FIGHT NIGHT', 480, 265, 70, '#ff3fa4');
  comicText(ctx, 'Adu jago di arena bawah tanah!', 480, 325, 26, '#ffffff');
  if (t % 60 < 40) comicText(ctx, isTouch ? 'KETUK LAYAR UNTUK MULAI' : 'TEKAN ENTER UNTUK MULAI', 480, 410, 34, '#33e1ff');
  button('start', 0, 0, STAGE.w, STAGE.h);
}

const STAT_MAX = { hp: 1150, speed: 5.3 };
function renderSelect() {
  const s = game.sel, t = game.t;
  dim(0.6);
  const pickKey = s.step === 1 ? 'p1' : 'p2';
  const head = s.mode === 'teman' ? (s.step === 1 ? 'PEMAIN 1: PILIH PETARUNG' : 'PEMAIN 2: PILIH PETARUNG') : 'PILIH PETARUNG';
  comicText(ctx, head, 480, 42, 44, s.step === 2 ? '#33e1ff' : '#ffd23f');
  FIGHTERS.forEach((d, i) => {
    const x = 60 + i * 290, y = 78, w = 260, h = 300;
    const sel = s[pickKey] === i;
    const other = s.mode === 'teman' && s.step === 2 && s.p1 === i;
    ctx.save();
    ctx.fillStyle = sel ? d.style.accent : '#2a1748';
    ctx.strokeStyle = sel ? '#ffffff' : '#1a1026'; ctx.lineWidth = sel ? 6 : 4;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, y + 180, w, 120);
    const f = preview[i]; f.x = 0; f.y = 0; f.facing = 1; f.state = sel ? (t % 120 < 60 ? 'win' : 'idle') : 'idle';
    ctx.translate(x + w / 2, y + 176); ctx.scale(0.72, 0.72);
    drawFighter(ctx, f, null, t + i * 20, 0);
    ctx.restore();
    comicText(ctx, d.name, x + w / 2, y + 204, 30, '#ffffff');
    ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(d.title, x + w / 2, y + 226);
    statBar('Darah', d.hp / STAT_MAX.hp, x + 20, y + 244);
    statBar('Cepat', d.speed / STAT_MAX.speed, x + 20, y + 262);
    statBar('Tenaga', d.moves.kick.dmg / 110, x + 20, y + 280);
    if (other) comicText(ctx, 'P1', x + 30, y + 26, 30, '#ffd23f');
    if (sel && s.focus === 0) comicText(ctx, s.step === 2 ? 'P2' : 'P1', x + w - 30, y + 26, 30, '#ffffff');
    button('card' + i, x, y, w, h);
  });
  const d = FIGHTERS[s[pickKey]];
  ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
  ctx.fillText(`${d.desc}  Jurus: ${d.special}`, 480, 398);

  // opsi
  const rowY = [0, 420, 462];
  label('MODE', 250, rowY[1], s.focus === 1);
  chip('mode-bot', 'VS BOT', 330, rowY[1], s.mode === 'bot');
  chip('mode-teman', 'VS TEMAN (1 keyboard)', 470, rowY[1], s.mode === 'teman', 210);
  if (s.mode === 'bot') {
    label('LEVEL', 250, rowY[2], s.focus === 2);
    ['MUDAH', 'SEDANG', 'SULIT'].forEach((n, i) => chip('lvl' + i, n, 330 + i * 120, rowY[2], s.level === i));
  } else {
    ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = '#c9b8ff'; ctx.textAlign = 'left';
    ctx.fillText('P1: WASD + F G H, Shift kiri  |  P2: Panah + , . /, Shift kanan', 330, rowY[2] + 18);
  }
  const ready = s.mode === 'bot' || s.step === 2;
  const bx = 380, by = 498, bw = 200, bh = 36;
  ctx.fillStyle = s.focus === 3 ? '#7aff5a' : '#ffd23f'; ctx.strokeStyle = '#1a1026'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();
  comicText(ctx, ready ? 'TARUNG!' : 'LANJUT P2 ▶', bx + bw / 2, by + bh / 2 + 1, 28, '#ffffff');
  button('start', bx, by, bw, bh);
  chip('back', '◀ KEMBALI', 30, 498, false, 120);
}

function statBar(name, v, x, y) {
  ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
  ctx.fillText(name, x, y + 9);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(x + 56, y, 160, 10);
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(x + 56, y, 160 * Math.min(1, v), 10);
}
function label(text, x, y, focus) { comicText(ctx, text, x, y + 17, 22, focus ? '#7aff5a' : '#c9b8ff', 'left'); }
function chip(id, text, x, y, on, w = 110) {
  ctx.fillStyle = on ? '#ff3fa4' : '#2a1748'; ctx.strokeStyle = on ? '#ffffff' : '#5a3d8a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, 34, 10); ctx.fill(); ctx.stroke();
  ctx.font = '800 14px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + 18);
  ctx.textBaseline = 'alphabetic';
  button(id, x, y, w, 34);
}

function renderFight() {
  const m = game.match, t = game.t;
  const [a, b] = m.fighters;
  // yang menyerang digambar paling depan
  const order = b.state === 'attack' && a.state !== 'attack' ? [a, b] : [b, a];
  for (const f of order) drawFighter(ctx, f, f === a ? b : a, t);
  game.fx.draw(ctx);
  const labels = [a.def.name, b.def.name + (game.bot ? ' [BOT]' : '')];
  drawHUD(ctx, m, t, labels);

  // combo
  game.combo.forEach((c, i) => {
    if (!c) return;
    if (--c.t <= 0) { game.combo[i] = null; return; }
    const x = i === 0 ? 120 : 840;
    comicText(ctx, `${c.n} HIT!`, x, 150, 34 + Math.min(c.n, 6) * 3, '#ffd23f');
    comicText(ctx, 'COMBO', x, 182, 20, '#ff3fa4');
  });

  // banner
  if (m.phase === 'intro') {
    const finalR = a.wins === 1 && b.wins === 1;
    if (m.phaseT < 45) banner(finalR ? 'RONDE PENENTUAN' : `RONDE ${m.round}`, m.phaseT / 45, '#ffd23f');
    else banner('SIAP...', (m.phaseT - 45) / 25, '#ffffff');
  }
  if (game.fightT >= 0 && game.fightT < 45) { banner('TARUNG!', game.fightT / 45, '#ff3fa4'); game.fightT++; }
  if (m.phase === 'roundEnd') {
    const k = m.phaseT;
    if (k < 110) {
      if (m.roundWinner !== -1 && (a.hp <= 0 || b.hp <= 0)) banner('K.O.!', Math.min(1, k / 110), '#ff3b3b', 140);
      else banner(m.roundWinner === -1 ? 'SERI!' : 'WAKTU HABIS!', Math.min(1, k / 110), '#ffd23f');
    } else {
      const w = m.roundWinner;
      banner(w === -1 ? 'RONDE SERI' : `${m.fighters[w].def.name} MENANG!`, Math.min(1, (k - 110) / 90), '#7aff5a', 60);
    }
  }
  if (m.phase === 'matchEnd') renderResult();
  if (game.paused) {
    dim(0.7);
    comicText(ctx, 'JEDA', 480, 200, 90, '#ffd23f');
    bigButton('resume', 'LANJUT (Enter)', 380, 270, 200);
    bigButton('menu', 'KE MENU (Q)', 380, 330, 200);
  }
  if (!isTouch && m.phase !== 'matchEnd' && m.round === 1 && m.timer > 50 * 60) {
    ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.textAlign = 'center';
    ctx.fillText(input.twoPlayer
      ? 'P1: A/D gerak · W lompat · S tahan · F pukul · G tendang · H jurus · Shift kiri hindar   |   P2: Panah · , pukul · . tendang · / jurus · Shift kanan'
      : 'A/D gerak · W lompat · S tahan · J pukul · K tendang · L jurus (meter 50%) · Spasi hindar · Esc jeda', 480, 492);
  }
}

function banner(text, k, color, size = 90) {
  const sc = k < 0.2 ? 0.4 + (k / 0.2) * 0.8 : k < 0.3 ? 1.2 - ((k - 0.2) / 0.1) * 0.2 : 1;
  ctx.save();
  ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
  ctx.translate(480, 250); ctx.rotate(-0.04); ctx.scale(sc, sc);
  comicText(ctx, text, 0, 0, size, color);
  ctx.restore();
}

function bigButton(id, text, x, y, w) {
  ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#1a1026'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(x, y, w, 44, 12); ctx.fill(); ctx.stroke();
  comicText(ctx, text, x + w / 2, y + 23, 24, '#ffffff');
  button(id, x, y, w, 44);
}

function renderResult() {
  const m = game.match;
  const k = Math.min(1, game.endT / 40);
  dim(0.65 * k);
  if (game.endT < 20) return;
  const w = m.result.winner;
  let title;
  if (w === -1) title = 'HASIL SERI!';
  else if (game.bot) title = w === 0 ? 'KAMU MENANG!' : 'KAMU KALAH!';
  else title = `PEMAIN ${w + 1} MENANG!`;
  comicText(ctx, title, 480, 120, 84, w === 1 && game.bot ? '#ff3b3b' : '#ffd23f');
  if (w !== -1) {
    const f = m.fighters[w];
    ctx.save();
    ctx.translate(480, 0);
    drawHead(ctx, f.def, 0, 205, 0, 'happy', game.t, false);
    ctx.restore();
    comicText(ctx, f.def.name, 480, 258, 32, '#ffffff');
  }
  const [a, b] = m.fighters;
  ctx.font = '700 16px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  const row = (lbl, va, vb, y) => {
    ctx.textAlign = 'right'; ctx.fillText(String(va), 400, y);
    ctx.textAlign = 'center'; ctx.fillStyle = '#c9b8ff'; ctx.fillText(lbl, 480, y);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(String(vb), 560, y);
  };
  row('Ronde menang', a.wins, b.wins, 300);
  row('Pukulan kena', a.stats.hits, b.stats.hits, 324);
  row('Combo terpanjang', a.stats.maxCombo, b.stats.maxCombo, 348);
  row('Total damage', a.stats.damage, b.stats.damage, 372);
  if (game.endT > 50) {
    bigButton('again', 'MAIN LAGI (Enter)', 260, 410, 210);
    bigButton('change', 'GANTI PETARUNG (Esc)', 490, 410, 230);
  }
}

// ---------- Loop ----------
let last = performance.now(), acc = 0;
const STEP = 1000 / 60;
function frame(now) {
  acc += Math.min(100, now - last);
  last = now;
  while (acc >= STEP) { step(); acc -= STEP; }
  render();
  requestAnimationFrame(frame);
}

// tunggu font komik siap supaya grafiti tergambar benar
Promise.race([document.fonts?.load('40px "Bangers"') ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))])
  .finally(() => requestAnimationFrame(frame));

// untuk debug/tes otomatis
window.__game = game;
