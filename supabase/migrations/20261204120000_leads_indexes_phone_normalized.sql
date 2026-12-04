-- Indexes for the lead list, lead profile and inbound phone matching.

-- 1. Hot lead filters and sorts.
CREATE INDEX IF NOT EXISTS leads_assigned_to_idx ON public.leads (assigned_to);
CREATE INDEX IF NOT EXISTS leads_created_at_idx ON public.leads (created_at DESC);
CREATE INDEX IF NOT EXISTS leads_status_idx ON public.leads (status);
CREATE INDEX IF NOT EXISTS activities_lead_id_created_at_idx ON public.activities (lead_id, created_at DESC);

-- 2. Phone in one comparable form: digits only, a leading "00" dropped, with a leading "+".
--    NULL when the phone has no digits (e.g. an email-only lead stored with phone = '').
--    Mirrors normalizePhone() in supabase/functions/_shared/leads-phone.ts.
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS phone_normalized text
  GENERATED ALWAYS AS (
    '+' || NULLIF(regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^00', ''), '')
  ) STORED;

CREATE INDEX IF NOT EXISTS leads_phone_normalized_idx ON public.leads (phone_normalized);
