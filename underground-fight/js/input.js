// Keyboard + kontrol sentuh.
import { blankInput } from './engine.js';

const MAP_SOLO = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up', KeyS: 'block', ArrowDown: 'block',
  KeyJ: 'punch', KeyF: 'punch', KeyK: 'kick', KeyG: 'kick', KeyL: 'special', KeyH: 'special',
  Space: 'dodge', ShiftLeft: 'dodge',
};
const MAP_P1 = {
  KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'block',
  KeyF: 'punch', KeyG: 'kick', KeyH: 'special', ShiftLeft: 'dodge',
};
const MAP_P2 = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'block',
  Comma: 'punch', Numpad1: 'punch', Period: 'kick', Numpad2: 'kick', Slash: 'special', Numpad3: 'special',
  ShiftRight: 'dodge', Numpad0: 'dodge',
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.touch = blankInput();
    this.twoPlayer = false;
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.touch = blankInput(); });
  }

  // tombol ditekan (sekali) sejak frame sebelumnya — untuk menu
  consume(...codes) {
    for (const c of codes) if (this.pressedKeys.has(c)) { this.pressedKeys.delete(c); return true; }
    return false;
  }
  endFrame() { this.pressedKeys.clear(); }

  read(map) {
    const inp = blankInput();
    for (const [code, act] of Object.entries(map)) if (this.keys.has(code)) inp[act] = true;
    return inp;
  }

  players() {
    if (this.twoPlayer) return [merge(this.read(MAP_P1), this.touch), this.read(MAP_P2)];
    return [merge(this.read(MAP_SOLO), this.touch), blankInput()];
  }

  bindTouch(root) {
    for (const el of root.querySelectorAll('[data-act]')) {
      const act = el.dataset.act;
      const ids = new Set();
      const on = (e) => { e.preventDefault(); ids.add(e.pointerId); el.setPointerCapture?.(e.pointerId); this.touch[act] = true; el.classList.add('on'); };
      const off = (e) => { ids.delete(e.pointerId); if (!ids.size) { this.touch[act] = false; el.classList.remove('on'); } };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('lostpointercapture', off);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
}

function merge(a, b) {
  const o = {};
  for (const k of Object.keys(a)) o[k] = a[k] || b[k];
  return o;
}
