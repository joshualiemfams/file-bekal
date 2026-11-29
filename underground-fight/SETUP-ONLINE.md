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

## Yang belum dibuat

- Tombol **Masuk dengan Google** di game dan sinkron profil ke Supabase. Sampai itu ada, semua pemain online berstatus **tamu**: poin rank disimpan di HP masing-masing.
- Papan peringkat rank global dan papan skor minigame di Supabase (tabelnya sudah ada di skema).
- Prediksi gerakan sisi HP untuk koneksi dengan ping tinggi (sekarang HP menampilkan keadaan dari server apa adanya).
