
-- Make lead_id nullable on emails table so we can store emails without a lead
ALTER TABLE public.emails ALTER COLUMN lead_id DROP NOT NULL;

-- Update the SELECT RLS policy to also let users see emails they sent (even without a lead)
DROP POLICY IF EXISTS "Users can view emails for accessible leads" ON public.emails;
CREATE POLICY "Users can view emails for accessible leads or sent by them"
ON public.emails FOR SELECT
USING (
  is_admin(auth.uid())
  OR sent_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM leads
    WHERE leads.id = emails.lead_id
    AND (leads.assigned_to = auth.uid() OR leads.created_by = auth.uid())
  )
);

-- Update INSERT policy similarly
DROP POLICY IF EXISTS "Users can insert emails for accessible leads" ON public.emails;
CREATE POLICY "Users can insert emails"
ON public.emails FOR INSERT
WITH CHECK (
  is_admin(auth.uid())
  OR sent_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM leads
    WHERE leads.id = emails.lead_id
    AND (leads.assigned_to = auth.uid() OR leads.created_by = auth.uid())
  )
);
