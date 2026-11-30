-- Skema database Underground Fight Night (Supabase / PostgreSQL).
-- Jalankan sekali di Supabase: Dashboard -> SQL Editor -> tempel file ini -> Run.

-- ---------- Profil pemain ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null unique check (name ~ '^[A-Z0-9 ._-]{1,14}$'),
  style text not null default 'tinju' check (style in ('tinju', 'silat', 'jalanan')),
  build text not null default 'normal' check (build in ('slim', 'normal', 'big')),
  look jsonb not null default '{}'::jsonb,
  level int not null default 1 check (level between 1 and 100),
  xp int not null default 0,
  coins int not null default 200,
  stats jsonb not null default '{}'::jsonb,
  owned jsonb not null default '[]'::jsonb,
  equip jsonb not null default '{}'::jsonb,
  record jsonb not null default '{}'::jsonb,
  rank int not null default 1000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Semua orang boleh melihat profil (nama, level, rank untuk papan peringkat)
drop policy if exists "profil terbuka dibaca" on public.profiles;
create policy "profil terbuka dibaca" on public.profiles for select using (true);

-- Pemain hanya boleh membuat & mengubah profilnya sendiri
drop policy if exists "buat profil sendiri" on public.profiles;
create policy "buat profil sendiri" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "ubah profil sendiri" on public.profiles;
create policy "ubah profil sendiri" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- Poin rank hanya boleh diubah server pertandingan (service role), bukan dari HP
create or replace function public.lindungi_rank() returns trigger language plpgsql as $$
begin
  if auth.role() is distinct from 'service_role' then
    if tg_op = 'INSERT' then new.rank := 1000;
    elsif new.rank is distinct from old.rank then new.rank := old.rank;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists lindungi_rank on public.profiles;
create trigger lindungi_rank before insert or update on public.profiles
  for each row execute function public.lindungi_rank();

-- ---------- Riwayat pertandingan Ranked online ----------
create table if not exists public.matches (
  id uuid primary key,
  p1 uuid references public.profiles (id) on delete set null,
  p2 uuid references public.profiles (id) on delete set null,
  winner int not null check (winner in (-1, 0, 1)),
  delta1 int not null default 0,
  delta2 int not null default 0,
  how text not null default 'selesai',
  created_at timestamptz not null default now()
);

alter table public.matches enable row level security;
drop policy if exists "riwayat dibaca" on public.matches;
create policy "riwayat dibaca" on public.matches for select using (true);
-- tidak ada policy insert/update: hanya server (service role) yang menulis

-- Dipanggil server setelah pertandingan selesai
create or replace function public.record_match(
  match_id uuid, p1 uuid, p2 uuid, winner int, delta1 int, delta2 int, how text
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into matches (id, p1, p2, winner, delta1, delta2, how)
  values (match_id, p1, p2, winner, delta1, delta2, how)
  on conflict (id) do nothing;
  if p1 is not null then update profiles set rank = greatest(0, rank + delta1) where id = p1; end if;
  if p2 is not null then update profiles set rank = greatest(0, rank + delta2) where id = p2; end if;
end $$;

revoke all on function public.record_match(uuid, uuid, uuid, int, int, int, text) from public, anon, authenticated;
grant execute on function public.record_match(uuid, uuid, uuid, int, int, int, text) to service_role;

-- ---------- Papan skor mingguan minigame ----------
create table if not exists public.weekly_scores (
  user_id uuid not null references public.profiles (id) on delete cascade,
  week text not null check (week ~ '^[0-9]{4}-W[0-9]{2}$'),
  game text not null check (game in ('combo', 'refleks', 'tali', 'blackjack')),
  score int not null check (score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, week, game)
);

alter table public.weekly_scores enable row level security;
drop policy if exists "skor dibaca" on public.weekly_scores;
create policy "skor dibaca" on public.weekly_scores for select using (true);
drop policy if exists "skor sendiri" on public.weekly_scores;
create policy "skor sendiri" on public.weekly_scores for insert with check (auth.uid() = user_id);
drop policy if exists "skor sendiri diubah" on public.weekly_scores;
create policy "skor sendiri diubah" on public.weekly_scores for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists weekly_scores_board on public.weekly_scores (week, game, score desc);
create index if not exists profiles_rank on public.profiles (rank desc);

-- ---------- Turnamen Fight Night ----------
-- Disalin dari server turnamen (Durable Object) saat turnamen selesai, untuk arsip & pencairan hadiah.
create table if not exists public.tournaments (
  id text primary key,                      -- tanggal, mis. '2026-12-01'
  status text not null check (status in ('open', 'running', 'done', 'cancelled')),
  fee int not null,
  prizes jsonb not null,
  players int not null default 0,
  bracket jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.tournament_entries (
  tournament_id text not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  payment_ref text,                         -- id transaksi dari payment gateway
  paid_at timestamptz,
  checked_in boolean not null default false,
  placement int,
  refund_status text check (refund_status in ('perlu dikembalikan', 'dikembalikan')),
  primary key (tournament_id, user_id)
);

-- Pencairan hadiah: tanpa KTP. Pemenang mengisi tujuan transfer; nama pemilik dicocokkan payment gateway.
-- Pajak hadiah ditanggung penyelenggara (pemenang menerima utuh).
create table if not exists public.payouts (
  tournament_id text not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  place int not null check (place between 1 and 3),
  amount int not null,
  tax_borne int not null default 0,         -- pajak yang dibayar penyelenggara
  payout_method text,                       -- DANA / OVO / GoPay / ShopeePay / Bank ...
  payout_account text,                      -- nomor HP / rekening
  payout_name text,                         -- nama pemilik akun
  status text not null default 'menunggu data pencairan'
    check (status in ('menunggu data pencairan', 'diproses', 'dibayar', 'gagal')),
  paid_at timestamptz,
  primary key (tournament_id, place)
);

alter table public.tournaments enable row level security;
alter table public.tournament_entries enable row level security;
alter table public.payouts enable row level security;
drop policy if exists "turnamen dibaca" on public.tournaments;
create policy "turnamen dibaca" on public.tournaments for select using (true);
drop policy if exists "pendaftaran sendiri dibaca" on public.tournament_entries;
create policy "pendaftaran sendiri dibaca" on public.tournament_entries for select using (auth.uid() = user_id);
drop policy if exists "hadiah sendiri dibaca" on public.payouts;
create policy "hadiah sendiri dibaca" on public.payouts for select using (auth.uid() = user_id);
-- tidak ada policy tulis: hanya server (service role) dan admin yang mengubah data uang
