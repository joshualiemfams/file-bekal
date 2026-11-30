# Tarung Online 🥊

Tarung Online: game fighting PvP kartun 2D dengan turnamen terjadwal **Fight Night**. Dibangun dengan HTML5 Canvas dan JavaScript murni, **tanpa dependensi**.

> Status: **Tahap 1.5: core game, mode lawan bot, latihan, level 1-100, stats, kosmetik, dan misi harian.** Belum ada fitur online, akun, atau pembayaran. Progres disimpan di browser (localStorage).

## Cara menjalankan

```bash
cd tarung-online
npm start          # atau: node server.js
# buka http://localhost:8080
```

Butuh Node.js 18+. File tidak bisa dibuka langsung dengan klik ganda (`file://`) karena memakai ES module, jadi harus lewat server.

Tes simulasi engine (bot vs bot, semua kombinasi petarung dan level):

```bash
npm test
```

## Alur pemain

1. **Buat jagoan**: nama, gaya bertarung (Tinju / Silat / Jalanan), warna kulit, dan postur. Semua mulai dengan tampilan polos (kaos putih, celana abu, sandal jepit) dan stats yang sama.
2. **Latihan lewat minigame** untuk mendapat XP dan koin. Tiga sesi pertama setiap hari dapat XP x2.
   - *Combo Kilat* (30 detik): tekan pukul/tendang/tahan tepat saat ikon masuk lingkaran.
   - *Refleks Tangkis* (30 detik, 3 nyawa): tahan, hindar, atau lompat sesuai aba-aba; ada tipuan.
   - *Lompat Tali* (30 detik, 3 nyawa): lompat saat tali lewat bawah; tempo makin cepat.
   - Skor terbaik masuk **papan skor mingguan** per minigame (reset Senin 00.00 WIB, juara minggu lalu tetap tercatat).
3. **Tarung** melawan NPC (Bang Jago, Mbak Kilat, Raja Kos). Level lawan mengikuti levelmu: Mudah (-3), Sedang (sama), Sulit (+5).
4. **Naik level (maksimal 100)**: setiap level dapat 2 poin stats dan bonus koin. Beberapa level memberi kosmetik hadiah.
5. **Bagi poin stats**: Tenaga, Darah, Kecepatan, Jurus. Maksimal 60 poin per stats, jadi pemain harus memilih fokus. Poin bisa diatur ulang dengan 300 koin.
6. **Lemari**: beli dan pakai kosmetik (baju, celana, tangan, kaki, rambut, kepala, wajah, tato). Kosmetik hanya mengubah tampilan.
7. **Misi harian**: 3 misi acak setiap hari, hadiah XP dan koin.

| Gaya | Ciri | Jurus (butuh meter 50%) |
|---|---|---|
| Tinju | Pukulan cepat | **Uppercut Gang**: naik ke atas, kebal di awal, anti-udara |
| Silat | Tendangan panjang | **Tendangan Kilat**: tendangan terbang melesat jauh |
| Jalanan | Lambat tapi berat | **Tabrakan Kos**: seruduk bahu, kebal terpental (armor) |

Angka keseimbangan (dari `npm test`): satu sesi latihan tidak cukup untuk naik level; level 10 sekitar 38 kemenangan; level 100 kira-kira setahun bermain rutin.

**Blackjack arcade**: melawan bandar dengan chip virtual gratis (isi ulang sampai 1.000 per hari). Chip tidak bisa dibeli, ditukar ke koin/uang, atau dikirim ke pemain lain. Ada papan skor mingguan (untung bersih tertinggi) dengan hadiah kosmetik Raja Meja untuk 3 teratas. Sengaja **tidak** ada turnamen berbayar/berhadiah uang untuk blackjack karena hasilnya ditentukan keberuntungan kartu (masuk kategori judi).

**Mode Tarung**: *Ranked* (stats disamakan, murni skill, memberi poin rank) dan *Bebas* (stats ikut dihitung). Divisi: Anak Gang → Jagoan Pasar (1100) → Preman Terminal (1250) → Raja Wilayah (1450) → Legenda Bawah Tanah (1700). Lawan bot hanya bisa membawa sampai 1449; dua divisi teratas hanya lewat Ranked online.

## Kontrol

**Keyboard (vs Bot)**

| Aksi | Tombol |
|---|---|
| Gerak | A / D atau ← / → |
| Lompat | W atau ↑ |
| Tahan (block) | S atau ↓ |
| Pukul | J |
| Tendang | K |
| Jurus | L |
| Hindar (dash, sebentar kebal) | Spasi |
| Jeda | Esc / P |

**HP (prioritas: portrait)**: arena di atas, panel tombol di bawah (◀ ▶ ▲ TAHAN, PUKUL, TENDANG, JURUS, HINDAR). Kamera mengikuti petarung dan zoom out saat mereka berjauhan. Landscape tetap didukung.

## Mekanik

- 2 ronde menang dari maksimal 5 ronde, 60 detik per ronde. Kalau waktu habis, pemenangnya yang sisa darahnya (dalam persen) lebih banyak.
- **Combo**: pukulan yang kena bisa langsung disambung tendangan atau jurus. Damage combo berkurang bertahap.
- **Block** di darat menahan serangan dari depan (tetap kena sedikit *chip damage*).
- **Meter jurus** terisi saat menyerang dan saat terkena pukulan.
- Hit-stop, screen shake, slow-motion saat K.O., efek teks komik, dan penonton yang makin heboh.

## Struktur kode

```
js/engine.js    Logika pertarungan murni (tanpa DOM), deterministik per frame
js/fighters.js  Gaya bertarung (frame data jurus) & petarung NPC
js/progress.js  XP, level, stats, hadiah, misi harian, simpan progres
js/cosmetics.js Katalog kosmetik & penyusun tampilan
js/ai.js        Bot lawan (3 level), hanya membaca state seperti pemain
js/render.js    Gambar kartun: petarung, arena, efek, HUD
js/input.js     Keyboard + kontrol sentuh
js/audio.js     Efek suara sintetis (WebAudio)
js/main.js      Markas (menu), tarung, minigame, kamera & tata letak portrait
js/minigames.js Tiga minigame latihan
js/leaderboard.js Papan skor mingguan (penyimpanan bersama di claude.ai, lokal di tempat lain)
js/rank.js      Poin rank (Elo) & divisi
js/netcode.js   Format data online (dipakai HP dan server)
js/config.js    Alamat server online
js/tournament.js Jadwal, bracket, juara & hadiah Fight Night
js/blackjack.js Blackjack arcade (chip virtual gratis)
server.js       Server statis kecil untuk menjalankan game di komputer
server/         Server online: Cloudflare Worker + Durable Objects (matchmaking & pertandingan), skema Supabase
test/sim.mjs    Tes engine, latihan, dan progres
```

`engine.js` sengaja dipisah dari tampilan supaya di tahap berikutnya bisa dijalankan di **server** sebagai penentu hasil pertandingan. Klien hanya mengirim input, sehingga sulit dicurangi.

## Rencana tahap berikutnya

1. ✅ **Core game**: 3 gaya bertarung, arena jalanan, mode lawan bot
1.5 ✅ **Progres**: latihan, level 1-100, stats, kosmetik, misi harian
2. 🔶 **PvP online**: matchmaking & pertandingan Ranked di server sudah jalan (uji lokal). Belum: login Google, deploy. Lihat `SETUP-ONLINE.md`.
3. 🔶 **Fight Night**: dua kelas, HTM Rp15rb. Kecil (tiap 2 hari, 16 slot, hadiah Rp60rb/30rb/15rb) dan Besar (tiap Sabtu, 32 slot, hadiah Rp100rb/80rb/50rb). Pendaftaran, check-in, bracket, WO, perebutan juara 3, bayar QRIS sudah jalan (uji lokal). Belum: akun Midtrans, login, deploy.
4. 🔶 **Pembayaran HTM & pencairan hadiah**: QRIS Midtrans + webhook terpasang (uji dengan Midtrans tiruan); hadiah ke e-wallet/rekening tanpa KTP, dikirim manual lewat endpoint admin. Belum: akun Midtrans Anda.
5. ⬜ **Siaran final live & Hall of Fame**

Catatan untuk tahap 4: turnamen berbayar harus memakai **hadiah tetap yang diumumkan di awal**, tanpa duel uang 1v1 dan tanpa taruhan penonton. Konsultasikan dengan konsultan hukum sebelum diluncurkan.
