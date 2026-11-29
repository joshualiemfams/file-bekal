-- Bekal Sore: fitur Batalkan Lunas (khusus Owner).
-- Jalankan sekali di Supabase SQL Editor, setelah payment-and-edit-migration.sql.
-- Membatalkan lunas menghapus catatan di member_payments sehingga transaksi tanggal itu
-- terbuka lagi untuk dikoreksi dan tagihan muncul kembali. Setiap pembatalan dicatat.

BEGIN;

CREATE TABLE IF NOT EXISTS public.member_payment_cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL,
  business_date date NOT NULL,
  amount numeric,
  paid_at timestamptz,
  reason text,
  cancelled_by uuid DEFAULT auth.uid(),
  cancelled_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.member_payment_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_payment_cancellations FROM anon, authenticated;
GRANT SELECT ON TABLE public.member_payment_cancellations TO authenticated;

DROP POLICY IF EXISTS "owner reads payment cancellations" ON public.member_payment_cancellations;
CREATE POLICY "owner reads payment cancellations"
  ON public.member_payment_cancellations FOR SELECT TO authenticated
  USING (public.current_app_role() = 'owner');

CREATE OR REPLACE FUNCTION public.cancel_member_payment(
  p_member_id uuid,
  p_business_date date,
  p_reason text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amount numeric;
  v_paid_at timestamptz;
BEGIN
  IF public.current_app_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Akses ditolak. Hanya Owner yang dapat membatalkan status lunas.';
  END IF;

  DELETE FROM public.member_payments
  WHERE member_id = p_member_id AND business_date = p_business_date
  RETURNING amount, paid_at INTO v_amount, v_paid_at;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catatan lunas untuk member dan tanggal ini tidak ditemukan.';
  END IF;

  INSERT INTO public.member_payment_cancellations (member_id, business_date, amount, paid_at, reason)
  VALUES (p_member_id, p_business_date, v_amount, v_paid_at, NULLIF(trim(p_reason), ''));

  RETURN v_amount;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_member_payment(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_member_payment(uuid, date, text) TO authenticated;

COMMIT;
