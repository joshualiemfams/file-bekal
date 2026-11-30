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
cd tarung-online/server
npm install
npm run dev            # server di ws://localhost:8787

# terminal lain
cd tarung-online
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
   cd tarung-online/server
   npx wrangler login
   ```
3. Isi `wrangler.toml` bagian `[vars]`:
   - `SUPABASE_URL` dan `SUPABASE_ANON_KEY` dari langkah 1
   - `ALLOWED_ORIGINS` = alamat web game, mis. `https://tarung-online.pages.dev`
4. Simpan kunci rahasia (tidak masuk file):
   ```bash
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   ```
5. Deploy server: `npm run deploy`. Catat alamatnya, mis. `https://tarung-online.namaanda.workers.dev`.

## 3. Web game

1. Isi `DEFAULT_SERVER` di `js/config.js` dengan alamat server tadi, diawali `wss://`.
2. Upload folder `tarung-online` (tanpa folder `server`) ke **Cloudflare Pages** atau hosting statis lain.

## Halaman info & legal

`info.html` berisi Tentang, Harga & Hadiah, Syarat & Ketentuan (termasuk klausul perubahan ketentuan), Kebijakan Pengembalian Dana, Kebijakan Privasi, dan Kontak. Halaman ini dibutuhkan saat review payment gateway. **Bila angka di `CLASSES` (`js/tournament.js`) diubah, perbarui juga tabel harga di `info.html`.**

## Fight Night (turnamen berhadiah)

Dua kelas, diatur di `js/tournament.js` (`CLASSES`):

| | Kecil | Besar |
|---|---|---|
| Jadwal | Setiap 2 hari 20.00 WIB (mulai Selasa 1 Des 2026) | Setiap Sabtu 21.00 WIB (mulai 5 Des 2026) |
| HTM / slot / minimal | Rp15.000 / 16 / 8 | Rp15.000 / 32 / 18 |
| Hadiah | Rp60.000 / Rp30.000 / Rp15.000 | Rp100.000 / Rp80.000 / Rp50.000 |
| Titik impas | 7 peserta | 16 peserta |
| Sisa (belum biaya QRIS) | 8 peserta Rp15.000 · 10 peserta Rp45.000 · 16 peserta Rp135.000 | 18 peserta Rp40.000 · 32 peserta Rp250.000 |

Pertandingan turnamen lebih panjang dari Ranked biasa: **best of 5 (menang 3 ronde), 90 detik per ronde, darah +30%** (`TOURNAMENT_FORMAT` di `js/engine.js`). Perkiraan durasi turnamen: Kecil (16 slot) sekitar 15–25 menit, Besar (32 slot) sekitar 20–30 menit.

Id turnamen = `<kelas>-<tanggal>`, mis. `kecil-2026-12-01`. API memakai `?class=kecil|besar`; admin memakai `?id=kecil-2026-12-01`.

- Alur: daftar (24 jam sebelum mulai) → bayar → check-in (15 menit terakhir) → bracket otomatis berdasarkan poin rank →
  peserta dipanggil ke arena → final + perebutan juara 3 → pemenang mengisi e-wallet/rekening → hadiah dikirim.
- **Bot pengganti**: peserta yang sudah bayar tapi tidak check-in tetap masuk bagan dan dimainkan bot; peserta yang tidak masuk arena
  dalam 2 menit saat dipanggil juga diganti bot sampai turnamen selesai. Level bot diatur `BOT_LEVEL` di `js/tournament.js` (sekarang `sulit`).
  Hadiah posisi juara yang diraih bot **tidak dibayarkan** (status `tidak dibayarkan (bot)`), tercantum di S&K `info.html`.
  Minimal peserta tetap dihitung dari yang check-in (manusia).
- **Penonton**: siapa pun bisa menonton pertandingan turnamen yang sedang berlangsung lewat tombol Tonton di bagan
  (`/match/<id>?watch=1`, maksimal 300 penonton per pertandingan, hanya menerima siaran, tombol dari penonton diabaikan).
- Kurang dari minimal peserta yang check-in: turnamen batal, semua HTM tercatat untuk dikembalikan.
- Uji coba lokal: `server/.dev.vars` berisi `TOURNAMENT_DEV=1` dan `TOURNAMENT_DEV_FREE=1` (tamu boleh daftar, HTM dianggap lunas, minimal 2 peserta, WO 5 detik).
  Mulai manual: `curl -X POST 'localhost:8787/tournament/dev/start?class=kecil' -d '{}'`. Tes otomatis: `node test/tournament.test.mjs` (kelas Besar, 8 pemain) atau `TCLASS=kecil N=10 node test/tournament.test.mjs`.
  **Jangan aktifkan `TOURNAMENT_DEV` di server produksi.**

### Pembayaran HTM: Midtrans (QRIS) — sudah terpasang di kode

Alur: pemain daftar → server membuat transaksi QRIS Rp15.000 (berlaku 15 menit) → pemain scan dari aplikasi apa pun →
Midtrans mengirim notifikasi ke `https://<server>/payments/midtrans` → server mengecek tanda tangan (SHA-512 + Server Key) dan nominal →
pemain berstatus lunas dan bisa check-in. Tidak dibayar sampai batas waktu: slot dilepas.

Langkah Anda:
1. Daftar di https://midtrans.com. Saat ditanya jenis usaha, jelaskan apa adanya: *turnamen game/esports berbayar dengan hadiah tetap, berbasis skill, tanpa taruhan*.
   **Tanyakan tertulis ke Midtrans bahwa model ini diterima** sebelum go-live, dan minta aktivasi **QRIS**.
2. Ambil **Server Key sandbox** (Dashboard → Settings → Access Keys), simpan sebagai rahasia server:
   `npx wrangler secret put MIDTRANS_SERVER_KEY` (jangan dikirim lewat chat atau ditulis di file).
   Bila di halaman Access Keys ada **Signature Secret Key**, simpan juga: `npx wrangler secret put MIDTRANS_SIGNATURE_KEY` (dipakai untuk memverifikasi notifikasi pembayaran).
3. Isi **Payment Notification URL** di Dashboard Midtrans: `https://<alamat-server>/payments/midtrans`.
4. Uji di sandbox (simulator pembayaran Midtrans). Kalau sudah lancar: ganti ke Server Key produksi dan set `MIDTRANS_PRODUCTION = "1"` di `wrangler.toml`.
5. Buat token admin: `npx wrangler secret put ADMIN_TOKEN` (kata sandi panjang acak).

Admin (hadiah & refund dikirim manual dari m-banking/e-wallet, lalu ditandai):
```bash
# lihat peserta, data pencairan pemenang, dan daftar refund
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://<server>/admin/tournament?id=kecil-2026-12-01
# tandai hadiah juara 1 sudah dikirim
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"kind":"payout","place":1}' https://<server>/admin/mark?id=kecil-2026-12-01
# tandai refund sudah dikembalikan
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"kind":"refund","entryId":"..."}' https://<server>/admin/mark?id=kecil-2026-12-01
```

Uji lokal pembayaran (Midtrans tiruan): jalankan `node test/mock-midtrans.mjs`, isi `.dev.vars` dengan
`TOURNAMENT_DEV=1`, `MIDTRANS_SERVER_KEY=uji-kunci-server`, `MIDTRANS_API_BASE=http://localhost:8790`, `ADMIN_TOKEN=uji-token-admin-panjang`
(tanpa `TOURNAMENT_DEV_FREE`), lalu `npm run dev` dan `node test/payments.test.mjs`.

### Sebelum Fight Night berhadiah uang dijalankan

1. **Persetujuan Midtrans** untuk model turnamen berbayar (lihat di atas).
2. **Akun wajib login** (Google) untuk ikut turnamen berhadiah. Server sudah menolak tamu di mode produksi.
3. **Tanpa KTP**: usia 18+ lewat pernyataan saat daftar. Pemenang mengisi e-wallet/rekening; gunakan fitur pengecekan nama pemilik rekening
   dari payment gateway (disbursement) sebelum transfer. Pajak hadiah ditanggung penyelenggara: tanyakan cara pelaporannya ke konsultan pajak.
   Untuk mencegah akun ganda/joki: verifikasi nomor HP (OTP), satu nomor satu akun (dibuat bersama fitur login).
4. **Legalitas**: daftar PSE di Komdigi dan konsultasikan format turnamen berbayar ke konsultan hukum sebelum peluncuran.
5. Tetap tanpa taruhan penonton, tanpa duel uang 1v1, hadiah tetap (bukan persentase dari uang masuk).

## Yang belum dibuat

- Tombol **Masuk dengan Google** di game dan sinkron profil ke Supabase. Sampai itu ada, semua pemain online berstatus **tamu**: poin rank disimpan di HP masing-masing.
- Papan peringkat rank global dan papan skor minigame di Supabase (tabelnya sudah ada di skema).
- Pengembalian HTM otomatis lewat API dan tampilan admin (sekarang lewat `curl`, hadiah & refund dikirim manual).
- Menyalin hasil turnamen dari server ke tabel Supabase `tournaments`/`payouts`.
- Prediksi gerakan sisi HP untuk koneksi dengan ping tinggi (sekarang HP menampilkan keadaan dari server apa adanya).
