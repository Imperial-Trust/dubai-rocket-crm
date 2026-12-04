-- Last known health of each external provider, written by a health-check job (service role).
-- Admins read it on Settings > Integrations. Nobody writes it from the app.

CREATE TABLE public.integration_status (
  provider text PRIMARY KEY
    CHECK (provider IN ('meta', 'google_ads', 'property_finder', 'bayut', 'whatsapp', 'twilio', 'resend', 'openai')),
  ok boolean,
  last_success_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  checked_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.integration_status TO authenticated;
GRANT ALL ON public.integration_status TO service_role;
ALTER TABLE public.integration_status ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read integration status" ON public.integration_status
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
