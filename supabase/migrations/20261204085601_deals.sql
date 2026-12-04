-- Deals: one row per sale or rental in progress, linked to a lead.
-- Visible to the deal owner, anyone who can access the linked lead, managers and admins.

CREATE TABLE public.deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  deal_type text NOT NULL DEFAULT 'resale' CHECK (deal_type IN ('offplan', 'resale', 'rental')),
  stage text NOT NULL DEFAULT 'viewing'
    CHECK (stage IN ('viewing', 'offer', 'negotiation', 'reservation', 'transfer', 'won', 'lost')),
  value_aed numeric(14, 2) CHECK (value_aed IS NULL OR value_aed >= 0),
  commission_pct numeric(5, 2) CHECK (commission_pct IS NULL OR (commission_pct >= 0 AND commission_pct <= 100)),
  expected_close date,
  community text,
  next_step text,
  next_step_due timestamptz,
  lost_reason text,
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  stage_changed_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX deals_stage_idx ON public.deals (stage);
CREATE INDEX deals_owner_idx ON public.deals (owner_id);
CREATE INDEX deals_lead_idx ON public.deals (lead_id);

CREATE TRIGGER update_deals_updated_at
  BEFORE UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Record when a deal changes stage, for "days in stage".
CREATE OR REPLACE FUNCTION public.deals_touch_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    NEW.stage_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER deals_touch_stage
  BEFORE UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deals_touch_stage();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deals TO authenticated;
GRANT ALL ON public.deals TO service_role;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deals visible to owner, lead access, managers and admins" ON public.deals
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'manager')
    OR (lead_id IS NOT NULL AND public.can_access_lead(lead_id, auth.uid()))
  );

CREATE POLICY "Create deals for own or accessible leads" ON public.deals
  FOR INSERT TO authenticated
  WITH CHECK (
    (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
    AND (
      lead_id IS NULL
      OR public.can_access_lead(lead_id, auth.uid())
      OR public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'manager')
    )
  );

CREATE POLICY "Update own deals; managers and admins update all" ON public.deals
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));

CREATE POLICY "Managers and admins delete deals" ON public.deals
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager'));
