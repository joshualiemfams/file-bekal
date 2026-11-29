# Memasang mode online (Supabase + Cloudflare)

Panduan ini untuk saat game siap dirilis. Selama masih uji coba, semuanya bisa dijalankan di komputer sendiri (bagian **Uji coba lokal**).

## Gambaran

```
HP pemain ──WebSocket──► Cloudflare Worker
                          ├─ Lobby (Durable Object): antrian & pencarian lawan berdasarkan poin rank
                          └─ MatchRoom (Durable Object): menjalankan js/engine.js, menentukan hasil
                                   │
                                   ▼
                          Supabase: akun, profil, poin rank, riwayat, papan skor
```

- HP hanya mengirim tombol yang ditekan. Server menjalankan pertarungan dan mengirim keadaan 60x per detik, jadi hasil tidak bisa dicurangi dari HP.
- Mode online = **Ranked**: stats semua pemain disamakan.
- Lawan dicari dari poin rank yang mirip (selisih awal 100, melebar 50 setiap detik menunggu, maksimal 600).
- Pemain yang terputus lebih dari 10 detik dinyatakan kalah.

## Uji coba lokal (tanpa akun apa pun)

```bash
cd underground-fight/server
npm install
npm run dev            # server di ws://localhost:8787

# terminal lain
cd underground-fight
npm start              # game di http://localhost:8080
```

Buka `http://localhost:8080/?server=ws://localhost:8787` di dua tab/HP (satu jaringan, ganti `localhost` dengan IP komputer), pilih mode Ranked, lalu tekan **Cari Lawan Online** di keduanya.

Tes otomatis dua pemain bot: `cd server && npm test` (server lokal harus sedang berjalan).

## 1. Supabase

1. Buat proyek di https://supabase.com (pilih region **Southeast Asia (Singapore)**).
2. Buka **SQL Editor**, tempel isi `server/supabase/schema.sql`, lalu **Run**.
3. Buka **Project Settings → API**, catat:
   - `Project URL`
   - `anon public` key (boleh ada di aplikasi)
   - `service_role` key (**rahasia**, hanya untuk server; jangan dimasukkan ke kode atau chat)
4. Login Google: **Authentication → Providers → Google**, ikuti petunjuknya (butuh Client ID dari Google Cloud Console).

## 2. Cloudflare

1. Buat akun di https://dash.cloudflare.com. Durable Objects tersedia di paket gratis (dengan penyimpanan SQLite); untuk trafik besar pertimbangkan paket Workers Paid.
2. Di komputer:
   ```bash
   cd underground-fight/server
   npx wrangler login
   ```
3. Isi `wrangler.toml` bagian `[vars]`:
   - `SUPABASE_URL` dan `SUPABASE_ANON_KEY` dari langkah 1
   - `ALLOWED_ORIGINS` = alamat web game, mis. `https://underground-fight.pages.dev`
4. Simpan kunci rahasia (tidak masuk file):
   ```bash
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   ```
5. Deploy server: `npm run deploy`. Catat alamatnya, mis. `https://underground-fight.namaanda.workers.dev`.

## 3. Web game

1. Isi `DEFAULT_SERVER` di `js/config.js` dengan alamat server tadi, diawali `wss://`.
2. Upload folder `underground-fight` (tanpa folder `server`) ke **Cloudflare Pages** atau hosting statis lain.

## Fight Night (turnamen berhadiah)

- Jadwal: setiap 2 hari pukul 20.00 WIB (mulai Selasa 1 Desember 2026), atur di `js/tournament.js` (`TOURNEY`).
- HTM Rp15.000, 32 slot, hadiah tetap Rp200.000 / Rp100.000 / Rp50.000, minimal 28 peserta.
  Titik impas 24 peserta (belum termasuk biaya payment gateway); 32 peserta = sisa Rp130.000 per turnamen.
- Alur: daftar (24 jam sebelum mulai) → bayar → check-in (15 menit terakhir) → bracket otomatis berdasarkan poin rank →
  peserta dipanggil ke arena → tidak hadir 2 menit = WO → final + perebutan juara 3 → pemenang mengisi e-wallet/rekening → hadiah dikirim.
- Kurang dari 28 peserta yang check-in: turnamen batal, semua HTM tercatat untuk dikembalikan.
- Uji coba lokal: `server/.dev.vars` berisi `TOURNAMENT_DEV=1` (tamu boleh daftar, HTM dianggap lunas, minimal 2 peserta, WO 5 detik).
  Mulai manual: `curl -X POST localhost:8787/tournament/dev/start -d '{}'`. Tes otomatis 8 pemain: `node test/tournament.test.mjs`.
  **Jangan aktifkan `TOURNAMENT_DEV` di server produksi.**

### Sebelum Fight Night berhadiah uang dijalankan

1. **Payment gateway** (Midtrans/Xendit/Tripay dll.): daftar sebagai usaha **turnamen esports/event**, jelaskan modelnya apa adanya.
   Yang perlu dibuat: tombol bayar (QRIS/VA/e-wallet) saat daftar, dan webhook dari payment gateway yang menandai HTM lunas.
2. **Akun wajib login** (Google) untuk ikut turnamen berhadiah. Server sudah menolak tamu di mode produksi.
3. **Tanpa KTP**: usia 18+ lewat pernyataan saat daftar. Pemenang mengisi e-wallet/rekening; gunakan fitur pengecekan nama pemilik rekening
   dari payment gateway (disbursement) sebelum transfer. Pajak hadiah ditanggung penyelenggara: tanyakan cara pelaporannya ke konsultan pajak.
   Untuk mencegah akun ganda/joki: verifikasi nomor HP (OTP), satu nomor satu akun (dibuat bersama fitur login).
4. **Legalitas**: daftar PSE di Komdigi dan konsultasikan format turnamen berbayar ke konsultan hukum sebelum peluncuran.
5. Tetap tanpa taruhan penonton, tanpa duel uang 1v1, hadiah tetap (bukan persentase dari uang masuk).

## Yang belum dibuat

- Tombol **Masuk dengan Google** di game dan sinkron profil ke Supabase. Sampai itu ada, semua pemain online berstatus **tamu**: poin rank disimpan di HP masing-masing.
- Papan peringkat rank global dan papan skor minigame di Supabase (tabelnya sudah ada di skema).
- Pembayaran HTM (payment gateway + webhook), pengembalian HTM otomatis, dan panel admin untuk mencairkan hadiah (data tujuan transfer sudah dikumpulkan server).
- Menyalin hasil turnamen dari server ke tabel Supabase `tournaments`/`payouts`.
- Prediksi gerakan sisi HP untuk koneksi dengan ping tinggi (sekarang HP menampilkan keadaan dari server apa adanya).
