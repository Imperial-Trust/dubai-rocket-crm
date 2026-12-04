-- Saved filters on the Leads list. Private by default; a shared view is visible to everyone.

CREATE TABLE public.saved_lead_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  name text NOT NULL CHECK (length(trim(name)) > 0 AND length(name) <= 60),
  -- e.g. {"view": "all", "status": "Qualified", "source": "Meta", "search": "", "sort": "next"}
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX saved_lead_views_user_idx ON public.saved_lead_views (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_lead_views TO authenticated;
GRANT ALL ON public.saved_lead_views TO service_role;
ALTER TABLE public.saved_lead_views ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read own and shared views" ON public.saved_lead_views
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR shared);
CREATE POLICY "Create own views" ON public.saved_lead_views
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND (NOT shared OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')));
CREATE POLICY "Change own views" ON public.saved_lead_views
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND (NOT shared OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')));
CREATE POLICY "Delete own views" ON public.saved_lead_views
  FOR DELETE TO authenticated USING (user_id = auth.uid());
