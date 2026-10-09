CREATE TABLE public.inbound_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_sid text UNIQUE NOT NULL,
  from_number text NOT NULL,
  from_normalized text,
  contact_id uuid,
  campaign_id uuid,
  contact_name text,
  status text NOT NULL DEFAULT 'ringing',
  duration_seconds integer,
  recording_url text,
  handled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.inbound_calls TO authenticated;
GRANT ALL ON public.inbound_calls TO service_role;
ALTER TABLE public.inbound_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins managers view callbacks" ON public.inbound_calls FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR (campaign_id IS NOT NULL AND public.can_manage_campaign(campaign_id, auth.uid())));
CREATE POLICY "Admins managers update callbacks" ON public.inbound_calls FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR (campaign_id IS NOT NULL AND public.can_manage_campaign(campaign_id, auth.uid())));
CREATE INDEX inbound_calls_created_idx ON public.inbound_calls (created_at DESC);