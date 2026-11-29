-- Bekal Pagi: BAYAR SEMUA tidak lagi melunasi tanggal hari ini.
-- Jalankan sekali di Supabase SQL Editor (project Bekal Pagi).
--
-- Cara kerja: trigger di tabel member_payments diam-diam melewati baris
-- dengan tanggal hari ini atau setelahnya (zona waktu Lombok / WITA).
-- Karena dipasang di database, ini berlaku untuk versi aplikasi mana pun
-- yang memanggil BAYAR SEMUA, tanpa perlu deploy ulang aplikasi.
-- Tagihan hari ini baru bisa dilunasi mulai besok, setelah retur hari ini diinput.

BEGIN;

CREATE OR REPLACE FUNCTION public.skip_payment_for_today()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.business_date >= (now() AT TIME ZONE 'Asia/Makassar')::date THEN
    RETURN NULL; -- lewati: hari ini belum selesai, retur mungkin belum diinput
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS skip_payment_for_today ON public.member_payments;
CREATE TRIGGER skip_payment_for_today
  BEFORE INSERT ON public.member_payments
  FOR EACH ROW EXECUTE FUNCTION public.skip_payment_for_today();

COMMIT;

-- Untuk mematikan aturan ini:
-- DROP TRIGGER IF EXISTS skip_payment_for_today ON public.member_payments;
