# Underground Fight Night 🥊

Game fighting PvP kartun 2D bertema pertarungan underground. Dibangun dengan HTML5 Canvas dan JavaScript murni, **tanpa dependensi**.

> Status: **Tahap 1 (core game + mode lawan bot)**. Belum ada fitur online, akun, atau pembayaran.

## Cara menjalankan

```bash
cd underground-fight
npm start          # atau: node server.js
# buka http://localhost:8080
```

Butuh Node.js 18+. File tidak bisa dibuka langsung dengan klik ganda (`file://`) karena memakai ES module, jadi harus lewat server.

Tes simulasi engine (bot vs bot, semua kombinasi petarung dan level):

```bash
npm test
```

## Petarung

| Petarung | Gaya | Jurus (butuh meter 50%) |
|---|---|---|
| **Bang Jago**, Petinju Gang Senggol | Seimbang, pukulan cepat | **Uppercut Gang**: naik ke atas, kebal di awal, anti-udara |
| **Mbak Kilat**, Pesilat Kilat Pasar Malam | Cepat, tendangan panjang, darah tipis | **Tendangan Kilat**: tendangan terbang melesat jauh |
| **Raja Kos**, Penguasa Kos Gang Buntu | Lambat, berat, darah tebal | **Tabrakan Kos**: seruduk bahu, kebal terpental (armor) |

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

**VS Teman (1 keyboard)**: P1 memakai WASD + F/G/H + Shift kiri, P2 memakai panah + `,` `.` `/` + Shift kanan.

**HP**: tombol sentuh muncul otomatis. Mainkan dalam mode landscape.

## Mekanik

- 2 ronde menang dari maksimal 5 ronde, 60 detik per ronde. Kalau waktu habis, pemenangnya yang sisa darahnya (dalam persen) lebih banyak.
- **Combo**: pukulan yang kena bisa langsung disambung tendangan atau jurus. Damage combo berkurang bertahap.
- **Block** di darat menahan serangan dari depan (tetap kena sedikit *chip damage*).
- **Meter jurus** terisi saat menyerang dan saat terkena pukulan.
- Hit-stop, screen shake, slow-motion saat K.O., efek teks komik, dan penonton yang makin heboh.

## Struktur kode

```
js/engine.js    Logika pertarungan murni (tanpa DOM), deterministik per frame
js/fighters.js  Data petarung & frame data jurus
js/ai.js        Bot lawan (3 level), hanya membaca state seperti pemain
js/render.js    Gambar kartun: petarung, arena, efek, HUD
js/input.js     Keyboard + kontrol sentuh
js/audio.js     Efek suara sintetis (WebAudio)
js/main.js      Scene: judul, pilih petarung, tarung, hasil
server.js       Server statis kecil (calon server multiplayer)
test/sim.mjs    Simulasi bot vs bot
```

`engine.js` sengaja dipisah dari tampilan supaya di tahap berikutnya bisa dijalankan di **server** sebagai penentu hasil pertandingan. Klien hanya mengirim input, sehingga sulit dicurangi.

## Rencana tahap berikutnya

1. ✅ **Core game**: 3 petarung, arena underground, mode lawan bot
2. ⬜ **PvP online**: matchmaking 1v1 lewat WebSocket, simulasi di server, mode ranked gratis
3. ⬜ **Sistem turnamen**: pendaftaran, bracket otomatis, check-in, replay, anti-cheat
4. ⬜ **Pembayaran HTM & pencairan hadiah**: payment gateway resmi, KYC, batas usia 18+
5. ⬜ **Siaran final live & Hall of Fame**

Catatan untuk tahap 4: turnamen berbayar harus memakai **hadiah tetap yang diumumkan di awal**, tanpa duel uang 1v1 dan tanpa taruhan penonton. Konsultasikan dengan konsultan hukum sebelum diluncurkan.
