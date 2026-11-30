// Gaya bertarung (set jurus) dan petarung NPC. Semua karakter original.
// Satuan: frame (60 fps), piksel logis (arena 960x540).

const AIR = {
  airPunch: { startup: 4, active: 6, recovery: 8, dmg: 50, reach: 72, y: -105, h: 46, kb: 4, hitstun: 16, blockstun: 10, meter: 6, fx: 'PLAK!' },
  airKick: { startup: 6, active: 8, recovery: 10, dmg: 70, reach: 78, y: -55, h: 56, kb: 6, hitstun: 18, blockstun: 12, meter: 8, fx: 'DUG!' },
};

// Stats dasar sama untuk semua pemain. Perbedaan hanya di set jurus.
export const BASE = { hp: 1000, speed: 4.4, jump: 17, weight: 1.0 };

export const STYLES = {
  tinju: {
    id: 'tinju', name: 'Tinju', desc: 'Pukulan cepat. Jurus uppercut kuat melawan lawan yang melompat.',
    special: 'Uppercut Gang',
    moves: {
      punch: { startup: 5, active: 3, recovery: 9, dmg: 55, reach: 80, y: -122, h: 34, kb: 4, hitstun: 17, blockstun: 10, meter: 8, cancel: true, fx: 'BUK!' },
      kick: { startup: 9, active: 4, recovery: 15, dmg: 85, reach: 100, y: -82, h: 40, kb: 7, hitstun: 20, blockstun: 13, meter: 10, fx: 'DUG!' },
      special: {
        kind: 'uppercut', cost: 50, startup: 4, active: 12, recovery: 20, dmg: 140, reach: 66, y: -160, h: 110, kb: 4,
        launch: -15, rise: -14, lunge: 3, invuln: [0, 9], knockdown: true, hitstun: 30, blockstun: 18, meter: 0, hitstop: 12, fx: 'DUAR!',
      },
      ...AIR,
    },
  },
  silat: {
    id: 'silat', name: 'Silat', desc: 'Tendangan panjang dan lincah. Jurus tendangan terbang melesat jauh.',
    special: 'Tendangan Kilat',
    moves: {
      punch: { startup: 4, active: 3, recovery: 8, dmg: 45, reach: 76, y: -118, h: 32, kb: 3, hitstun: 16, blockstun: 9, meter: 8, cancel: true, fx: 'PLAK!' },
      kick: { startup: 8, active: 4, recovery: 13, dmg: 75, reach: 115, y: -90, h: 40, kb: 6, hitstun: 19, blockstun: 12, meter: 10, cancel: true, fx: 'CTAK!' },
      special: {
        kind: 'flyingKick', cost: 50, startup: 7, active: 14, recovery: 18, dmg: 125, reach: 92, y: -95, h: 60, kb: 9,
        lunge: 15, knockdown: true, hitstun: 30, blockstun: 16, meter: 0, hitstop: 11, fx: 'WUSSH!',
      },
      ...AIR,
    },
  },
  jalanan: {
    id: 'jalanan', name: 'Jalanan', desc: 'Lambat tapi berat. Jurus seruduk bahu tidak bisa dihentikan pukulan.',
    special: 'Tabrakan Kos',
    moves: {
      punch: { startup: 7, active: 4, recovery: 11, dmg: 72, reach: 84, y: -120, h: 38, kb: 6, hitstun: 18, blockstun: 12, meter: 9, cancel: true, fx: 'BAM!' },
      kick: { startup: 12, active: 5, recovery: 17, dmg: 110, reach: 98, y: -78, h: 46, kb: 10, hitstun: 22, blockstun: 15, meter: 11, fx: 'GEDEBUK!' },
      special: {
        kind: 'charge', cost: 50, startup: 10, active: 14, recovery: 20, dmg: 155, reach: 76, y: -110, h: 120, kb: 13,
        lunge: 9, armor: true, knockdown: true, hitstun: 30, blockstun: 20, meter: 0, hitstop: 14, fx: 'GUBRAK!',
      },
      ...AIR,
    },
  },
};

// Lawan NPC di mode Tarung. Level & stats mereka mengikuti level pemain.
export const NPCS = [
  {
    id: 'jago', name: 'BANG JAGO', title: 'Petinju Gang Senggol', style: 'tinju', build: 'normal',
    look: { skin: '#e8a774', hair: 'spiky', hairColor: '#2b1b12', head: 'ikat', headColor: '#ff3b3b', top: 'none', shorts: '#2f6bff', trim: '#ffd23f', hands: 'tinju', handsColor: '#ff3b3b', feet: 'sepatu', feetColor: '#ffffff', accent: '#ffd23f' },
    statBias: { tenaga: 2, darah: 1, kecepatan: 1, jurus: 1 },
  },
  {
    id: 'kilat', name: 'MBAK KILAT', title: 'Pesilat Kilat Pasar Malam', style: 'silat', build: 'slim',
    look: { skin: '#c98a5e', hair: 'kuncir', hairColor: '#1a0f0a', head: 'bandana', headColor: '#ff3fa4', top: 'silat', topColor: '#a23bff', shorts: '#2a0f4f', trim: '#ffcf33', hands: 'perban', handsColor: '#ffcf33', feet: 'sepatu', feetColor: '#ff3fa4', accent: '#ff3fa4' },
    statBias: { tenaga: 1, darah: 1, kecepatan: 2, jurus: 1 },
  },
  {
    id: 'raja', name: 'RAJA KOS', title: 'Penguasa Kos Gang Buntu', style: 'jalanan', build: 'big',
    look: { skin: '#f0b98a', hair: 'botak', face: 'kumis', top: 'singlet', topColor: '#2fd37a', shorts: '#ff7a1a', trim: '#7a3cff', hands: 'kosong', handsColor: '#7a3cff', feet: 'sandal', feetColor: '#3a2a1a', accent: '#2fd37a' },
    statBias: { tenaga: 1, darah: 2, kecepatan: 0, jurus: 1 },
  },
];

export const npcById = (id) => NPCS.find((n) => n.id === id) || NPCS[0];
