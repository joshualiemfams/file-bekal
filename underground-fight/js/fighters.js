// Data petarung. Semua karakter original.
// Satuan: frame (60 fps), piksel logis (arena 960x540), hp 1000-an.

const AIR = {
  airPunch: { startup: 4, active: 6, recovery: 8, dmg: 50, reach: 72, y: -105, h: 46, kb: 4, hitstun: 16, blockstun: 10, meter: 6, fx: 'PLAK!' },
  airKick: { startup: 6, active: 8, recovery: 10, dmg: 70, reach: 78, y: -55, h: 56, kb: 6, hitstun: 18, blockstun: 12, meter: 8, fx: 'DUG!' },
};

export const FIGHTERS = [
  {
    id: 'jago',
    name: 'BANG JAGO',
    title: 'Petinju Gang Senggol',
    desc: 'Seimbang. Pukulan cepat dan uppercut anti-udara.',
    special: 'Uppercut Gang',
    hp: 1000, speed: 4.3, jump: 17, weight: 1.0, scale: 1.0,
    style: {
      skin: '#e8a774', skinShade: '#c98552', top: null, shorts: '#2f6bff', trim: '#ffd23f',
      gloves: '#ff3b3b', band: '#ff3b3b', hair: '#2b1b12', shoes: '#ffffff', torso: 32, accent: '#ffd23f',
    },
    moves: {
      punch: { startup: 5, active: 3, recovery: 9, dmg: 55, reach: 80, y: -122, h: 34, kb: 4, hitstun: 17, blockstun: 10, meter: 8, cancel: true, fx: 'BUK!' },
      kick: { startup: 9, active: 4, recovery: 15, dmg: 85, reach: 100, y: -82, h: 40, kb: 7, hitstun: 20, blockstun: 13, meter: 10, fx: 'DUG!' },
      special: {
        cost: 50, startup: 4, active: 12, recovery: 20, dmg: 140, reach: 66, y: -160, h: 110, kb: 4,
        launch: -15, rise: -14, lunge: 3, invuln: [0, 9], knockdown: true, hitstun: 30, blockstun: 18, meter: 0, hitstop: 12, fx: 'DUAR!',
      },
      ...AIR,
    },
  },
  {
    id: 'kilat',
    name: 'MBAK KILAT',
    title: 'Pesilat Kilat Pasar Malam',
    desc: 'Cepat dan lincah. Jangkauan tendangan panjang.',
    special: 'Tendangan Kilat',
    hp: 900, speed: 5.3, jump: 18, weight: 1.15, scale: 0.95,
    style: {
      skin: '#c98a5e', skinShade: '#a86c43', top: '#a23bff', shorts: '#2a0f4f', trim: '#ffcf33',
      gloves: '#ffcf33', band: '#ff3fa4', hair: '#1a0f0a', shoes: '#ff3fa4', torso: 27, accent: '#ff3fa4',
    },
    moves: {
      punch: { startup: 4, active: 3, recovery: 8, dmg: 45, reach: 76, y: -118, h: 32, kb: 3, hitstun: 16, blockstun: 9, meter: 8, cancel: true, fx: 'PLAK!' },
      kick: { startup: 8, active: 4, recovery: 13, dmg: 75, reach: 115, y: -90, h: 40, kb: 6, hitstun: 19, blockstun: 12, meter: 10, cancel: true, fx: 'CTAK!' },
      special: {
        cost: 50, startup: 7, active: 14, recovery: 18, dmg: 125, reach: 92, y: -95, h: 60, kb: 9,
        lunge: 15, knockdown: true, hitstun: 30, blockstun: 16, meter: 0, hitstop: 11, fx: 'WUSSH!',
      },
      ...AIR,
    },
  },
  {
    id: 'raja',
    name: 'RAJA KOS',
    title: 'Penguasa Kos Gang Buntu',
    desc: 'Lambat tapi berat. Jurusnya kebal pukulan.',
    special: 'Tabrakan Kos',
    hp: 1150, speed: 3.3, jump: 15, weight: 0.7, scale: 1.12,
    style: {
      skin: '#f0b98a', skinShade: '#cf9264', top: '#2fd37a', shorts: '#ff7a1a', trim: '#7a3cff',
      gloves: '#f0b98a', band: '#7a3cff', hair: null, shoes: '#3a2a1a', torso: 44, accent: '#2fd37a', belly: true,
    },
    moves: {
      punch: { startup: 7, active: 4, recovery: 11, dmg: 72, reach: 84, y: -120, h: 38, kb: 6, hitstun: 18, blockstun: 12, meter: 9, cancel: true, fx: 'BAM!' },
      kick: { startup: 12, active: 5, recovery: 17, dmg: 110, reach: 98, y: -78, h: 46, kb: 10, hitstun: 22, blockstun: 15, meter: 11, fx: 'GEDEBUK!' },
      special: {
        cost: 50, startup: 10, active: 14, recovery: 20, dmg: 155, reach: 76, y: -110, h: 120, kb: 13,
        lunge: 9, armor: true, knockdown: true, hitstun: 30, blockstun: 20, meter: 0, hitstop: 14, fx: 'GUBRAK!',
      },
      ...AIR,
    },
  },
];

export const fighterById = (id) => FIGHTERS.find((f) => f.id === id) || FIGHTERS[0];
