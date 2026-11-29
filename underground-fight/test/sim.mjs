// Simulasi bot vs bot untuk menguji engine tanpa browser: node test/sim.mjs
import { Match } from '../js/engine.js';
import { FIGHTERS } from '../js/fighters.js';
import { createBot, botInput } from '../js/ai.js';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const tally = {};
let failures = 0;
for (const A of FIGHTERS) for (const B of FIGHTERS) for (const lv of ['mudah', 'sedang', 'sulit']) {
  const m = new Match(A, B);
  const bots = [createBot(lv, rng), createBot('sedang', rng)];
  let frames = 0, hits = 0, specials = 0;
  while (m.phase !== 'matchEnd' && frames < 60 * 60 * 8) {
    const [a, b] = m.fighters;
    m.update([botInput(bots[0], a, b), botInput(bots[1], b, a)]);
    for (const e of m.events) { if (e.type === 'hit') hits++; if (e.type === 'special') specials++; }
    for (const f of m.fighters) {
      if (!Number.isFinite(f.x) || !Number.isFinite(f.y) || f.x < 50 || f.x > 910 || f.y > 470) { console.log('BAD', f.def.id, f.x, f.y, f.state); failures++; }
    }
    frames++;
  }
  if (m.phase !== 'matchEnd') { console.log('NO END', A.id, B.id, lv); failures++; }
  const key = `${A.id} vs ${B.id} (${lv})`;
  tally[key] = `winner=${m.result?.winner} rounds=${m.round} ${(frames / 60).toFixed(0)}s hits=${hits} specials=${specials} score=${m.fighters[0].wins}-${m.fighters[1].wins}`;
}
console.table(tally);
console.log(failures ? `FAIL ${failures}` : 'OK');
process.exit(failures ? 1 : 0);
