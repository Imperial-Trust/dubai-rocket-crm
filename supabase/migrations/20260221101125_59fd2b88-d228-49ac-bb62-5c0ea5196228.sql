
-- Allow users to delete emails they sent or for leads they own/are assigned to
CREATE POLICY "Users can delete their emails"
ON public.emails
FOR DELETE
USING (
  is_admin(auth.uid())
  OR sent_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM leads
    WHERE leads.id = emails.lead_id
    AND (leads.assigned_to = auth.uid() OR leads.created_by = auth.uid())
  )
);
