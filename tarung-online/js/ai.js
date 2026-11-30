// Bot lawan. Hanya membaca state game dan menghasilkan input,
// seperti pemain manusia (tidak bisa curang membaca masa depan).
import { blankInput, STAGE } from './engine.js';

export const LEVELS = {
  mudah: { reaction: 24, think: 20, block: 0.15, punish: 0.2, aggro: 0.45, special: 0.2, antiAir: 0.1, dodge: 0.05 },
  sedang: { reaction: 14, think: 11, block: 0.45, punish: 0.55, aggro: 0.6, special: 0.5, antiAir: 0.4, dodge: 0.15 },
  // partner latihan bertahan: hanya menyerang
  sparring: { reaction: 99, think: 16, block: 0, punish: 0, aggro: 1, special: 0.35, antiAir: 0, dodge: 0 },
  sulit: { reaction: 7, think: 5, block: 0.75, punish: 0.85, aggro: 0.7, special: 0.8, antiAir: 0.75, dodge: 0.25 },
};

export function createBot(level = 'sedang', rng = Math.random) {
  return { P: LEVELS[level] || LEVELS.sedang, rng, hist: [], timer: 0, plan: 'approach', planT: 0, press: null, lastPress: null, seenAttack: -1, defend: null, defendT: 0 };
}

export function botInput(bot, me, op) {
  const { P, rng } = bot;
  const inp = blankInput();
  // Bot "melihat" lawan dengan jeda reaksi
  bot.hist.push({ state: op.state, st: op.st, move: op.move, attackId: op.attackId, x: op.x, y: op.y });
  if (bot.hist.length > 40) bot.hist.shift();
  const seen = bot.hist[Math.max(0, bot.hist.length - 1 - P.reaction)];

  const dx = op.x - me.x;
  const dist = Math.abs(dx);
  const toward = dx > 0 ? 'right' : 'left';
  const away = dx > 0 ? 'left' : 'right';
  const s = me.def.scale;
  const punchR = me.def.moves.punch.reach * s + 25;
  const kickR = me.def.moves.kick.reach * s + 25;
  const canSpecial = me.meter >= me.def.moves.special.cost;
  const actionable = ['idle', 'walk', 'block'].includes(me.state);

  const press = (b) => {
    // tombol harus dilepas dulu sebelum ditekan lagi
    if (bot.lastPress !== b) inp[b] = true;
    bot.press = b;
  };

  // 1) Bertahan dari serangan yang terlihat
  if (seen.state === 'attack' && seen.attackId !== bot.seenAttack && seen.move) {
    bot.seenAttack = seen.attackId;
    const threat = seen.move.reach * op.def.scale + 60 + (seen.move.lunge || 0) * 10;
    if (dist < threat) {
      const r = rng();
      if (r < P.dodge) bot.defend = 'dodge';
      else if (r < P.dodge + P.block) bot.defend = 'block';
      else bot.defend = null;
      bot.defendT = (seen.move.startup + seen.move.active) + 4;
    }
  }
  if (bot.defendT > 0) {
    bot.defendT--;
    if (bot.defend === 'block') { inp.block = true; finish(bot); return inp; }
    if (bot.defend === 'dodge' && actionable) { press('dodge'); inp[away] = true; bot.defend = 'block'; finish(bot); return inp; }
  }

  // 2) Hukum lawan yang sedang recovery atau jatuh
  const opRecover = seen.state === 'attack' && seen.move && seen.st >= seen.move.startup + seen.move.active;
  if (actionable && opRecover && dist < kickR && rng() < P.punish * 0.25) {
    if (canSpecial && rng() < P.special) press('special');
    else press(dist < punchR ? 'punch' : 'kick');
    finish(bot); return inp;
  }

  // 3) Anti-udara
  if (actionable && op.y < STAGE.floor - 40 && dist < 150 && rng() < P.antiAir * 0.2) {
    if (canSpecial && me.def.moves.special.kind === 'uppercut') press('special');
    else inp.block = true;
    finish(bot); return inp;
  }

  // 4) Serangan udara saat melompat dekat lawan
  if (me.state === 'jump' && !me.airUsed && dist < 110 && me.vy > -4) {
    press(rng() < 0.5 ? 'kick' : 'punch');
    finish(bot); return inp;
  }

  // 5) Sambung combo pukulan -> tendangan
  if (me.state === 'attack' && me.hasHit && me.moveName === 'punch') {
    if (canSpecial && rng() < P.special * 0.5) press('special');
    else if (rng() < P.punish) press('kick');
    finish(bot); return inp;
  }

  // 6) Rencana umum
  bot.timer--;
  if (bot.timer <= 0) {
    bot.timer = P.think + Math.floor(rng() * P.think);
    const r = rng();
    if (dist > kickR + 40) bot.plan = r < 0.12 * P.aggro ? 'jumpIn' : r < 0.85 ? 'approach' : 'wait';
    else if (dist > punchR) bot.plan = r < P.aggro ? 'kick' : r < P.aggro + 0.2 ? 'approach' : r < P.aggro + 0.3 ? 'block' : 'back';
    else bot.plan = r < P.aggro ? (canSpecial && rng() < P.special * 0.4 ? 'special' : rng() < 0.6 ? 'punch' : 'kick') : r < P.aggro + 0.2 ? 'block' : 'back';
    bot.planT = 0;
  }
  bot.planT++;
  if (actionable) {
    switch (bot.plan) {
      case 'approach': inp[toward] = true; break;
      case 'back': inp[away] = true; break;
      case 'block': inp.block = true; break;
      case 'wait': break;
      case 'jumpIn': inp.up = true; inp[toward] = true; bot.plan = 'wait'; break;
      case 'kick': if (dist < kickR) { press('kick'); bot.plan = 'wait'; } else inp[toward] = true; break;
      case 'punch': if (dist < punchR) { press('punch'); bot.plan = 'wait'; } else inp[toward] = true; break;
      case 'special': press('special'); bot.plan = 'wait'; break;
    }
  }
  finish(bot);
  return inp;
}

function finish(bot) {
  bot.lastPress = bot.press;
  bot.press = null;
}
