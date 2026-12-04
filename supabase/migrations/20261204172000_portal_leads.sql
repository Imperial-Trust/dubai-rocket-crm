-- Property portal lead intake (Property Finder, Bayut, dubizzle): one row per enquiry
-- delivered by webhook (receive-portal-lead) or lead email (receive-email).
-- leads.source stays free text; portal leads use 'Property Finder', 'Bayut' and 'Dubizzle'.

-- 1. Deliveries. (portal, portal_lead_id) is claimed before anything else, so portal retries
--    and Resend retries never create a second lead or activity.
CREATE TABLE public.portal_lead_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portal text NOT NULL CHECK (portal IN ('property_finder', 'bayut', 'dubizzle')),
  portal_lead_id text NOT NULL CHECK (length(portal_lead_id) BETWEEN 1 AND 300),
  via text NOT NULL CHECK (via IN ('webhook', 'email')),
  received_at timestamptz NOT NULL DEFAULT now(),
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  listing_ref text,
  -- The delivery as received, for tuning the adapters. Cleared after 30 days (below).
  raw_payload jsonb,
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'created', 'matched', 'duplicate', 'ignored', 'failed')),
  error text,
  CONSTRAINT portal_lead_events_portal_lead_key UNIQUE (portal, portal_lead_id)
);

CREATE INDEX portal_lead_events_portal_received_idx ON public.portal_lead_events (portal, received_at DESC);
CREATE INDEX portal_lead_events_lead_idx ON public.portal_lead_events (lead_id, received_at DESC);

ALTER TABLE public.portal_lead_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.portal_lead_events TO authenticated;
GRANT ALL ON public.portal_lead_events TO service_role;

-- Admins and managers read; only the edge functions (service role) write.
CREATE POLICY "Admins and managers read portal lead events" ON public.portal_lead_events
  FOR SELECT TO authenticated
  USING (public.is_privileged(auth.uid()));

-- 2. The portal a lead first came from, and that portal's enquiry id (not unique: one
--    customer may enquire about several listings; deliveries are deduped above).
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS portal text CHECK (portal IN ('property_finder', 'bayut', 'dubizzle')),
  ADD COLUMN IF NOT EXISTS portal_lead_id text;

CREATE INDEX IF NOT EXISTS leads_portal_idx ON public.leads (portal) WHERE portal IS NOT NULL;

-- 3. Integration status: dubizzle joins property_finder and bayut. The intake functions
--    record the last successful delivery and the last error per portal.
ALTER TABLE public.integration_status DROP CONSTRAINT IF EXISTS integration_status_provider_check;
ALTER TABLE public.integration_status ADD CONSTRAINT integration_status_provider_check
  CHECK (provider IN ('meta', 'google_ads', 'property_finder', 'bayut', 'dubizzle', 'whatsapp', 'twilio', 'resend', 'openai'));

-- Managers see the portal rows too, on Settings > Integrations.
CREATE POLICY "Managers read portal integration status" ON public.integration_status
  FOR SELECT TO authenticated
  USING (provider IN ('property_finder', 'bayut', 'dubizzle') AND public.is_privileged(auth.uid()));

-- 4. Raw payloads hold customer details: keep them 30 days, then clear them (the row stays
--    for dedupe and the "last lead received" time).
CREATE OR REPLACE FUNCTION public.purge_portal_lead_payloads()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH cleared AS (
    UPDATE public.portal_lead_events
    SET raw_payload = NULL
    WHERE raw_payload IS NOT NULL AND received_at < now() - interval '30 days'
    RETURNING 1
  )
  SELECT count(*)::integer FROM cleared;
$$;

REVOKE ALL ON FUNCTION public.purge_portal_lead_payloads() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_portal_lead_payloads() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_portal_lead_payloads() TO service_role;

-- Daily at 03:17 UTC. Pure SQL, no secret needed, so it is scheduled here (when pg_cron is
-- installed) rather than per project like the HTTP jobs.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('purge-portal-lead-payloads', '17 3 * * *', 'SELECT public.purge_portal_lead_payloads()');
  END IF;
END;
$$;
