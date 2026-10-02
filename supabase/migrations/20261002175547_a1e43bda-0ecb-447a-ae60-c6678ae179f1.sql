CREATE TABLE public.call_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  purpose text NOT NULL DEFAULT 'find_property',
  purpose_custom text,
  brief jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft',
  concurrency integer NOT NULL DEFAULT 1,
  wait_seconds integer NOT NULL DEFAULT 60,
  wrapup_seconds integer NOT NULL DEFAULT 240,
  max_attempts integer NOT NULL DEFAULT 3,
  retry_hours integer NOT NULL DEFAULT 24,
  last_call_started_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.call_campaigns TO authenticated;
GRANT ALL ON public.call_campaigns TO service_role;
ALTER TABLE public.call_campaigns ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_manage_campaign(_campaign_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user_id,'admin') OR public.has_role(_user_id,'manager')
    OR EXISTS (SELECT 1 FROM public.call_campaigns WHERE id=_campaign_id AND created_by=_user_id)
$$;

CREATE POLICY "View campaigns" ON public.call_campaigns FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));
CREATE POLICY "Create campaigns" ON public.call_campaigns FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "Update campaigns" ON public.call_campaigns FOR UPDATE TO authenticated
  USING (public.can_manage_campaign(id, auth.uid()));
CREATE POLICY "Delete campaigns" ON public.call_campaigns FOR DELETE TO authenticated
  USING (public.can_manage_campaign(id, auth.uid()));
CREATE TRIGGER update_call_campaigns_updated_at BEFORE UPDATE ON public.call_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.campaign_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.call_campaigns(id) ON DELETE CASCADE,
  full_name text,
  phone text NOT NULL,
  phone_normalized text NOT NULL,
  property jsonb NOT NULL DEFAULT '{}'::jsonb,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  result text,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  last_outcome text,
  notes text,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  do_not_contact boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, phone_normalized)
);
CREATE INDEX campaign_contacts_queue_idx ON public.campaign_contacts (campaign_id, status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_contacts TO authenticated;
GRANT ALL ON public.campaign_contacts TO service_role;
ALTER TABLE public.campaign_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Manage campaign contacts" ON public.campaign_contacts FOR ALL TO authenticated
  USING (public.can_manage_campaign(campaign_id, auth.uid()))
  WITH CHECK (public.can_manage_campaign(campaign_id, auth.uid()));
CREATE TRIGGER update_campaign_contacts_updated_at BEFORE UPDATE ON public.campaign_contacts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.campaign_call_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.call_campaigns(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.campaign_contacts(id) ON DELETE CASCADE,
  interaction_id uuid,
  call_sid text,
  state text NOT NULL DEFAULT 'in_progress',
  outcome text,
  duration_seconds integer,
  summary text,
  recording_url text,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX campaign_call_attempts_state_idx ON public.campaign_call_attempts (campaign_id, state);
GRANT SELECT ON public.campaign_call_attempts TO authenticated;
GRANT ALL ON public.campaign_call_attempts TO service_role;
ALTER TABLE public.campaign_call_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View campaign call attempts" ON public.campaign_call_attempts FOR SELECT TO authenticated
  USING (public.can_manage_campaign(campaign_id, auth.uid()));

CREATE TABLE public.contact_opt_outs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_normalized text NOT NULL UNIQUE,
  reason text,
  source text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.contact_opt_outs TO authenticated;
GRANT ALL ON public.contact_opt_outs TO service_role;
ALTER TABLE public.contact_opt_outs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View opt outs" ON public.contact_opt_outs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Add opt outs" ON public.contact_opt_outs FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());