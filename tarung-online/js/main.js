import { Match, createFighter, STAGE } from './engine.js';
import { STYLES, NPCS } from './fighters.js';
import { SLOTS, ITEMS, SKINS, BJ_PRIZES, itemById } from './cosmetics.js';
import {
  STATS, STAT_CAP, TIERS, RESET_COST, TRAINING_BONUS_PER_DAY, MAX_LEVEL,
  xpToNext, statBonus, newProfile, loadProfile, saveProfile, resetProfile, playerDef, npcDef,
  addXp, allocate, resetStats, buyItem, equipItem, fightReward, trainingReward,
  ensureDaily, trackMissions, claimMission,
} from './progress.js';
import { createBot, botInput } from './ai.js';
import { MINIGAMES, createMinigame } from './minigames.js';
import { Leaderboard, msToReset, formatCountdown, weekKey, prevWeekKey } from './leaderboard.js';
import { divisionOf, nextDivision, botRankChange, BOT_RANK_CAP } from './rank.js';
import { RemoteMatch, packInput } from './netcode.js';
import { SERVER_URL } from './config.js';
import { CLASSES, schedule as tnSchedule, rupiah } from './tournament.js';
import { BlackjackRound, handValue, BETS, dailyRefill } from './blackjack.js';
import { today } from './progress.js';
import { buildFighterDef } from './progress.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { drawArena, drawFighter, drawHUD, FX, comicText } from './render.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const touchUI = $('touch');
const topbar = $('topbar');
const input = new Input();
const sfx = new Sfx();
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
input.bindTouch(touchUI);

// ---------- Ukuran canvas & tata letak ----------
// Landscape: arena 960x540 penuh. Portrait (prioritas HP): lebar logis 540, pita HUD 120 di atas arena,
// panel tombol di bawah canvas, kamera mengikuti aksi.
const VIEW = { w: 960, h: 540, hud: 0, portrait: false };
const cam = { x: 0, z: 1, ready: false };
let scale = 1;
const isPlaying = () => game.scene === 'fight' || game.scene === 'minigame';

function resize() {
  const portrait = innerHeight > innerWidth;
  VIEW.portrait = portrait;
  document.body.classList.toggle('portrait', portrait);
  let cssW, cssH;
  if (portrait) {
    VIEW.w = 540; VIEW.hud = 120; VIEW.h = 540 + VIEW.hud;
    const panel = isPlaying() && isTouch ? Math.max(210, Math.min(300, innerHeight * 0.34)) : 0;
    cssW = innerWidth; cssH = (cssW * VIEW.h) / VIEW.w;
    if (cssH > innerHeight - panel) { cssH = innerHeight - panel; cssW = (cssH * VIEW.w) / VIEW.h; }
  } else {
    VIEW.w = 960; VIEW.h = 540; VIEW.hud = 0;
    const k = Math.min(innerWidth / VIEW.w, innerHeight / VIEW.h);
    cssW = VIEW.w * k; cssH = VIEW.h * k;
  }
  scale = cssW / VIEW.w;
  document.documentElement.style.setProperty('--canvas-h', `${cssH}px`);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  cam.ready = false;
  placeTopbar();
}
function placeTopbar() {
  const r = canvas.getBoundingClientRect();
  if (!isPlaying()) { topbar.style.left = `${innerWidth - 60}px`; topbar.style.top = `${innerHeight - 56}px`; return; }
  if (VIEW.portrait) {
    // di panel tombol, tengah atas
    topbar.style.left = `${innerWidth / 2}px`;
    topbar.style.top = `${r.bottom + 10}px`;
  } else {
    topbar.style.left = `${r.left + r.width / 2}px`;
    topbar.style.top = `${r.top + (game.scene === 'minigame' ? 496 : 84) * scale}px`;
  }
}
addEventListener('resize', resize);

// Kamera: mengikuti titik tengah aksi, zoom out bila petarung berjauhan (hanya portrait)
function updateCamera() {
  if (!VIEW.portrait) { cam.x = 0; cam.z = 1; return; }
  let focus = STAGE.w / 2, spread = 0;
  if (game.scene === 'fight' && game.match) {
    const [a, b] = game.match.fighters;
    focus = (a.x + b.x) / 2; spread = Math.abs(a.x - b.x);
  } else if (game.scene === 'minigame' && game.mg) focus = game.mg.focusX;
  const zT = Math.max(0.62, Math.min(1, VIEW.w / (spread + 320)));
  cam.z = cam.ready ? cam.z + (zT - cam.z) * 0.08 : zT;
  const span = VIEW.w / cam.z;
  let xT = focus - span / 2;
  xT = span >= STAGE.w ? (STAGE.w - span) / 2 : Math.max(0, Math.min(STAGE.w - span, xT));
  cam.x = cam.ready ? cam.x + (xT - cam.x) * 0.15 : xT;
  cam.ready = true;
}

// ---------- Klik di canvas (tombol jeda) ----------
let clicks = [];
let buttons = [];
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  const r = canvas.getBoundingClientRect();
  clicks.push({ x: ((e.clientX - r.left) / r.width) * VIEW.w, y: ((e.clientY - r.top) / r.height) * VIEW.h });
});
addEventListener('keydown', () => sfx.unlock());
addEventListener('pointerdown', () => sfx.unlock());
function button(id, x, y, w, h) { buttons.push({ id, x, y, w, h }); }
function clicked() {
  for (const c of clicks) for (const b of buttons) if (c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) return b.id;
  return null;
}

// ---------- State ----------
let profile = loadProfile();
const game = {
  scene: 'menu', t: 0, match: null, bot: null, fx: new FX(), paused: false, endT: 0, fightT: -1,
  combo: [null, null], mode: null, // mode: {type:'fight'|'training', npc, tier, kind, bonus}
  tab: 'tarung', npcId: 'jago', tierId: 'sedang', fightMode: 'ranked', slot: 'atasan', board: 'combo', mg: null, prevAct: {},
};

function save() { if (profile) saveProfile(profile); }

const lb = new Leaderboard();
lb.onChange(() => { if (game.scene === 'hub' && ['skor', 'latihan', 'blackjack'].includes(game.tab)) renderHub(); });
lb.init();
setInterval(() => { if (game.scene === 'hub' && game.tab === 'skor') $('resetIn').textContent = `Reset Senin 00.00 WIB, ${formatCountdown(msToReset())} lagi`; }, 30000);

function setScene(s) {
  game.scene = s;
  game.t = 0;
  document.body.dataset.scene = s;
  topbar.classList.remove('hide');
  const playing = s === 'fight' || s === 'minigame';
  const watching = s === 'fight' && game.spectating;
  touchUI.classList.toggle('show', playing && isTouch && !watching);
  // pertandingan online tidak bisa dijeda; saat menonton tombol ini jadi "keluar"
  $('pauseBtn').classList.toggle('show', playing && (!game.online || watching));
  $('pauseBtn').textContent = watching ? '✕' : '⏸';
  $('pauseBtn').setAttribute('aria-label', watching ? 'Berhenti menonton' : 'Jeda');
  $('create').hidden = s !== 'create';
  $('hub').hidden = s !== 'hub';
  $('reward').hidden = s !== 'reward';
  $('search').hidden = s !== 'search';
  $('blackjack').hidden = s !== 'blackjack';
  resize();
  if (s === 'hub') renderHub();
}

$('pauseBtn').addEventListener('click', () => {
  if (game.scene === 'fight' && game.spectating) { stopWatching(); return; }
  if (game.scene === 'fight' || game.scene === 'minigame') game.paused = !game.paused;
});
const muteBtn = $('muteBtn');
muteBtn.addEventListener('click', () => { sfx.unlock(); sfx.muted = !sfx.muted; muteBtn.textContent = sfx.muted ? '🔇' : '🔊'; });

// ---------- Pratinjau petarung di menu ----------
const previews = [];
function makePreview(canvasEl, getDef) {
  const pc = canvasEl.getContext('2d');
  const pv = { canvasEl, pc, getDef, f: null, key: '' };
  previews.push(pv);
  return pv;
}
function drawPreviews() {
  for (const pv of previews) {
    if (pv.canvasEl.offsetParent === null) continue;
    const def = pv.getDef();
    const key = JSON.stringify(def.look);
    if (key !== pv.key) { pv.f = createFighter(def, 0); pv.key = key; pv.f.facing = 1; }
    const { pc, canvasEl: c } = pv;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = c.clientWidth || 220, h = c.clientHeight || 260;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    pc.setTransform(c.width / 220, 0, 0, c.height / 260, 0, 0);
    pc.clearRect(0, 0, 220, 260);
    pv.f.state = game.t % 240 < 200 ? 'idle' : 'win';
    pv.f.x = 0; pv.f.y = 0;
    pc.save();
    pc.translate(110, 236);
    drawFighter(pc, pv.f, null, game.t, 0);
    pc.restore();
  }
}

// ---------- Buat petarung ----------
const draft = { name: '', style: 'tinju', skin: SKINS[1], build: 'normal' };
function draftDef() {
  const p = newProfile({ name: draft.name || 'JAGOAN', style: draft.style, skin: draft.skin, build: draft.build });
  return playerDef(p);
}
makePreview($('createPreview'), draftDef);

function renderCreate() {
  $('styleChoices').replaceChildren(...Object.values(STYLES).map((s) => {
    const b = el('button', { type: 'button', class: draft.style === s.id ? 'on' : '' }, s.name);
    b.onclick = () => { draft.style = s.id; sfx.blip(); renderCreate(); };
    return b;
  }));
  $('styleDesc').textContent = `${STYLES[draft.style].desc} Jurus: ${STYLES[draft.style].special}.`;
  $('skinChoices').replaceChildren(...SKINS.map((c, i) => {
    const b = el('button', { type: 'button', class: draft.skin === c ? 'on' : '', 'aria-label': `Warna kulit ${i + 1}` });
    b.style.background = c;
    b.onclick = () => { draft.skin = c; sfx.blip(); renderCreate(); };
    return b;
  }));
  $('buildChoices').replaceChildren(...[['slim', 'Ramping'], ['normal', 'Sedang'], ['big', 'Besar']].map(([id, n]) => {
    const b = el('button', { type: 'button', class: draft.build === id ? 'on' : '' }, n);
    b.onclick = () => { draft.build = id; sfx.blip(); renderCreate(); };
    return b;
  }));
}
$('nameInput').addEventListener('input', (e) => { draft.name = e.target.value.toUpperCase(); });
$('createForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = draft.name.trim();
  if (!name) { $('nameInput').focus(); return; }
  profile = newProfile({ ...draft, name });
  ensureDaily(profile);
  save();
  sfx.confirm();
  setScene('hub');
  toast('Selamat datang di arena! Mulai dari latihan di tab Latihan.');
});

// ---------- Markas ----------
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== '' && v != null) e.setAttribute(k, v);
  for (const k of kids) e.append(k);
  return e;
}

makePreview($('hubPreview'), () => playerDef(profile));

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

for (const b of document.querySelectorAll('.tabs button')) {
  b.addEventListener('click', () => { game.tab = b.dataset.tab; sfx.blip(); renderHub(); });
}

function renderHub() {
  const p = profile;
  const daily = ensureDaily(p);
  $('hubName').textContent = p.name;
  $('hubLevel').textContent = p.level;
  const div = divisionOf(p.rank);
  $('hubDiv').textContent = `${div.name} · ${p.rank}`;
  $('hubDiv').style.background = div.color;
  const need = xpToNext(p.level);
  $('hubXpFill').style.width = p.level >= MAX_LEVEL ? '100%' : `${(p.xp / need) * 100}%`;
  $('hubXpText').textContent = p.level >= MAX_LEVEL ? 'LEVEL MAKSIMAL' : `${p.xp} / ${need} XP ke level ${p.level + 1}`;
  $('hubCoins').textContent = p.coins.toLocaleString('id-ID');
  $('hubRecord').textContent = `Menang ${p.record.win} · Kalah ${p.record.lose}`;
  $('hubStyle').textContent = `Gaya ${STYLES[p.style].name} · Jurus ${STYLES[p.style].special}`;
  $('pointsBadge').hidden = !p.points;
  $('pointsBadge').textContent = p.points;
  const claimable = daily.missions.filter((m) => !m.claimed && m.progress >= m.target).length;
  $('missionBadge').hidden = !claimable;
  $('missionBadge').textContent = claimable;

  for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.tab === game.tab);
  for (const panel of document.querySelectorAll('.tab-panel')) panel.hidden = panel.dataset.panel !== game.tab;

  ({ tarung: renderTarung, turnamen: renderTurnamen, blackjack: renderBlackjackTab, latihan: renderLatihan, skor: renderSkor, stats: renderStats, lemari: renderLemari, misi: renderMisi })[game.tab]();
}

function npcLevel(tier) {
  const t = TIERS.find((x) => x.id === tier);
  return Math.max(1, Math.min(MAX_LEVEL, profile.level + t.offset));
}

const FIGHT_MODES = [
  { id: 'ranked', name: 'Ranked', desc: 'Stats semua petarung disamakan. Menang murni karena skill. Mode ini yang dipakai untuk peringkat online nanti.' },
  { id: 'bebas', name: 'Bebas', desc: 'Stats hasil naik level ikut dihitung. Petarung level tinggi lebih kuat.' },
];

function renderTarung() {
  const lv = npcLevel(game.tierId);
  $('npcList').replaceChildren(...NPCS.map((n) => {
    const b = el('button', { type: 'button', class: `card${game.npcId === n.id ? ' on' : ''}` },
      el('b', {}, n.name), el('span', {}, n.title), el('small', {}, `Gaya ${STYLES[n.style].name} · LV ${lv}`));
    b.onclick = () => { game.npcId = n.id; sfx.blip(); renderHub(); };
    return b;
  }));
  $('tierList').replaceChildren(...TIERS.map((t) => {
    const b = el('button', { type: 'button', class: game.tierId === t.id ? 'on' : '' }, t.name);
    b.onclick = () => { game.tierId = t.id; sfx.blip(); renderHub(); };
    return b;
  }));
  $('fightModeList').replaceChildren(...FIGHT_MODES.map((fm) => {
    const b = el('button', { type: 'button', class: game.fightMode === fm.id ? 'on' : '' }, fm.name);
    b.onclick = () => { game.fightMode = fm.id; sfx.blip(); renderHub(); };
    return b;
  }));
  const nd = nextDivision(profile.rank);
  $('onlineBtn').hidden = game.fightMode !== 'ranked';
  $('onlineBtn').disabled = !SERVER_URL;
  $('onlineInfo').textContent = game.fightMode !== 'ranked' ? '' : SERVER_URL
    ? 'Cari Lawan Online: dipasangkan dengan pemain lain yang poin rank-nya mirip. Kemampuan bot hanya untuk Lawan Bot.'
    : 'Ranked online belum aktif: server belum dipasang.';
  $('fightModeInfo').textContent = FIGHT_MODES.find((fm) => fm.id === game.fightMode).desc + (game.fightMode === 'ranked'
    ? ` Poin rank kamu ${profile.rank} (${divisionOf(profile.rank).name})${nd ? `, ${nd.min - profile.rank} lagi ke ${nd.name}` : ''}.${profile.rank >= BOT_RANK_CAP ? ' Lawan bot tidak bisa menaikkan rank lebih tinggi lagi: lanjutkan di Ranked online.' : ''}`
    : '');
  const t = TIERS.find((x) => x.id === game.tierId);
  $('tierInfo').textContent = `Lawan level ${lv}. Menang: +${t.xpWin} XP, +${t.coinWin} koin. Kalah: +${t.xpLose} XP, +${t.coinLose} koin.`;
}

function renderLatihan() {
  const left = Math.max(0, TRAINING_BONUS_PER_DAY - ensureDaily(profile).trainingsToday);
  $('bonusLeft').textContent = left;
  $('trainList').replaceChildren(...MINIGAMES.map((g) => {
    const top = lb.top(g.id);
    const mine = lb.myBest(g.id);
    const b = el('button', { type: 'button', class: 'card train' },
      el('b', {}, g.name), el('span', {}, g.desc),
      el('span', { class: 'best' }, 'Rekor kamu minggu ini', el('b', {}, mine ? mine.toLocaleString('id-ID') : '-')),
      el('span', { class: 'best' }, top ? `#1 ${top.name}` : '#1 belum ada', el('b', {}, top ? top.score.toLocaleString('id-ID') : '-')));
    b.onclick = () => {
      sfx.confirm();
      startMode({ type: 'training', kind: g.id, bonus: ensureDaily(profile).trainingsToday < TRAINING_BONUS_PER_DAY });
    };
    return b;
  }));
}

const BOARDS = [...MINIGAMES, { id: 'blackjack', name: 'Blackjack' }];

function renderSkor() {
  $('resetIn').textContent = `Reset Senin 00.00 WIB, ${formatCountdown(msToReset())} lagi`;
  $('boardGames').replaceChildren(...BOARDS.map((g) => {
    const b = el('button', { type: 'button', class: game.board === g.id ? 'on' : '' }, g.name);
    b.onclick = () => { game.board = g.id; sfx.blip(); renderHub(); };
    return b;
  }));
  $('boardNote').textContent = game.board === 'blackjack' && !lb.error && lb.mode !== 'local'
    ? 'Blackjack: untung bersih tertinggi minggu ini. Hadiah kosmetik Raja Meja untuk 3 teratas.'
    : lb.error || (lb.mode === 'local'
    ? 'Mode offline: papan skor bersama belum tersambung, jadi yang tampil hanya skormu sendiri.'
    : lb.mode === 'loading' ? 'Memuat papan skor...' : 'Skor tertinggi minggu ini jadi nomor 1. Hanya rekor terbaik tiap pemain yang dihitung.');
  const rows = lb.rows(game.board);
  const list = rows.slice(0, 50).map((r, i) => {
    const dot = el('i', { class: 'dot' });
    dot.style.background = r.skin || '#e8a774';
    return el('li', { class: r.me ? 'me' : '' },
      el('span', { class: 'rk' }, `#${i + 1}`), dot, el('span', { class: 'nm' }, r.name + (r.me ? ' (kamu)' : '')),
      el('span', { class: 'lvl' }, `LV ${r.level}`), el('span', { class: 'sc' }, r.score.toLocaleString('id-ID')));
  });
  $('boardList').replaceChildren(...(list.length ? list : [el('li', { class: 'empty' }, 'Belum ada skor minggu ini. Jadilah yang pertama!')]));
  const myIdx = rows.findIndex((r) => r.me);
  $('boardMe').textContent = myIdx >= 0 ? `Peringkatmu: #${myIdx + 1} dari ${rows.length} pemain.` : 'Kamu belum punya skor minggu ini untuk minigame ini.';
  $('champList').replaceChildren(...BOARDS.map((g) => {
    const c = lb.rows(g.id, 'previous')[0];
    return el('li', {}, el('span', {}, g.name), el('span', {}, c ? `${c.name} ` : 'Belum ada', c ? el('b', {}, c.score.toLocaleString('id-ID')) : ''));
  }));
}

function renderStats() {
  const p = profile;
  $('pointsLeft').textContent = p.points;
  const bonus = statBonus(p.stats);
  $('statList').replaceChildren(...STATS.map((s) => {
    const v = p.stats[s.id] || 0;
    const plus = el('button', { type: 'button', 'aria-label': `Tambah ${s.name}` }, '+');
    plus.disabled = !p.points || v >= STAT_CAP;
    plus.onclick = () => { if (allocate(p, s.id, 1)) { save(); sfx.blip(); renderHub(); } };
    const bar = el('div', { class: 'bar' }, el('i'));
    bar.firstChild.style.width = `${(v / STAT_CAP) * 100}%`;
    return el('div', { class: 'stat' },
      el('b', {}, s.name), bar, el('span', {}, `${v}/${STAT_CAP} · +${Math.round((bonus[s.id] - 1) * 1000) / 10}%`), plus,
      el('p', {}, s.desc));
  }));
  const spent = Object.values(p.stats).reduce((a, b) => a + b, 0);
  $('resetStatsBtn').disabled = !spent || p.coins < RESET_COST;
}
$('resetStatsBtn').addEventListener('click', () => {
  if (resetStats(profile)) { save(); toast('Poin stats dikembalikan. Bagi ulang sesuai gayamu.'); renderHub(); }
});

function swatchFor(it) {
  const s = it.set;
  return s.topColor || s.shorts || s.handsColor || s.feetColor || s.headColor || s.hairColor
    || (s.tattoo && s.tattoo !== 'none' ? '#2a1f4a' : null) || (s.face && s.face !== 'none' ? '#4a2a17' : null) || profile.skin;
}

function renderLemari() {
  const p = profile;
  $('slotList').replaceChildren(...SLOTS.map((s) => {
    const b = el('button', { type: 'button', class: game.slot === s.id ? 'on' : '' }, s.name);
    b.onclick = () => { game.slot = s.id; sfx.blip(); renderHub(); };
    return b;
  }));
  const items = ITEMS.filter((i) => i.slot === game.slot);
  $('itemList').replaceChildren(...items.map((it) => {
    const owned = p.owned.includes(it.id);
    const equipped = p.equip[it.slot] === it.id;
    let status, cls = 'item';
    if (equipped) { status = 'Dipakai'; cls += ' equipped'; }
    else if (owned) status = 'Pakai';
    else if (it.reward) { status = 'Hadiah juara Blackjack mingguan'; cls += ' locked'; }
    else if (it.price === 0) { status = `Hadiah level ${it.level}`; cls += ' locked'; }
    else if (p.level < it.level) { status = `Terbuka di level ${it.level}`; cls += ' locked'; }
    else { status = `Beli ${it.price} koin`; cls += ' buy'; }
    const sw = el('i');
    sw.style.background = swatchFor(it);
    const b = el('button', { type: 'button', class: cls }, sw, el('b', {}, it.name), el('small', {}, status));
    b.onclick = () => {
      if (equipped) return;
      if (!owned) {
        const r = buyItem(p, it.id);
        if (!r.ok) { toast(r.msg); return; }
        sfx.confirm();
        toast(`${it.name} dibeli!`);
      }
      equipItem(p, it.id);
      save();
      sfx.blip();
      renderHub();
    };
    return b;
  }));
}

function renderMisi() {
  const daily = ensureDaily(profile);
  $('missionList').replaceChildren(...daily.missions.map((m, i) => {
    const done = m.progress >= m.target;
    const btn = el('button', { type: 'button', class: 'btn small' }, m.claimed ? 'Selesai' : done ? 'Klaim' : `${m.progress}/${m.target}`);
    btn.disabled = m.claimed || !done;
    btn.onclick = () => {
      const r = claimMission(profile, i);
      if (!r) return;
      save();
      sfx.confirm();
      toast(`+${r.xp} XP, +${r.coins} koin${r.ups.length ? `. Naik ke level ${profile.level}!` : ''}`);
      renderHub();
    };
    const bar = el('div', { class: 'bar' }, el('i'));
    bar.firstChild.style.width = `${(m.progress / m.target) * 100}%`;
    return el('div', { class: `mission${m.claimed ? ' done' : ''}` },
      el('b', {}, m.text), btn, bar, el('small', {}, `Hadiah: ${m.xp} XP · ${m.coins} koin`));
  }));
}

$('wipeBtn').addEventListener('click', () => { $('wipeConfirm').hidden = false; });
$('wipeNo').addEventListener('click', () => { $('wipeConfirm').hidden = true; });
$('wipeYes').addEventListener('click', () => {
  resetProfile();
  profile = null;
  $('wipeConfirm').hidden = true;
  goMenu();
});

// ---------- Mulai tarung / latihan ----------
const BAG_DEF = { bag: true, name: 'SAMSAK', hp: 1, speed: 0, jump: 0, weight: 0, scale: 1, look: { accent: '#ff3b3b' }, moves: { special: { cost: 999 } } };

function startMode(mode) {
  game.mode = mode;
  const me = playerDef(profile);
  if (mode.type === 'training') {
    const npc = NPCS[Math.floor(Math.random() * NPCS.length)];
    game.fx = new FX();
    game.mg = createMinigame(mode.kind, {
      playerDef: me, bagDef: BAG_DEF, npcDefPick: npcDef(npc, profile.level), fx: game.fx, sfx,
      keys: isTouch ? { punch: 'P', kick: 'T', block: 'H', blockLong: 'tombol TAHAN', dodge: 'tombol HINDAR', up: 'tombol ▲' } : { punch: 'J', kick: 'K', block: 'S', blockLong: 'S', dodge: 'SPASI', up: 'W' },
    });
    game.paused = false;
    game.endT = 0;
    game.prevAct = input.players()[0];
    setScene('minigame');
    return;
  } else {
    const npc = NPCS.find((n) => n.id === mode.npc);
    const equal = mode.fightMode === 'ranked';
    game.match = new Match(equal ? playerDef(profile, { equal }) : me, npcDef(npc, npcLevel(mode.tier), { equal }));
    game.bot = createBot(TIERS.find((t) => t.id === mode.tier).ai);
  }
  game.fx = new FX();
  game.paused = false;
  game.endT = 0;
  game.fightT = -1;
  game.combo = [null, null];
  game.online = false;
  game.mySide = 0;
  setScene('fight');
}

$('fightBtn').addEventListener('click', () => { sfx.confirm(); startMode({ type: 'fight', npc: game.npcId, tier: game.tierId, fightMode: game.fightMode }); });
$('againBtn').addEventListener('click', () => {
  sfx.confirm();
  if (game.mode?.type === 'online') startOnlineSearch();
  else if (game.mode?.type === 'tournament') { game.tab = 'turnamen'; tn.cls = game.mode.cls || tn.cls; setScene('hub'); }
  else startMode(game.mode);
});
$('homeBtn').addEventListener('click', () => { sfx.blip(); setScene('hub'); });

// ---------- Ranked online ----------
const online = { lobby: null, ws: null, matched: null, state: 'idle', lastInput: -1, ping: 0, endMsg: null, reconnecting: false, tries: 0 };

function onlineProfile() {
  const def = playerDef(profile);
  return { name: profile.name, style: profile.style, build: profile.build, level: profile.level, look: def.look };
}

function closeOnline() {
  online.state = 'idle';
  for (const k of ['lobby', 'ws']) { try { online[k]?.close(); } catch { /* abaikan */ } online[k] = null; }
}

function searchFail(msg) {
  if (online.state === 'idle') return;
  closeOnline();
  setScene('hub');
  toast(msg);
}

function startOnlineSearch() {
  if (!SERVER_URL) return;
  closeOnline();
  game.mode = { type: 'online' };
  online.state = 'searching'; online.endMsg = null; online.matched = null;
  $('searchTitle').textContent = 'Mencari lawan...';
  $('vsBox').hidden = true;
  $('searchInfo').textContent = 'Menghubungkan ke server...';
  $('searchNote').textContent = '';
  $('searchCancel').hidden = false;
  setScene('search');
  let ws;
  try { ws = new WebSocket(`${SERVER_URL}/lobby`); } catch { searchFail('Alamat server online tidak valid.'); return; }
  online.lobby = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profile: onlineProfile(), rank: profile.rank }));
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'queue') {
      $('searchInfo').textContent = `Menunggu ${m.waitingSec} detik · ${m.online} pemain di lobby`;
      if (m.verified === false) $('searchNote').textContent = 'Mode tamu: poin rank disimpan di HP ini saja sampai fitur login tersedia.';
    } else if (m.t === 'matched') {
      online.matched = m; online.state = 'matched';
      sfx.bell();
      $('searchTitle').textContent = 'Lawan ditemukan!';
      $('vsBox').hidden = false;
      $('vsMe').textContent = profile.name;
      $('vsMeInfo').textContent = `LV ${profile.level} · ${divisionOf(profile.rank).name}`;
      $('vsOp').textContent = m.opponent.name;
      $('vsOpInfo').textContent = `LV ${m.opponent.level} · ${m.opponent.division}`;
      $('searchInfo').textContent = 'Bersiap...';
      $('searchNote').textContent = 'Ranked: stats disamakan, murni skill.';
      $('searchCancel').hidden = true;
      online.tries = 0;
      setTimeout(connectMatch, 1800);
    } else if (m.t === 'error') searchFail(m.message);
  };
  ws.onerror = () => searchFail('Tidak bisa terhubung ke server online.');
  ws.onclose = () => { if (online.state === 'searching') searchFail('Koneksi ke server terputus.'); };
}

$('onlineBtn').addEventListener('click', () => { sfx.confirm(); startOnlineSearch(); });
$('searchCancel').addEventListener('click', () => {
  if (online.state === 'watching') { sfx.blip(); stopWatching(); return; }
  try { online.lobby?.send(JSON.stringify({ t: 'leave' })); } catch { /* abaikan */ }
  closeOnline(); sfx.blip(); setScene('hub');
});

function connectMatch() {
  const mm = online.matched;
  if (!mm) return;
  const ws = new WebSocket(`${SERVER_URL}/match/${mm.matchId}?key=${encodeURIComponent(mm.key)}`);
  online.ws = ws;
  ws.onopen = () => { online.reconnecting = false; online.lastInput = -1; };
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 's' && game.match?.online) {
      game.match.apply(m);
      for (const ev of game.match.events) handleEvent(ev, game.match);
    } else if (m.t === 'start') {
      if (game.match?.online && online.state === 'playing') return; // menyambung ulang
      const defs = m.players.map((p) => buildFighterDef({ name: botTag(p), style: p.style, stats: {}, look: p.look, build: p.build, level: p.level }));
      game.match = new RemoteMatch(defs[0], defs[1], m.roundTime, { roundsToWin: m.roundsToWin || 2, hpMult: m.hpMult || 1 });
      game.mySide = m.you; game.online = true; game.spectating = false; game.bot = null;
      game.fx = new FX(); game.paused = false; game.endT = 0; game.fightT = -1; game.combo = [null, null];
      online.state = 'playing'; online.opponent = m.players[1 - m.you];
      setScene('fight');
    } else if (m.t === 'end') {
      online.endMsg = m;
      // WO sebelum pertandingan dimulai: langsung ke hasil
      if (!game.match?.online || online.state !== 'playing') { game.match = null; finishTournamentWO(m); }
    } else if (m.t === 'pong') {
      online.ping = Math.round(performance.now() - m.c);
    } else if (m.t === 'cancel') {
      searchFail(m.message);
    }
  };
  ws.onclose = () => {
    if (online.state === 'idle' || online.endMsg) return;
    if (online.tries++ < 4) { online.reconnecting = true; setTimeout(connectMatch, 1500); }
    else { searchFail('Koneksi ke pertandingan terputus.'); }
  };
}

function stepOnline() {
  const ws = online.ws;
  if (game.spectating) {
    // penonton: tidak mengirim tombol; Esc / tombol ✕ untuk keluar
    if (input.consume('Escape', 'KeyP', 'KeyQ')) { sfx.blip(); stopWatching(); return; }
    if (ws && ws.readyState === 1 && game.t % 120 === 0) ws.send(JSON.stringify({ t: 'ping', c: performance.now() }));
    if (online.endMsg && ++game.endT === 110) finishWatch();
    return;
  }
  if (ws && ws.readyState === 1) {
    const b = packInput(input.players()[0]);
    if (b !== online.lastInput) { ws.send(JSON.stringify({ t: 'i', b })); online.lastInput = b; }
    if (game.t % 120 === 0) ws.send(JSON.stringify({ t: 'ping', c: performance.now() }));
  }
  if (online.endMsg && ++game.endT === 110) finishOnline();
}

function finishOnline() {
  const e = online.endMsg, side = game.mySide;
  const won = e.winner === side, draw = e.winner === -1;
  const meF = game.match.fighters[side];
  const st = e.stats?.[side] || { hits: 0, maxCombo: 0, specials: 0, blocked: 0, kos: 0 };
  const r = fightReward('sedang', won, draw, meF.wins);
  profile.record[won ? 'win' : draw ? 'draw' : 'lose']++;
  profile.coins += r.coins;
  const ups = addXp(profile, r.xp);
  const before = divisionOf(profile.rank);
  const d = e.delta[side];
  profile.rank = e.verified[side] ? e.ranks[side] : Math.max(0, profile.rank + d);
  const after = divisionOf(profile.rank);
  trackMissions(profile, { wins: won ? 1 : 0, hits: st.hits, maxCombo: st.maxCombo, specials: st.specials, blocked: st.blocked, kos: st.kos });
  save();
  const how = e.how === 'putus' ? (won ? 'Lawan keluar dari pertandingan.' : 'Kamu terputus terlalu lama.') : e.how === 'menyerah' ? 'Ada yang menyerah.' : '';
  const title = won ? 'Kamu menang!' : draw ? 'Seri!' : 'Kamu kalah!';
  const where = game.mode?.type === 'tournament' ? `Fight Night · ${game.mode.stage}` : 'Ranked online';
  const sub = `${where} · Lawan: ${online.opponent?.name || '-'} (${online.opponent?.division || '-'})${how ? `. ${how}` : ''}`;
  const list = [['Ronde menang', `${meF.wins}-${game.match.fighters[1 - side].wins}`], ['Pukulan kena', st.hits], ['Combo terpanjang', `${st.maxCombo} hit`],
    ['XP', `+${r.xp}`], ['Koin', `+${r.coins}`], ['Poin rank', `${d >= 0 ? '+' : ''}${d} → ${profile.rank}${e.verified[side] ? '' : ' (tamu)'}`]];
  closeOnline();
  game.online = false;
  showReward(title, sub, list, ups);
  if (game.mode?.type === 'tournament') $('againBtn').textContent = 'Lihat bracket';
  if (after.min > before.min) toast(`Naik divisi: ${after.name}!`);
  else if (after.min < before.min) toast(`Turun divisi: ${after.name}`);
}

// ---------- Fight Night (turnamen, dua kelas) ----------
const HTTP_URL = SERVER_URL.replace(/^ws/, 'http');
const tn = { cls: 'kecil', info: { kecil: null, besar: null }, live: {}, liveFor: {}, loading: {}, error: '' };
const tnKey = (id) => `ufn_tn_${id}`;
const tnEntry = (id) => { try { return localStorage.getItem(tnKey(id)); } catch { return null; } };
const fmtWIB = (ms, opts) => new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', ...opts }).format(ms);
const tnSched = (cls) => tnSchedule(Date.now(), CLASSES[cls]);

async function tnFetch(cls, path = '', body) {
  const id = tn.info[cls]?.id || tnSched(cls).id;
  const entry = tnEntry(id);
  const q = `?class=${cls}${entry && !body ? `&entry=${encodeURIComponent(entry)}` : ''}`;
  const r = await fetch(`${HTTP_URL}/tournament${path}${q}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await r.json();
  if (!r.ok || data.error) throw new Error(data.error || 'Server menolak permintaan.');
  return data;
}

async function tnRefresh(cls) {
  if (!cls) { await Promise.all(Object.keys(CLASSES).map((c) => tnRefresh(c))); return; }
  if (!SERVER_URL || tn.loading[cls]) return;
  tn.loading[cls] = true;
  try {
    const info = await tnFetch(cls);
    tn.info[cls] = info; tn.error = '';
    if (!info.you && tnEntry(info.id)) { try { localStorage.removeItem(tnKey(info.id)); } catch { /* abaikan */ } }
    tnConnectLive(cls);
  } catch { tn.error = 'Tidak bisa memuat info turnamen. Coba lagi nanti.'; }
  tn.loading[cls] = false;
  if (game.scene === 'hub' && game.tab === 'turnamen') renderTurnamen();
}

// Satu koneksi langsung per kelas: peserta dipanggil otomatis ke arena, penonton melihat bagan & pertandingan live
function tnConnectLive(cls) {
  const id = tn.info[cls]?.id;
  if (!id) return;
  const entry = tnEntry(id) || '';
  // penonton cukup tersambung saat turnamen berjalan
  if (!entry && tn.info[cls]?.status !== 'running') return;
  if (tn.liveFor[cls] === entry) return;
  try { tn.live[cls]?.close(); } catch { /* abaikan */ }
  tn.liveFor[cls] = entry;
  const ws = new WebSocket(`${SERVER_URL}/tournament/live?class=${cls}${entry ? `&entry=${encodeURIComponent(entry)}` : ''}`);
  tn.live[cls] = ws;
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'state') { tn.info[cls] = m.info; if (game.scene === 'hub' && game.tab === 'turnamen') renderTurnamen(); }
    else if (m.t === 'yourMatch') tnEnterMatch(m, cls);
  };
  ws.onclose = () => { if (tn.liveFor[cls] === entry) { tn.liveFor[cls] = null; setTimeout(() => tnRefresh(cls), 3000); } };
}

// ---------- Menonton pertandingan turnamen (spectate) ----------
const botTag = (p) => (p.bot ? `${p.name} (BOT)` : p.name);

function tnWatch(m, cls, stage) {
  if (online.state === 'playing' || !m.watch) return;
  closeOnline();
  game.mode = { type: 'tournament', cls, watching: true, stage: `${CLASSES[cls].name} · ${stage}` };
  online.state = 'watching'; online.endMsg = null; online.tries = 0;
  $('searchTitle').textContent = `Menonton · ${stage}`;
  $('vsBox').hidden = false;
  $('vsMe').textContent = m.a || '-'; $('vsMeInfo').textContent = '';
  $('vsOp').textContent = m.b || '-'; $('vsOpInfo').textContent = '';
  $('searchInfo').textContent = 'Menghubungkan...';
  $('searchNote').textContent = 'Mode penonton: hanya menonton, tanpa taruhan.';
  $('searchCancel').hidden = false;
  setScene('search');
  const ws = new WebSocket(`${SERVER_URL}/match/${m.watch}?watch=1`);
  online.ws = ws;
  ws.onmessage = (e) => {
    let d; try { d = JSON.parse(e.data); } catch { return; }
    if (d.t === 's' && game.match?.online) {
      game.match.apply(d);
      for (const ev of game.match.events) handleEvent(ev, game.match);
    } else if (d.t === 'wait') {
      $('searchInfo').textContent = d.message;
    } else if (d.t === 'start') {
      const defs = d.players.map((p) => buildFighterDef({ name: botTag(p), style: p.style, stats: {}, look: p.look, build: p.build, level: p.level }));
      game.match = new RemoteMatch(defs[0], defs[1], d.roundTime, { roundsToWin: d.roundsToWin || 2, hpMult: d.hpMult || 1 });
      game.mySide = -1; game.online = true; game.spectating = true; game.bot = null;
      game.fx = new FX(); game.paused = false; game.endT = 0; game.fightT = -1; game.combo = [null, null];
      online.watchPlayers = d.players;
      setScene('fight');
    } else if (d.t === 'end') {
      online.endMsg = d;
      if (!game.match?.online) finishWatch();
    } else if (d.t === 'pong') online.ping = Math.round(performance.now() - d.c);
  };
  ws.onerror = () => { if (online.state === 'watching' && !game.match?.online) searchFail('Pertandingan tidak bisa ditonton (mungkin sudah selesai).'); };
  ws.onclose = () => { if (online.state === 'watching' && !online.endMsg) stopWatching('Siaran pertandingan terputus.'); };
}

function stopWatching(msg) {
  closeOnline();
  game.online = false; game.spectating = false;
  game.tab = 'turnamen'; tn.cls = game.mode?.cls || tn.cls;
  setScene('hub');
  if (msg) toast(msg);
}

function finishWatch() {
  const e = online.endMsg, ps = online.watchPlayers || [];
  const w = e?.winner;
  const winner = w === 0 || w === 1 ? botTag(ps[w] || { name: '-' }) : null;
  const how = e?.how === 'putus' ? ' (lawan terputus)' : e?.how === 'menyerah' ? ' (menyerah)' : e?.how === 'damage' ? ' (unggul damage)' : '';
  const score = game.match ? `${game.match.fighters[0].wins}-${game.match.fighters[1].wins}` : '-';
  closeOnline();
  game.online = false; game.spectating = false;
  showReward(winner ? `${winner} menang!` : 'Pertandingan selesai', `${game.mode?.stage || 'Fight Night'}${how}`,
    [['Skor ronde', score], ...ps.map((p, i) => [`Pukulan kena · ${botTag(p)}`, e?.stats?.[i]?.hits ?? '-'])], []);
  $('againBtn').textContent = 'Lihat bracket';
}

function tnEnterMatch(m, cls) {
  if (online.state === 'playing' || online.matched?.matchId === m.matchId) return;
  closeOnline();
  const cname = CLASSES[cls].name;
  game.mode = { type: 'tournament', stage: `${cname} · ${m.stage}`, cls };
  online.state = 'matched'; online.endMsg = null; online.tries = 0;
  online.matched = { matchId: m.matchId, key: m.key, opponent: m.opponent };
  sfx.bell();
  $('searchTitle').textContent = m.stage;
  $('vsBox').hidden = false;
  $('vsMe').textContent = profile.name;
  $('vsMeInfo').textContent = `LV ${profile.level} · ${divisionOf(profile.rank).name}`;
  $('vsOp').textContent = m.opponent?.name || '-';
  $('vsOpInfo').textContent = m.opponent?.rank ? divisionOf(m.opponent.rank).name : '';
  $('searchInfo').textContent = 'Masuk arena...';
  $('searchNote').textContent = `${cname} · best of 5 · 90 detik/ronde · stats disamakan`;
  $('searchCancel').hidden = true;
  setScene('search');
  setTimeout(connectMatch, 1800);
}

function finishTournamentWO() {
  closeOnline();
  showReward('Menang WO', 'Lawan tidak masuk arena. Kamu lolos ke babak berikutnya.', [], []);
  $('againBtn').textContent = 'Lihat bracket';
}

function tnRulesFor(c) {
  const [p1, p2, p3] = c.prizes;
  return [
    `${c.when}. HTM ${rupiah(c.fee)}, slot ${c.slots} orang. Hadiah tetap: juara 1 ${rupiah(p1)}, juara 2 ${rupiah(p2)}, juara 3 ${rupiah(p3)}.`,
    `Minimal ${c.minPlayers} peserta. Kalau kurang, turnamen dibatalkan dan HTM dikembalikan penuh.`,
    'Pendaftaran dibuka 24 jam sebelum mulai. Check-in wajib di 15 menit terakhir; yang tidak check-in tetap ada di bagan tetapi dimainkan bot pengganti, dan HTM tidak dikembalikan.',
    'Sistem gugur, ada perebutan juara 3. Tiap pertandingan best of 5 (menang 3 ronde), 90 detik per ronde, darah +30%: lebih panjang dari pertandingan biasa supaya skill yang menentukan. Stats semua peserta disamakan. Unggulan berdasarkan poin rank; bila peserta tidak genap, unggulan teratas langsung ke babak berikutnya (bye).',
    'Tidak masuk arena dalam 2 menit saat dipanggil = posisimu dimainkan bot pengganti (level sulit) sampai turnamen selesai. Koneksi putus lebih dari 10 detik = kalah.',
    'Bot pengganti bertanding sungguhan dan bisa lolos ke babak berikutnya. Hadiah untuk posisi juara yang diraih bot tidak dibayarkan kepada siapa pun dan menjadi milik penyelenggara. Di bagan tetap tertulis nama pendaftar.',
    'Semua pertandingan yang sedang berlangsung bisa ditonton siapa saja dari bagan (tombol Tonton).',
    'Peserta menyatakan berusia 18 tahun ke atas saat mendaftar. Tidak perlu upload KTP.',
    'Hadiah dikirim ke e-wallet atau rekening pemenang dalam 1x24 jam setelah data pencairan diisi. Nama pemilik akun dicocokkan otomatis. Pajak hadiah ditanggung penyelenggara: pemenang menerima hadiah utuh.',
    'Satu orang satu akun. Joki, akun ganda, atau sengaja mengalah = diskualifikasi tanpa pengembalian HTM.',
    'Tidak ada taruhan dalam bentuk apa pun.',
  ];
}

function renderTurnamen() {
  const c = CLASSES[tn.cls];
  const s = tnSched(tn.cls);
  const i = tn.info[tn.cls];
  $('tnClass').replaceChildren(...Object.values(CLASSES).map((k) => {
    const b = el('button', { type: 'button', class: tn.cls === k.id ? 'on' : '' }, `${k.id === 'kecil' ? 'Kecil' : 'Besar'} · ${rupiah(k.prizes[0])}`);
    b.onclick = () => { tn.cls = k.id; sfx.blip(); renderTurnamen(); tnRefresh(k.id); };
    return b;
  }));
  $('tnTitle').textContent = c.name;
  $('tnHint').textContent = `${c.when}. Mode Ranked: stats semua peserta disamakan.`;
  $('tnRules').replaceChildren(...tnRulesFor(c).map((t) => el('li', {}, t)));
  const prizes = (i?.prizes || c.prizes);
  $('tnId').textContent = `#${s.number} · ${fmtWIB(s.start, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  $('tnPrizes').replaceChildren(...prizes.map((p, k) => el('div', {}, el('small', {}, `Juara ${k + 1}`), el('b', {}, rupiah(p)))));
  const jam = (ms) => fmtWIB(ms, { hour: '2-digit', minute: '2-digit' });
  const status = i?.status || 'open';
  const phase = i?.phase || s.phase;
  const when = {
    upcoming: `Pendaftaran dibuka ${fmtWIB(s.regOpen, { weekday: 'long', hour: '2-digit', minute: '2-digit' })} WIB.`,
    registration: `Mulai ${jam(s.start)} WIB. Check-in dibuka ${jam(s.checkinOpen)} WIB.`,
    checkin: `Check-in sekarang! Mulai ${jam(s.start)} WIB.`,
    'registration+checkin': 'Mode uji coba: daftar & check-in kapan saja, dimulai manual.',
    started: 'Sedang berlangsung.', closed: 'Pendaftaran ditutup.',
  }[phase] || '';
  $('tnWhen').textContent = status === 'running' ? 'Sedang berlangsung!' : status === 'done' ? 'Selesai.' : status === 'cancelled' ? 'Dibatalkan karena peserta kurang. HTM dikembalikan penuh.' : when;
  $('tnSlots').textContent = i
    ? `Terdaftar ${i.registered}/${i.slots} · check-in ${i.checkedIn} · minimal ${i.minPlayers} peserta · HTM ${rupiah(i.fee)}`
    : `HTM ${rupiah(c.fee)} · slot ${c.slots} · minimal ${c.minPlayers} peserta`;

  const reg = $('tnRegister'), chk = $('tnCheckin');
  const you = i?.you;
  if (!you) $('tnPayout').hidden = true;
  chk.hidden = !(you && you.paid && !you.checkedIn && status === 'open' && (phase === 'checkin' || phase === 'registration+checkin'));
  reg.hidden = !!you || status !== 'open';
  $('tnAgeWrap').hidden = reg.hidden;
  reg.disabled = !SERVER_URL || !i || !['registration', 'checkin', 'registration+checkin'].includes(phase);
  reg.textContent = i?.dev ? 'Daftar (uji coba, gratis)' : `Daftar · ${rupiah(c.fee)}`;
  let note = '';
  if (!SERVER_URL) note = 'Fight Night belum aktif: server dan pembayaran HTM belum dipasang.';
  else if (tn.error) note = tn.error;
  else if (you) {
    note = !you.paid ? 'Menunggu pembayaran HTM.' : !you.checkedIn ? 'Kamu terdaftar. Jangan lupa check-in 15 menit sebelum mulai.'
      : status === 'open' ? 'Sudah check-in. Tunggu turnamen dimulai, kamu akan dipanggil otomatis ke arena.'
      : you.alive ? 'Kamu masih bertanding. Tetap di halaman ini, kamu akan dipanggil ke arena.' : 'Perjalananmu di turnamen ini sudah selesai. Terima kasih sudah ikut!';
    if (you.bot && status !== 'open') note = 'Kamu tidak hadir, posisimu dimainkan bot pengganti. Hadiah untuk posisi bot tidak dibayarkan.';
    const myPrize = i.payouts?.find((p) => p.name === you.name && !p.bot);
    if (myPrize) note = myPrize.status === 'menunggu data pencairan'
      ? `Selamat, kamu juara ${myPrize.place}! Isi data pencairan di bawah untuk menerima ${rupiah(myPrize.amount)}.`
      : `Selamat, kamu juara ${myPrize.place}! Hadiah ${rupiah(myPrize.amount)}: ${myPrize.status}.`;
    $('tnPayout').hidden = !(myPrize && myPrize.status === 'menunggu data pencairan');
  }
  $('tnStatus').textContent = note;
  // pembayaran QRIS
  const pay = you && !you.paid ? you.payment : null;
  $('tnPay').hidden = !pay;
  if (pay) {
    $('tnPayAmt').textContent = rupiah(pay.amount);
    if (pay.qrUrl && $('tnQr').getAttribute('src') !== pay.qrUrl) $('tnQr').src = pay.qrUrl;
    tnPayTick();
  }

  // juara & hadiah
  $('tnStandings').replaceChildren(...(i?.payouts ? [el('ul', { class: 'champs' }, ...i.payouts.map((p) =>
    el('li', {}, el('span', {}, `Juara ${p.place}: ${p.name}`), el('b', {}, `${rupiah(p.amount)} · ${p.status}`))))] : []));
  $('tnBracket').replaceChildren(tnBracketView(i, you?.name));
  $('tnLog').replaceChildren(...(i?.log || []).slice().reverse().map((l) => el('li', {}, el('span', {}, l.text))));
}

// ---------- Bagan turnamen ----------
// Kolom per babak + garis penghubung; final, juara, dan perebutan juara 3 di kanan.
function tnMatchBox(m, me, extra = '', stage = '') {
  const pending = (n) => n || (m.how === 'bye' ? 'bye' : m.how === 'kosong' ? '-' : 'menunggu');
  const row = (n) => el('div', { class: `bm-p${m.winner && m.winner === n ? ' w' : ''}${m.winner && n && m.winner !== n ? ' l' : ''}${!n ? ' tbd' : ''}` },
    el('span', {}, pending(n)), m.winner && m.winner === n ? el('b', {}, m.how === 'wo' ? 'WO' : '✓') : '');
  const mine = me && (m.a === me || m.b === me);
  let watchBtn = '';
  if (m.status === 'live' && m.watch && !mine) {
    const cls = tn.cls;
    watchBtn = el('button', { type: 'button', class: 'bm-watch' }, '👁 Tonton');
    watchBtn.onclick = () => { sfx.confirm(); tnWatch(m, cls, stage); };
  }
  return el('div', { class: `bm${mine ? ' me' : ''}${m.status === 'live' ? ' live' : ''}${extra}` },
    m.status === 'live' ? el('i', { class: 'bm-live' }, 'LIVE') : '', row(m.a), row(m.b), watchBtn);
}

function tnBracketView(i, me) {
  if (!i?.bracket) {
    const players = i?.players || [];
    return el('div', { class: 'bracket-wait' },
      el('h3', {}, 'Bagan'),
      el('p', { class: 'hint' }, players.length
        ? 'Bagan dibuat otomatis saat turnamen dimulai, unggulan berdasarkan poin rank. Peserta terdaftar:'
        : 'Bagan dibuat otomatis saat turnamen dimulai. Belum ada peserta.'),
      players.length ? el('ol', { class: 'plist' }, ...[...players].sort((a, b) => b.rank - a.rank)
        .map((p) => el('li', { class: p.name === me ? 'me' : '' }, el('span', {}, p.name), el('small', {}, `${divisionOf(p.rank).name}${p.checkedIn ? ' · check-in ✓' : ''}`)))) : '');
  }
  const R = i.bracket.rounds;
  const last = R.length - 1;
  const cols = R.map((r, ri) => {
    const ms = r.matches;
    let body;
    if (ri === last) body = [tnMatchBox(ms[0], me, ' final', r.name)];
    else {
      body = [];
      for (let k = 0; k < ms.length; k += 2) body.push(el('div', { class: 'bpair' }, tnMatchBox(ms[k], me, '', r.name), tnMatchBox(ms[k + 1], me, '', r.name)));
    }
    return el('div', { class: `bcol${ri === 0 ? ' first' : ''}${ri === last ? ' last' : ''}` }, el('h3', {}, r.name), el('div', { class: 'bcol-body' }, ...body));
  });
  const final = R[last].matches[0];
  const champ = el('div', { class: 'bcol champ' }, el('h3', {}, 'Juara'), el('div', { class: 'bcol-body' },
    el('div', { class: `bchamp${final.winner ? ' won' : ''}` }, el('span', { class: 'trophy', 'aria-hidden': 'true' }, '🏆'), el('b', {}, final.winner || '?'))));
  const bronze = i.bracket.bronze;
  const tree = el('div', { class: 'btree', style: `--rows:${R[0].matches.length}` }, ...cols, champ);
  // daftar pertandingan yang sedang berlangsung, agar mudah ditonton dari HP
  const live = [...R.flatMap((r) => r.matches.map((m) => [m, r.name])), ...(bronze ? [[bronze, 'Perebutan juara 3']] : [])]
    .filter(([m]) => m.status === 'live' && m.watch);
  const liveList = live.length ? el('div', { class: 'live-list' }, el('h3', {}, `Sedang tanding (${live.length})`),
    ...live.map(([m, stage]) => {
      const mine = me && (m.a === me || m.b === me);
      const b = el('button', { type: 'button', class: 'btn small' }, mine ? 'Pertandinganmu' : '👁 Tonton');
      b.disabled = !!mine;
      const cls = tn.cls;
      b.onclick = () => { sfx.confirm(); tnWatch(m, cls, stage); };
      return el('div', { class: 'live-row' }, el('span', {}, el('small', {}, stage), ` ${m.a} vs ${m.b}`), b);
    })) : '';
  return el('div', { class: 'bracket-wrap' },
    liveList,
    el('div', { class: 'bscroll' }, tree),
    bronze ? el('div', { class: 'bronze' }, el('h3', {}, 'Perebutan juara 3'), tnMatchBox(bronze, me, ' bronzem', 'Perebutan juara 3')) : '',
    el('p', { class: 'hint small' }, 'Geser bagan ke samping untuk melihat semua babak.'));
}

function tnPayTick() {
  const you = tn.info[tn.cls]?.you;
  const pay = you?.payment;
  if (!pay || you.paid) return;
  const left = Math.max(0, pay.expiresAt - Date.now());
  $('tnPayTimer').textContent = left > 0
    ? `Bayar dalam ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`
    : 'Waktu bayar habis. Daftar ulang untuk mendapat kode baru.';
}
setInterval(() => { if (game.scene === 'hub' && game.tab === 'turnamen') tnPayTick(); }, 1000);
// penonton tanpa koneksi langsung: cek berkala agar bagan & tombol Tonton muncul saat turnamen dimulai
setInterval(() => { if (game.scene === 'hub' && game.tab === 'turnamen' && tn.liveFor[tn.cls] == null) tnRefresh(tn.cls); }, 20000);

$('tnRegister').addEventListener('click', async () => {
  sfx.confirm();
  const cls = tn.cls;
  try {
    if (!$('tnAge').checked) { toast('Centang dulu pernyataan usia 18+ dan setuju aturan.'); return; }
    const r = await tnFetch(cls, '/register', { profile: onlineProfile(), rank: profile.rank, adult: true });
    try { localStorage.setItem(tnKey(tn.info[cls].id), r.entryId); } catch { /* abaikan */ }
    toast(r.payment ? 'Scan QRIS di bawah untuk membayar HTM.' : 'Terdaftar! Check-in 15 menit sebelum mulai.');
    await tnRefresh(cls);
  } catch (e) { toast(e.message); }
});
$('tnPayout').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cls = tn.cls;
  try {
    await tnFetch(cls, '/payout-info', { entryId: tnEntry(tn.info[cls].id), method: $('poMethod').value, number: $('poNumber').value, owner: $('poOwner').value });
    toast('Data pencairan terkirim. Hadiah dikirim maksimal 1x24 jam.');
    await tnRefresh(cls);
  } catch (err) { toast(err.message); }
});
$('tnCheckin').addEventListener('click', async () => {
  sfx.confirm();
  const cls = tn.cls;
  try { await tnFetch(cls, '/checkin', { entryId: tnEntry(tn.info[cls].id) }); toast('Check-in berhasil!'); await tnRefresh(cls); }
  catch (e) { toast(e.message); }
});
for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => { if (b.dataset.tab === 'turnamen') tnRefresh(); });

// ---------- Blackjack arcade (chip virtual gratis) ----------
const bj = { round: null, shoe: null, bet: 25 };

function ensureChips() {
  if (typeof profile.chips !== 'number') profile.chips = 0;
  if (!profile.bj) profile.bj = { hands: 0, wins: 0, best: 0 };
  const added = dailyRefill(profile, today());
  if (added) { save(); return added; }
  return 0;
}

function renderBlackjackTab() {
  ensureChips();
  claimBlackjackPrizes();
  const w = profile.bjWeek && profile.bjWeek.week === weekKey() ? profile.bjWeek : { net: 0, peak: 0 };
  const rows = lb.rows('blackjack');
  const myIdx = rows.findIndex((r) => r.me);
  const top = rows[0];
  $('bjWeekInfo').textContent = `Untung bersih kamu minggu ini: ${w.net >= 0 ? '+' : ''}${w.net} (tertinggi ${w.peak})`
    + (myIdx >= 0 ? ` · peringkat #${myIdx + 1} dari ${rows.length}` : '')
    + (top ? ` · #1 ${top.name} ${top.score.toLocaleString('id-ID')}` : ' · belum ada skor minggu ini');
  $('bjChipsHub').textContent = profile.chips.toLocaleString('id-ID');
  $('bjHands').textContent = profile.bj.hands.toLocaleString('id-ID');
  $('bjBest').textContent = profile.bj.best.toLocaleString('id-ID');
}

// Hadiah kosmetik untuk 3 teratas minggu lalu (sekali per minggu, minimal 3 pemain)
function claimBlackjackPrizes() {
  const pw = prevWeekKey();
  profile.bjAwards = profile.bjAwards || [];
  if (profile.bjAwards.includes(pw) || lb.mode === 'loading') return;
  const rows = lb.rows('blackjack', 'previous');
  if (rows.length < 3) return;
  const place = rows.findIndex((r) => r.me) + 1;
  if (place < 1 || place > 3) return;
  profile.bjAwards.push(pw);
  const got = BJ_PRIZES[place].filter((id) => !profile.owned.includes(id));
  profile.owned.push(...got);
  save();
  toast(`Juara ${place} Blackjack minggu lalu! Hadiah: ${got.map((id) => itemById(id).name).join(', ') || 'sudah dimiliki'}. Cek Lemari.`);
}

$('bjBoardBtn').addEventListener('click', () => { game.board = 'blackjack'; game.tab = 'skor'; sfx.blip(); renderHub(); });

$('bjOpen').addEventListener('click', () => {
  const added = ensureChips();
  sfx.confirm();
  bj.round = null;
  setScene('blackjack');
  renderTable(added ? `Chip harian +${added}!` : 'Pilih taruhan');
});
$('bjBack').addEventListener('click', () => {
  if (bj.round && bj.round.state === 'player') { toast('Selesaikan dulu tangan ini.'); return; }
  sfx.blip(); game.tab = 'blackjack'; setScene('hub');
});

const BET_COLORS = { 10: '#2f6bff', 25: '#2fd37a', 50: '#ff7a1a', 100: '#1a1026', 250: '#a23bff' };

function cardEl(c, hidden) {
  const red = c.s === '♥' || c.s === '♦';
  return el('div', { class: `bj-card${red ? ' red' : ''}${hidden ? ' back' : ''}`, 'aria-label': hidden ? 'Kartu tertutup' : `${c.r} ${c.s}` },
    el('span', { class: 'rk' }, c.r), el('span', { class: 'st' }, c.s));
}

function renderTable(msg, tone) {
  const r = bj.round;
  const playing = r && r.state === 'player';
  $('bjChips').textContent = profile.chips.toLocaleString('id-ID');
  $('bjBetRow').replaceChildren(...BETS.map((v) => {
    const b = el('button', { type: 'button', class: bj.bet === v ? 'on' : '', 'aria-label': `Taruhan ${v} chip` }, String(v));
    b.style.background = BET_COLORS[v];
    b.disabled = playing || v > profile.chips;
    b.onclick = () => { bj.bet = v; sfx.blip(); renderTable($('bjMsg').textContent); };
    return b;
  }));
  if (bj.bet > profile.chips) bj.bet = BETS.filter((v) => v <= profile.chips).pop() || BETS[0];
  $('bjBetInfo').textContent = r ? `Taruhan: ${r.bet} chip` : `Taruhan: ${bj.bet} chip`;
  $('bjDealer').replaceChildren(...(r ? r.dealer.map((c, i) => cardEl(c, playing && i === 1)) : []));
  $('bjPlayer').replaceChildren(...(r ? r.player.map((c) => cardEl(c, false)) : []));
  $('bjPlayerVal').textContent = r ? handValue(r.player).total : '';
  $('bjDealerVal').textContent = r ? (playing ? handValue([r.dealer[0]]).total : handValue(r.dealer).total) : '';
  $('bjDeal').hidden = playing;
  $('bjDeal').textContent = r ? 'Main lagi' : 'Bagi kartu';
  $('bjHit').hidden = $('bjStand').hidden = !playing;
  $('bjDouble').hidden = !(playing && r.canDouble(profile.chips));
  const m = $('bjMsg');
  m.textContent = msg; m.className = `bj-msg${tone ? ` ${tone}` : ''}`;
}

function bjSettle() {
  const r = bj.round;
  const { payout, label, outcome } = r.result;
  profile.chips += payout;
  profile.bj.hands++;
  const gain = payout - r.bet;
  if (gain > 0) { profile.bj.wins++; profile.bj.best = Math.max(profile.bj.best, gain); }
  // untung bersih minggu ini -> papan skor (yang tercatat: puncak tertinggi)
  const wk = weekKey();
  if (!profile.bjWeek || profile.bjWeek.week !== wk) profile.bjWeek = { week: wk, net: 0, peak: 0 };
  profile.bjWeek.net += gain;
  if (profile.bjWeek.net > profile.bjWeek.peak) {
    profile.bjWeek.peak = profile.bjWeek.net;
    lb.submit('blackjack', profile.bjWeek.peak, { name: profile.name, level: profile.level, style: profile.style, skin: profile.skin });
  }
  save();
  if (outcome === 'blackjack' || outcome === 'win') sfx.bell(); else if (outcome === 'push') sfx.blip(); else sfx.thud();
  const tone = gain > 0 ? 'win' : gain < 0 ? 'lose' : '';
  let msg = gain > 0 ? `${label} +${gain}` : gain < 0 ? `${label} -${-gain}` : label;
  if (profile.chips < BETS[0]) msg += ' · Chip habis, isi ulang besok';
  renderTable(msg, tone);
}

$('bjDeal').addEventListener('click', () => {
  if (profile.chips < bj.bet) { toast('Chip tidak cukup. Isi ulang gratis setiap hari.'); return; }
  profile.chips -= bj.bet;
  bj.round = new BlackjackRound(bj.shoe, bj.bet);
  bj.shoe = bj.round.shoe;
  sfx.whoosh();
  if (bj.round.state === 'done') bjSettle();
  else renderTable(bj.round.reshuffled ? 'Kartu dikocok ulang' : 'Ambil atau cukup?');
});
$('bjHit').addEventListener('click', () => {
  bj.round.hit(); sfx.whoosh();
  if (bj.round.state === 'done') bjSettle(); else renderTable('Ambil atau cukup?');
});
$('bjStand').addEventListener('click', () => { bj.round.stand(); bjSettle(); });
$('bjDouble').addEventListener('click', () => {
  const r = bj.round;
  if (!r.canDouble(profile.chips)) return;
  profile.chips -= r.bet;
  r.double(); sfx.whoosh();
  bjSettle();
});

// ---------- Hasil & hadiah ----------
async function finishMinigame() {
  const mg = game.mg, mode = game.mode;
  const r = trainingReward(mode.kind, mg.score, mode.bonus);
  const daily = ensureDaily(profile);
  daily.trainingsToday++;
  profile.record.trainings++;
  profile.coins += r.coins;
  const ups = addXp(profile, r.xp);
  trackMissions(profile, { trainings: 1 });
  save();
  const info = MINIGAMES.find((g) => g.id === mode.kind);
  const list = [...mg.summary(), ['XP', `+${r.xp}${mode.bonus ? ' (bonus x2)' : ''}`], ['Koin', `+${r.coins}`]];
  showReward(`${info.name} selesai!`, mg.endReason, list, ups);
  const res = await lb.submit(mode.kind, mg.score, { name: profile.name, level: profile.level, style: profile.style, skin: profile.skin });
  const badge = el('div', { class: 'record-badge' }, res.record
    ? `Rekor baru minggu ini! Peringkat #${res.rank} dari ${res.total}.`
    : `Rekor minggu ini tetap ${lb.myBest(mode.kind).toLocaleString('id-ID')}. Peringkat #${res.rank || '-'} dari ${res.total}.`);
  $('rewardList').before(badge);
  game.rewardBadge = badge;
}

function showReward(title, sub, list, ups) {
  $('againBtn').textContent = 'Lagi';
  game.rewardBadge?.remove();
  game.rewardBadge = null;
  $('rewardTitle').textContent = title;
  $('rewardSub').textContent = sub;
  $('rewardList').replaceChildren(...list.map(([k, v]) => el('li', {}, el('span', {}, k), el('b', {}, String(v)))));
  const lvBox = $('rewardLevel');
  if (ups.length) {
    const last = ups[ups.length - 1];
    const gifts = ups.flatMap((u) => u.gifts);
    const coins = ups.reduce((a, u) => a + u.coins, 0);
    lvBox.replaceChildren(
      el('strong', {}, `Naik ke level ${last.level}!`),
      el('span', {}, `+${ups.length * 2} poin stats, +${coins} koin bonus${gifts.length ? `. Hadiah: ${gifts.join(', ')}` : ''}. Bagi poinnya di tab Stats.`));
    lvBox.hidden = false;
    sfx.bell();
  } else lvBox.hidden = true;
  setScene('reward');
}

function finishMode() {
  let rankLine = null, toastLater = null;
  const m = game.match;
  const me = m.fighters[0];
  const mode = game.mode;
  const list = [];
  let title, sub, ups = [];
  const st = me.stats;

  {
    const w = m.result.winner;
    const won = w === 0, draw = w === -1;
    const r = fightReward(mode.tier, won, draw, me.wins);
    profile.record[won ? 'win' : draw ? 'draw' : 'lose']++;
    profile.coins += r.coins;
    ups = addXp(profile, r.xp);
    trackMissions(profile, { wins: won ? 1 : 0, hits: st.hits, maxCombo: st.maxCombo, specials: st.specials, blocked: st.blocked, kos: st.kos });
    title = won ? 'Kamu menang!' : draw ? 'Seri!' : 'Kamu kalah!';
    if (mode.fightMode === 'ranked') {
      const before = divisionOf(profile.rank);
      const dr = botRankChange(profile.rank, mode.tier, won ? 1 : draw ? 0.5 : 0);
      profile.rank += dr;
      const after = divisionOf(profile.rank);
      rankLine = ['Poin rank', `${dr >= 0 ? '+' : ''}${dr} → ${profile.rank}`];
      if (after.min > before.min) toastLater = `Naik divisi: ${after.name}!`;
      else if (after.min < before.min) toastLater = `Turun divisi: ${after.name}`;
    }
    sub = `${mode.fightMode === 'ranked' ? 'Ranked (stats disamakan)' : 'Bebas'} · Lawan: ${m.fighters[1].def.name} LV ${m.fighters[1].def.level}`;
    list.push(['Ronde menang', `${me.wins}-${m.fighters[1].wins}`], ['Pukulan kena', st.hits], ['Combo terpanjang', `${st.maxCombo} hit`], ['XP', `+${r.xp}`], ['Koin', `+${r.coins}`]);
    if (rankLine) list.push(rankLine);
  }
  save();
  showReward(title, sub, list, ups);
  if (toastLater) toast(toastLater);
}

// ---------- Update ----------
function step() {
  game.t++;
  const hit = clicked();
  if (game.scene === 'fight') stepFight(hit);
  else if (game.scene === 'minigame') stepMinigame(hit);
  clicks = [];
  input.endFrame();
  game.fx.update();
}

function stepMinigame(hit) {
  if (input.consume('Escape', 'KeyP')) { game.paused = !game.paused; sfx.blip(); }
  if (game.paused) {
    if (hit === 'resume' || input.consume('Enter')) game.paused = false;
    if (hit === 'menu' || input.consume('KeyQ')) setScene('hub');
    return;
  }
  const cur = input.players()[0];
  const pressed = {};
  for (const k of Object.keys(cur)) pressed[k] = cur[k] && !game.prevAct[k];
  game.prevAct = cur;
  const mg = game.mg;
  if (mg.done) {
    topbar.classList.add('hide');
    if (++game.endT === 70) finishMinigame();
    return;
  }
  mg.update({ held: cur, pressed });
}

function stepFight(hit) {
  const m = game.match;
  if (game.online) { stepOnline(); return; }
  if (input.consume('Escape', 'KeyP')) { game.paused = !game.paused; sfx.blip(); }
  if (game.paused) {
    if (hit === 'resume' || input.consume('Enter')) game.paused = false;
    if (hit === 'menu' || input.consume('KeyQ')) setScene('hub');
    return;
  }
  topbar.classList.toggle('hide', m.phase === 'matchEnd');
  if (m.phase === 'matchEnd') {
    game.endT++;
    if (game.endT === (m.training ? 70 : 110)) { finishMode(); return; }
  }
  const [a, b] = m.fighters;
  const inp = input.players();
  if (game.bot) inp[1] = botInput(game.bot, b, a);
  m.update(inp);
  for (const e of m.events) handleEvent(e, m);
}

function handleEvent(e, m) {
  const fx = game.fx;
  switch (e.type) {
    case 'hit': {
      const att = m.fighters[1 - e.who];
      fx.hit(e.x, e.y, e.power, e.fx, att.def.look.accent);
      sfx.hit(e.power);
      if (e.combo >= 2) game.combo[1 - e.who] = { n: e.combo, t: 60 };
      if (m.training === 'samsak' && e.dmg) fx.pop(`-${e.dmg}`, e.x + 30, e.y - 50, '#ffffff', 22);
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
    case 'matchEnd': if (m.training) sfx.bell(); break;
  }
}

// ---------- Render ----------
function render() {
  buttons = [];
  const dpr = canvas.width / VIEW.w;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fx = game.fx;
  const L = { w: VIEW.w, h: VIEW.h, portrait: VIEW.portrait };
  updateCamera();
  // latar (area di atas arena saat zoom out)
  ctx.fillStyle = '#12062b'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // dunia (ikut kamera)
  ctx.save();
  const worldTop = VIEW.hud + STAGE.h * (1 - cam.z);
  if (fx.shake) ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  ctx.translate(0, worldTop); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, 0);
  drawArena(ctx, game.t, fx.hype);
  if (game.scene === 'fight') renderFightWorld();
  else if (game.scene === 'minigame') {
    game.mg.view = { l: cam.x, r: cam.x + VIEW.w / cam.z };
    game.mg.draw(ctx, game.t);
    fx.draw(ctx);
  }
  ctx.restore();
  // layar (HUD, banner, menu jeda)
  if (VIEW.portrait && isPlaying()) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.hud);
    g.addColorStop(0, '#12062b'); g.addColorStop(1, 'rgba(18,6,43,0.85)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.w, VIEW.hud);
  }
  if (game.scene === 'fight') renderFightScreen(L);
  else if (game.scene === 'minigame') renderMinigameScreen(L);
  else { ctx.fillStyle = 'rgba(18,6,43,0.35)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h); }
  if (fx.flash) { ctx.fillStyle = `rgba(255,255,255,${fx.flash / 10})`; ctx.fillRect(0, 0, VIEW.w, VIEW.h); }
  drawPreviews();
}

function dim(a = 0.55) { ctx.fillStyle = `rgba(18,6,43,${a})`; ctx.fillRect(0, 0, VIEW.w, VIEW.h); }

function renderFightWorld() {
  const m = game.match, t = game.t;
  const [a, b] = m.fighters;
  const order = b.state === 'attack' && a.state !== 'attack' ? [a, b] : [b, a];
  for (const f of order) drawFighter(ctx, f, f === a ? b : a, t);
  game.fx.draw(ctx);
}

function renderFightScreen(L) {
  const m = game.match;
  const [a, b] = m.fighters;
  const tag = (i) => (game.online && game.mySide === i ? ' (KAMU)' : '');
  drawHUD(ctx, m, game.t, [a.def.name + tag(0), b.def.name + tag(1)], L.w);
  if (game.online) {
    ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = online.ping > 150 ? '#ff7a7a' : '#7aff5a'; ctx.textAlign = 'right';
    ctx.fillText(online.reconnecting ? 'Menyambung ulang...' : `${game.spectating ? 'MENONTON' : 'ONLINE'} · ${online.ping} ms`, L.w - 10, L.h - 10);
    if (game.spectating) {
      ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23f';
      ctx.fillText(`👁 ${game.mode?.stage || 'Fight Night'}`, 10, L.h - 10);
    }
  }
  const cy = L.portrait ? 190 : 150;
  game.combo.forEach((c, i) => {
    if (!c) return;
    if (--c.t <= 0) { game.combo[i] = null; return; }
    const x = i === 0 ? (L.portrait ? 80 : 120) : L.w - (L.portrait ? 80 : 120);
    comicText(ctx, `${c.n} HIT!`, x, cy, (L.portrait ? 28 : 34) + Math.min(c.n, 6) * 3, '#ffd23f');
    comicText(ctx, 'COMBO', x, cy + 30, 18, '#ff3fa4');
  });
  const big = L.portrait ? 0.7 : 1;
  if (m.phase === 'intro') {
    const need = (m.roundsToWin || 2) - 1;
    const finalR = a.wins === need && b.wins === need;
    if (m.phaseT < 45) banner(finalR ? 'RONDE PENENTUAN' : `RONDE ${m.round}`, m.phaseT / 45, '#ffd23f', 90 * big, L);
    else banner('SIAP...', (m.phaseT - 45) / 25, '#ffffff', 90 * big, L);
  }
  if (game.fightT >= 0 && game.fightT < 45) { banner('TARUNG!', game.fightT / 45, '#ff3fa4', 90 * big, L); game.fightT++; }
  if (m.phase === 'roundEnd') {
    const k = m.phaseT;
    if (k < 110) {
      if (m.roundWinner !== -1 && (a.hp <= 0 || b.hp <= 0)) banner('K.O.!', Math.min(1, k / 110), '#ff3b3b', 140 * big, L);
      else banner(m.roundWinner === -1 ? 'SERI!' : 'WAKTU HABIS!', Math.min(1, k / 110), '#ffd23f', 90 * big, L);
    } else {
      const w = m.roundWinner;
      banner(w === -1 ? 'RONDE SERI' : `${m.fighters[w].def.name} MENANG!`, Math.min(1, (k - 110) / 90), '#7aff5a', 60 * big, L);
    }
  }
  if (m.phase === 'matchEnd') {
    const w = m.result.winner;
    dim(Math.min(0.5, game.endT / 60));
    if (game.spectating) {
      banner(w === -1 ? 'SERI!' : `${m.fighters[w].def.name} MENANG!`, Math.min(0.8, game.endT / 110), '#ffd23f', 60 * big, L);
    } else {
      const text = w === -1 ? 'SERI!' : w === game.mySide ? 'KAMU MENANG!' : 'KAMU KALAH!';
      banner(text, Math.min(0.8, game.endT / 110), w !== -1 && w !== game.mySide ? '#ff3b3b' : '#ffd23f', 90 * big, L);
    }
  }
  if (game.paused) pauseMenu(L);
  if (!isTouch && m.phase !== 'matchEnd' && m.round === 1 && m.timer > (m.roundTime - 10) * 60) {
    ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.textAlign = 'center';
    ctx.fillText(L.portrait ? 'A/D · W lompat · S tahan · J pukul · K tendang · L jurus · Spasi hindar'
      : 'A/D gerak · W lompat · S tahan · J pukul · K tendang · L jurus (meter 50%) · Spasi hindar · Esc jeda', L.w / 2, L.h - 48);
  }
}

function renderMinigameScreen(L) {
  const mg = game.mg;
  mg.hud(ctx, game.t, L);
  if (mg.done) {
    dim(Math.min(0.5, game.endT / 60));
    banner(mg.endReason.toUpperCase(), Math.min(0.8, game.endT / 70), '#ffd23f', L.portrait ? 56 : 70, L);
  }
  if (game.paused) pauseMenu(L);
}

function pauseMenu(L) {
  dim(0.7);
  const cx = L.w / 2, cy = L.h / 2;
  comicText(ctx, 'JEDA', cx, cy - 80, 90, '#ffd23f');
  bigButton('resume', isTouch ? 'LANJUT' : 'LANJUT (Enter)', cx - 120, cy - 10, 240);
  bigButton('menu', isTouch ? 'KE MARKAS' : 'KE MARKAS (Q)', cx - 120, cy + 50, 240);
}

function banner(text, k, color, size, L) {
  const sc = k < 0.2 ? 0.4 + (k / 0.2) * 0.8 : k < 0.3 ? 1.2 - ((k - 0.2) / 0.1) * 0.2 : 1;
  // perkecil teks panjang agar muat di layar sempit
  ctx.font = `${size}px "Bangers", Impact, sans-serif`;
  const fit = Math.min(1, (L.w - 40) / Math.max(1, ctx.measureText(text).width));
  ctx.save();
  ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
  ctx.translate(L.w / 2, L.portrait ? VIEW.hud + 200 : 250); ctx.rotate(-0.04); ctx.scale(sc * fit, sc * fit);
  comicText(ctx, text, 0, 0, size, color);
  ctx.restore();
}

function bigButton(id, text, x, y, w) {
  ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#1a1026'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(x, y, w, 44, 12); ctx.fill(); ctx.stroke();
  comicText(ctx, text, x + w / 2, y + 23, 24, '#ffffff');
  button(id, x, y, w, 44);
}

// ---------- Loop ----------
function goMenu() {
  if (profile) { ensureDaily(profile); setScene('hub'); tnRefresh(); }
  else { renderCreate(); setScene('create'); }
}

let last = performance.now(), acc = 0;
const STEP = 1000 / 60;
function frame(now) {
  acc += Math.min(100, now - last);
  last = now;
  while (acc >= STEP) { step(); acc -= STEP; }
  render();
  requestAnimationFrame(frame);
}

resize();
goMenu();
Promise.race([document.fonts?.load('40px "Bangers"') ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))])
  .finally(() => requestAnimationFrame(frame));

// untuk tes otomatis
window.__game = game;
window.__profile = () => profile;
window.__lb = lb;
