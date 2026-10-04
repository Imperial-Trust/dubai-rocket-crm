ALTER TABLE public.call_campaigns
  ADD COLUMN IF NOT EXISTS backend_error text,
  ADD COLUMN IF NOT EXISTS backend_error_at timestamptz,
  ADD COLUMN IF NOT EXISTS backend_checked_at timestamptz;