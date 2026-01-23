-- Fix function search_path for update_updated_at_column
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Drop overly permissive INSERT policies and recreate with proper checks
DROP POLICY IF EXISTS "Authenticated users can create leads" ON public.leads;
DROP POLICY IF EXISTS "Users can create callbacks" ON public.callbacks;
DROP POLICY IF EXISTS "Users can create activities" ON public.activities;

-- Leads: Users can only create leads assigned to themselves or with created_by set to themselves
CREATE POLICY "Authenticated users can create leads"
  ON public.leads FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

-- Callbacks: Users can only create callbacks for leads they can access
CREATE POLICY "Users can create callbacks"
  ON public.callbacks FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.can_access_lead(lead_id, auth.uid()));

-- Activities: Users can only create activities for leads they can access  
CREATE POLICY "Users can create activities"
  ON public.activities FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.can_access_lead(lead_id, auth.uid()));