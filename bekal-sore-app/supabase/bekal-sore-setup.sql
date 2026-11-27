-- Bekal Sore: jalankan di project Supabase KHUSUS Bekal Sore (bukan project Bekal Pagi)
-- setelah skema dasar dan seluruh migrasi Bekal Pagi dijalankan.

-- 1. Hanya satu cabang aktif: Jempong.
insert into public.branches (name, active)
select 'Jempong', true
where not exists (select 1 from public.branches where name = 'Jempong');

update public.branches set active = (name = 'Jempong');

-- 2. Data member dimulai kosong. Hapus member/menu contoh bila ada
--    (hanya aman dijalankan pada project baru yang belum memiliki transaksi).
-- delete from public.menus;
-- delete from public.members;
