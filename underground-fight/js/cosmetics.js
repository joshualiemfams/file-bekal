// Katalog kosmetik. Kosmetik hanya mengubah tampilan, tidak menambah kekuatan.
// price: harga koin. level: level minimal. price 0 + level > 1 = hadiah otomatis saat level tercapai.

export const SLOTS = [
  { id: 'atasan', name: 'Baju' },
  { id: 'celana', name: 'Celana' },
  { id: 'tangan', name: 'Tangan' },
  { id: 'kaki', name: 'Kaki' },
  { id: 'rambut', name: 'Rambut' },
  { id: 'kepala', name: 'Kepala' },
  { id: 'wajah', name: 'Wajah' },
  { id: 'tato', name: 'Tato' },
];

const I = (id, slot, name, price, level, set) => ({ id, slot, name, price, level, set });

export const ITEMS = [
  // Baju
  I('kaos-putih', 'atasan', 'Kaos Putih Polos', 0, 1, { top: 'kaos', topColor: '#f4f1ff' }),
  I('kaos-hitam', 'atasan', 'Kaos Hitam', 150, 1, { top: 'kaos', topColor: '#2a2438' }),
  I('singlet-merah', 'atasan', 'Singlet Merah', 200, 2, { top: 'singlet', topColor: '#ff3b3b' }),
  I('telanjang-dada', 'atasan', 'Bertelanjang Dada', 0, 5, { top: 'none' }),
  I('jersey-kuning', 'atasan', 'Jersey Kuning', 400, 6, { top: 'kaos', topColor: '#ffd23f' }),
  I('singlet-hijau', 'atasan', 'Singlet Hijau Kos', 350, 8, { top: 'singlet', topColor: '#2fd37a' }),
  I('silat-ungu', 'atasan', 'Seragam Silat Ungu', 600, 10, { top: 'silat', topColor: '#a23bff' }),
  I('silat-hitam', 'atasan', 'Seragam Silat Hitam', 900, 20, { top: 'silat', topColor: '#1f1a2e' }),
  I('jaket-kulit', 'atasan', 'Jaket Kulit Preman', 1200, 15, { top: 'jaket', topColor: '#3a2a1a' }),
  I('jaket-neon', 'atasan', 'Jaket Neon Pink', 1800, 25, { top: 'jaket', topColor: '#ff3fa4' }),
  I('jaket-emas', 'atasan', 'Jaket Emas Legenda', 0, 100, { top: 'jaket', topColor: '#ffcc33' }),

  // Celana
  I('celana-abu', 'celana', 'Celana Pendek Abu', 0, 1, { shorts: '#8a8399', trim: '#b9b2c9' }),
  I('celana-hitam', 'celana', 'Celana Hitam', 100, 1, { shorts: '#2a2438', trim: '#ff3b3b' }),
  I('celana-biru', 'celana', 'Celana Tinju Biru', 250, 3, { shorts: '#2f6bff', trim: '#ffd23f' }),
  I('celana-merah', 'celana', 'Celana Tinju Merah', 250, 3, { shorts: '#ff3b3b', trim: '#ffffff' }),
  I('celana-oranye', 'celana', 'Celana Oranye', 300, 7, { shorts: '#ff7a1a', trim: '#7a3cff' }),
  I('celana-loreng', 'celana', 'Celana Hijau Army', 500, 12, { shorts: '#4f6b2a', trim: '#c9b26b' }),
  I('celana-emas', 'celana', 'Celana Emas', 0, 50, { shorts: '#ffcc33', trim: '#1a1026' }),

  // Tangan
  I('perban-putih', 'tangan', 'Perban Putih', 0, 1, { hands: 'perban', handsColor: '#f4f1ff' }),
  I('tangan-kosong', 'tangan', 'Tangan Kosong', 0, 1, { hands: 'kosong', handsColor: '#2a2438' }),
  I('perban-merah', 'tangan', 'Perban Merah', 150, 2, { hands: 'perban', handsColor: '#ff3b3b' }),
  I('tinju-merah', 'tangan', 'Sarung Tinju Merah', 0, 5, { hands: 'tinju', handsColor: '#ff3b3b' }),
  I('tinju-biru', 'tangan', 'Sarung Tinju Biru', 400, 5, { hands: 'tinju', handsColor: '#2f6bff' }),
  I('tinju-hitam', 'tangan', 'Sarung Tinju Hitam', 600, 14, { hands: 'tinju', handsColor: '#2a2438' }),
  I('tinju-neon', 'tangan', 'Sarung Tinju Neon', 1000, 28, { hands: 'tinju', handsColor: '#7aff5a' }),
  I('tinju-emas', 'tangan', 'Sarung Tinju Emas', 0, 60, { hands: 'tinju', handsColor: '#ffcc33' }),

  // Kaki
  I('sandal-jepit', 'kaki', 'Sandal Jepit', 0, 1, { feet: 'sandal', feetColor: '#2f6bff' }),
  I('nyeker', 'kaki', 'Nyeker', 0, 1, { feet: 'nyeker' }),
  I('sepatu-putih', 'kaki', 'Sepatu Putih', 300, 3, { feet: 'sepatu', feetColor: '#ffffff' }),
  I('sepatu-merah', 'kaki', 'Sepatu Merah', 450, 9, { feet: 'sepatu', feetColor: '#ff3b3b' }),
  I('sepatu-pink', 'kaki', 'Sepatu Pink', 450, 9, { feet: 'sepatu', feetColor: '#ff3fa4' }),
  I('sepatu-emas', 'kaki', 'Sepatu Emas', 0, 80, { feet: 'sepatu', feetColor: '#ffcc33' }),

  // Rambut
  I('rambut-cepak', 'rambut', 'Cepak', 0, 1, { hair: 'cepak' }),
  I('rambut-botak', 'rambut', 'Botak Licin', 0, 1, { hair: 'botak' }),
  I('rambut-jabrik', 'rambut', 'Jabrik', 200, 2, { hair: 'spiky' }),
  I('rambut-kuncir', 'rambut', 'Kuncir', 300, 4, { hair: 'kuncir' }),
  I('rambut-mohawk', 'rambut', 'Mohawk', 500, 12, { hair: 'mohawk' }),
  I('rambut-mohawk-pink', 'rambut', 'Mohawk Pink', 900, 24, { hair: 'mohawk', hairColor: '#ff3fa4' }),
  I('rambut-pirang', 'rambut', 'Jabrik Pirang', 700, 18, { hair: 'spiky', hairColor: '#ffd23f' }),

  // Kepala
  I('kepala-kosong', 'kepala', 'Tanpa Aksesori', 0, 1, { head: 'none' }),
  I('ikat-merah', 'kepala', 'Ikat Kepala Merah', 200, 2, { head: 'ikat', headColor: '#ff3b3b' }),
  I('ikat-putih', 'kepala', 'Ikat Kepala Putih', 200, 4, { head: 'ikat', headColor: '#f4f1ff' }),
  I('bandana-pink', 'kepala', 'Bandana Pink', 300, 6, { head: 'bandana', headColor: '#ff3fa4' }),
  I('kupluk-hitam', 'kepala', 'Kupluk Hitam', 350, 11, { head: 'kupluk', headColor: '#2a2438' }),
  I('kupluk-oranye', 'kepala', 'Kupluk Oranye', 450, 16, { head: 'kupluk', headColor: '#ff7a1a' }),
  I('ikat-emas', 'kepala', 'Ikat Kepala Emas', 0, 40, { head: 'ikat', headColor: '#ffcc33' }),

  // Wajah
  I('wajah-polos', 'wajah', 'Polos', 0, 1, { face: 'none' }),
  I('kumis', 'wajah', 'Kumis Tebal', 250, 4, { face: 'kumis' }),
  I('jenggot', 'wajah', 'Jenggot', 400, 13, { face: 'jenggot' }),
  I('plester', 'wajah', 'Plester Luka', 0, 3, { face: 'plester' }),
  I('kacamata', 'wajah', 'Kacamata Hitam', 800, 21, { face: 'kacamata' }),

  // Tato
  I('tato-kosong', 'tato', 'Tanpa Tato', 0, 1, { tattoo: 'none' }),
  I('tato-bintang', 'tato', 'Tato Bintang', 500, 8, { tattoo: 'bintang' }),
  I('tato-mawar', 'tato', 'Tato Mawar', 700, 14, { tattoo: 'mawar' }),
  I('tato-tribal', 'tato', 'Tato Tribal', 900, 18, { tattoo: 'tribal' }),
  I('tato-ibu', 'tato', 'Tato "IBU"', 1500, 22, { tattoo: 'ibu' }),
  I('tato-naga', 'tato', 'Tato Naga', 2000, 30, { tattoo: 'naga' }),
  I('tato-legenda', 'tato', 'Tato Mahkota Legenda', 0, 70, { tattoo: 'mahkota' }),
];

// Hadiah papan skor Blackjack mingguan (tidak bisa dibeli; level 999 = tidak pernah jadi hadiah level)
const R = (id, slot, name, set) => ({ id, slot, name, price: 0, level: 999, reward: 'blackjack', set });
ITEMS.push(
  R('jaket-raja-meja', 'atasan', 'Jaket Raja Meja', { top: 'jaket', topColor: '#1f8a4a' }),
  R('ikat-raja-meja', 'kepala', 'Ikat Kepala Raja Meja', { head: 'ikat', headColor: '#1f8a4a' }),
  R('tinju-meja-hijau', 'tangan', 'Sarung Tinju Meja Hijau', { hands: 'tinju', handsColor: '#1f8a4a' }),
);
// Juara 1 dapat semua, juara 2 dua, juara 3 satu
export const BJ_PRIZES = { 1: ['jaket-raja-meja', 'ikat-raja-meja', 'tinju-meja-hijau'], 2: ['ikat-raja-meja', 'tinju-meja-hijau'], 3: ['tinju-meja-hijau'] };

export const itemById = (id) => ITEMS.find((i) => i.id === id);

export const DEFAULT_EQUIP = {
  atasan: 'kaos-putih', celana: 'celana-abu', tangan: 'perban-putih', kaki: 'sandal-jepit',
  rambut: 'rambut-cepak', kepala: 'kepala-kosong', wajah: 'wajah-polos', tato: 'tato-kosong',
};

// Item yang otomatis dimiliki sejak awal (gratis dan level 1)
export const STARTER_ITEMS = ITEMS.filter((i) => i.price === 0 && i.level <= 1).map((i) => i.id);

export const SKINS = ['#f3c9a0', '#e8a774', '#c98a5e', '#9c6340', '#6e4228'];
export const HAIR_COLORS = ['#1a0f0a', '#4a2a17'];

export function composeLook(profile) {
  const look = {
    skin: profile.skin, hairColor: HAIR_COLORS[0], build: profile.build,
    head: 'none', face: 'none', tattoo: 'none', accent: '#33e1ff',
  };
  for (const s of SLOTS) {
    const it = itemById(profile.equip[s.id]) || itemById(DEFAULT_EQUIP[s.id]);
    Object.assign(look, it.set);
  }
  return look;
}
