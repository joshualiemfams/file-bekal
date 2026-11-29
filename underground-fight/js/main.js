import { Match, createFighter, STAGE } from './engine.js';
import { STYLES, NPCS } from './fighters.js';
import { SLOTS, ITEMS, SKINS } from './cosmetics.js';
import {
  STATS, STAT_CAP, TIERS, RESET_COST, TRAINING_BONUS_PER_DAY, MAX_LEVEL,
  xpToNext, statBonus, newProfile, loadProfile, saveProfile, resetProfile, playerDef, npcDef,
  addXp, allocate, resetStats, buyItem, equipItem, fightReward, trainingReward,
  ensureDaily, trackMissions, claimMission,
} from './progress.js';
import { createBot, botInput } from './ai.js';
import { MINIGAMES, createMinigame } from './minigames.js';
import { Leaderboard, msToReset, formatCountdown } from './leaderboard.js';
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

// ---------- Ukuran canvas ----------
let scale = 1;
function resize() {
  scale = Math.min(innerWidth / STAGE.w, innerHeight / STAGE.h);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.style.width = `${STAGE.w * scale}px`;
  canvas.style.height = `${STAGE.h * scale}px`;
  canvas.width = Math.round(STAGE.w * scale * dpr);
  canvas.height = Math.round(STAGE.h * scale * dpr);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  placeTopbar();
}
function placeTopbar() {
  const r = canvas.getBoundingClientRect();
  const sc = document.body.dataset.scene;
  const inFight = sc === 'fight' || sc === 'minigame';
  topbar.style.left = `${inFight ? r.left + r.width / 2 : innerWidth - 60}px`;
  // saat minigame: di bawah tengah agar tidak menutupi jalur ikon
  topbar.style.top = `${sc === 'minigame' ? r.top + 496 * scale : inFight ? r.top + 84 * scale : innerHeight - 56}px`;
}
addEventListener('resize', resize);

// ---------- Klik di canvas (tombol jeda) ----------
let clicks = [];
let buttons = [];
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  const r = canvas.getBoundingClientRect();
  clicks.push({ x: ((e.clientX - r.left) / r.width) * STAGE.w, y: ((e.clientY - r.top) / r.height) * STAGE.h });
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
  combo: [null, null], mode: null, // mode: {type:'fight'|'versus'|'training', npc, tier, kind, bonus}
  tab: 'tarung', npcId: 'jago', tierId: 'sedang', slot: 'atasan', board: 'combo', mg: null, prevAct: {},
};

function save() { if (profile) saveProfile(profile); }

const lb = new Leaderboard();
lb.onChange(() => { if (game.scene === 'hub' && (game.tab === 'skor' || game.tab === 'latihan')) renderHub(); });
lb.init();
setInterval(() => { if (game.scene === 'hub' && game.tab === 'skor') $('resetIn').textContent = `Reset Senin 00.00 WIB, ${formatCountdown(msToReset())} lagi`; }, 30000);

function setScene(s) {
  game.scene = s;
  game.t = 0;
  document.body.dataset.scene = s;
  topbar.classList.remove('hide');
  const playing = s === 'fight' || s === 'minigame';
  touchUI.classList.toggle('show', playing && isTouch);
  $('pauseBtn').classList.toggle('show', playing);
  $('create').hidden = s !== 'create';
  $('hub').hidden = s !== 'hub';
  $('reward').hidden = s !== 'reward';
  placeTopbar();
  if (s === 'hub') renderHub();
}

$('pauseBtn').addEventListener('click', () => { if (game.scene === 'fight' || game.scene === 'minigame') game.paused = !game.paused; });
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

  ({ tarung: renderTarung, latihan: renderLatihan, skor: renderSkor, stats: renderStats, lemari: renderLemari, misi: renderMisi })[game.tab]();
}

function npcLevel(tier) {
  const t = TIERS.find((x) => x.id === tier);
  return Math.max(1, Math.min(MAX_LEVEL, profile.level + t.offset));
}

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
  const t = TIERS.find((x) => x.id === game.tierId);
  $('tierInfo').textContent = `Lawan level ${lv}. Menang: +${t.xpWin} XP, +${t.coinWin} koin. Kalah: +${t.xpLose} XP, +${t.coinLose} koin.`;
  $('versusBtn').hidden = isTouch;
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

function renderSkor() {
  $('resetIn').textContent = `Reset Senin 00.00 WIB, ${formatCountdown(msToReset())} lagi`;
  $('boardGames').replaceChildren(...MINIGAMES.map((g) => {
    const b = el('button', { type: 'button', class: game.board === g.id ? 'on' : '' }, g.name);
    b.onclick = () => { game.board = g.id; sfx.blip(); renderHub(); };
    return b;
  }));
  $('boardNote').textContent = lb.error || (lb.mode === 'local'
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
  $('champList').replaceChildren(...MINIGAMES.map((g) => {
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
  input.twoPlayer = mode.type === 'versus';
  const me = playerDef(profile);
  if (mode.type === 'training') {
    const npc = NPCS[Math.floor(Math.random() * NPCS.length)];
    game.fx = new FX();
    game.mg = createMinigame(mode.kind, {
      playerDef: me, bagDef: BAG_DEF, npcDefPick: npcDef(npc, profile.level), fx: game.fx, sfx,
      keys: isTouch ? { punch: 'P', kick: 'T', block: 'H', dodge: 'HINDAR', up: '▲' } : { punch: 'J', kick: 'K', block: 'S', dodge: 'SPASI', up: 'W' },
    });
    game.paused = false;
    game.endT = 0;
    game.prevAct = input.players()[0];
    setScene('minigame');
    return;
  } else {
    const npc = NPCS.find((n) => n.id === mode.npc);
    const lv = mode.type === 'versus' ? profile.level : npcLevel(mode.tier);
    game.match = new Match(me, npcDef(npc, lv));
    game.bot = mode.type === 'versus' ? null : createBot(TIERS.find((t) => t.id === mode.tier).ai);
  }
  game.fx = new FX();
  game.paused = false;
  game.endT = 0;
  game.fightT = -1;
  game.combo = [null, null];
  setScene('fight');
}

$('fightBtn').addEventListener('click', () => { sfx.confirm(); startMode({ type: 'fight', npc: game.npcId, tier: game.tierId }); });
$('versusBtn').addEventListener('click', () => { sfx.confirm(); startMode({ type: 'versus', npc: game.npcId }); });
$('againBtn').addEventListener('click', () => { sfx.confirm(); startMode(game.mode); });
$('homeBtn').addEventListener('click', () => { sfx.blip(); setScene('hub'); });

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
  const m = game.match;
  const me = m.fighters[0];
  const mode = game.mode;
  const list = [];
  let title, sub, ups = [];
  const st = me.stats;

  if (mode.type === 'versus') {
    const w = m.result.winner;
    title = w === -1 ? 'Seri!' : `Pemain ${w + 1} menang!`;
    sub = 'Pertandingan lawan teman tidak memberi XP.';
  } else {
    const w = m.result.winner;
    const won = w === 0, draw = w === -1;
    const r = fightReward(mode.tier, won, draw, me.wins);
    profile.record[won ? 'win' : draw ? 'draw' : 'lose']++;
    profile.coins += r.coins;
    ups = addXp(profile, r.xp);
    trackMissions(profile, { wins: won ? 1 : 0, hits: st.hits, maxCombo: st.maxCombo, specials: st.specials, blocked: st.blocked, kos: st.kos });
    title = won ? 'Kamu menang!' : draw ? 'Seri!' : 'Kamu kalah!';
    sub = `Lawan: ${m.fighters[1].def.name} LV ${m.fighters[1].def.level}`;
    list.push(['Ronde menang', `${me.wins}-${m.fighters[1].wins}`], ['Pukulan kena', st.hits], ['Combo terpanjang', `${st.maxCombo} hit`], ['XP', `+${r.xp}`], ['Koin', `+${r.coins}`]);
  }
  if (mode.type !== 'versus') save();
  showReward(title, sub, list, ups);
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
  ctx.save();
  const fx = game.fx;
  if (fx.shake) ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  drawArena(ctx, game.t, fx.hype);
  if (game.scene === 'fight') renderFight();
  else if (game.scene === 'minigame') renderMinigame();
  else { ctx.fillStyle = 'rgba(18,6,43,0.35)'; ctx.fillRect(0, 0, STAGE.w, STAGE.h); }
  ctx.restore();
  if (fx.flash) { ctx.fillStyle = `rgba(255,255,255,${fx.flash / 10})`; ctx.fillRect(0, 0, STAGE.w, STAGE.h); }
  drawPreviews();
}

function dim(a = 0.55) { ctx.fillStyle = `rgba(18,6,43,${a})`; ctx.fillRect(0, 0, STAGE.w, STAGE.h); }

function renderFight() {
  const m = game.match, t = game.t;
  const [a, b] = m.fighters;
  const order = b.state === 'attack' && a.state !== 'attack' ? [a, b] : [b, a];
  for (const f of order) drawFighter(ctx, f, f === a ? b : a, t);
  game.fx.draw(ctx);
  drawHUD(ctx, m, t, [a.def.name, b.def.name + (game.bot ? '' : ' (P2)')]);

  game.combo.forEach((c, i) => {
    if (!c) return;
    if (--c.t <= 0) { game.combo[i] = null; return; }
    const x = i === 0 ? 120 : 840;
    comicText(ctx, `${c.n} HIT!`, x, 150, 34 + Math.min(c.n, 6) * 3, '#ffd23f');
    comicText(ctx, 'COMBO', x, 182, 20, '#ff3fa4');
  });

  if (m.phase === 'intro') {
    if (m.training) banner(m.training === 'samsak' ? 'PUKUL SAMSAK!' : 'TAHAN SERANGAN!', m.phaseT / 70, '#ffd23f', 70);
    else {
      const finalR = a.wins === 1 && b.wins === 1;
      if (m.phaseT < 45) banner(finalR ? 'RONDE PENENTUAN' : `RONDE ${m.round}`, m.phaseT / 45, '#ffd23f');
      else banner('SIAP...', (m.phaseT - 45) / 25, '#ffffff');
    }
  }
  if (game.fightT >= 0 && game.fightT < 45) { banner(m.training ? 'MULAI!' : 'TARUNG!', game.fightT / 45, '#ff3fa4'); game.fightT++; }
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
  if (m.phase === 'matchEnd') {
    const w = m.result.winner;
    const text = m.training ? 'SELESAI!' : w === -1 ? 'SERI!' : game.mode.type === 'versus' ? `PEMAIN ${w + 1} MENANG!` : w === 0 ? 'KAMU MENANG!' : 'KAMU KALAH!';
    dim(Math.min(0.5, game.endT / 60));
    banner(text, Math.min(0.8, game.endT / 110), w === 1 && !m.training && game.bot ? '#ff3b3b' : '#ffd23f', 90);
  }
  if (game.paused) {
    dim(0.7);
    comicText(ctx, 'JEDA', 480, 200, 90, '#ffd23f');
    bigButton('resume', 'LANJUT (Enter)', 360, 270, 240);
    bigButton('menu', 'KE MARKAS (Q)', 360, 330, 240);
  }
  if (!isTouch && m.phase !== 'matchEnd' && m.round === 1 && m.timer > (m.roundTime - 10) * 60) {
    ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.textAlign = 'center';
    ctx.fillText(input.twoPlayer
      ? 'P1: A/D gerak · W lompat · S tahan · F pukul · G tendang · H jurus · Shift kiri hindar   |   P2: Panah · , pukul · . tendang · / jurus · Shift kanan'
      : 'A/D gerak · W lompat · S tahan · J pukul · K tendang · L jurus (meter 50%) · Spasi hindar · Esc jeda', 480, 492);
  }
}

function renderMinigame() {
  const mg = game.mg;
  mg.draw(ctx, game.t);
  game.fx.draw(ctx);
  if (mg.done) {
    dim(Math.min(0.5, game.endT / 60));
    banner(mg.endReason.toUpperCase(), Math.min(0.8, game.endT / 70), '#ffd23f', 70);
  }
  if (game.paused) {
    dim(0.7);
    comicText(ctx, 'JEDA', 480, 200, 90, '#ffd23f');
    bigButton('resume', 'LANJUT (Enter)', 360, 270, 240);
    bigButton('menu', 'KE MARKAS (Q)', 360, 330, 240);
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

// ---------- Loop ----------
function goMenu() {
  if (profile) { ensureDaily(profile); setScene('hub'); }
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
