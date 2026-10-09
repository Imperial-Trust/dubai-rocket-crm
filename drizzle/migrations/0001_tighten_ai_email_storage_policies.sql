DROP POLICY IF EXISTS "Authenticated users can insert orchestration log" ON public.ai_orchestration_log;
DROP POLICY IF EXISTS "Authenticated users can view orchestration log" ON public.ai_orchestration_log;
CREATE POLICY "View orchestration log for accessible leads" ON public.ai_orchestration_log FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR (lead_id IS NOT NULL AND public.can_access_lead(lead_id, auth.uid())));

DROP POLICY IF EXISTS "Authenticated users can insert email events" ON public.email_events;
DROP POLICY IF EXISTS "Authenticated users can view email events" ON public.email_events;
CREATE POLICY "View email events for accessible emails" ON public.email_events FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR EXISTS (
  SELECT 1 FROM public.emails e WHERE e.id = email_events.email_id
  AND (e.sent_by = auth.uid() OR (e.lead_id IS NOT NULL AND public.can_access_lead(e.lead_id, auth.uid())))));

DROP POLICY IF EXISTS "Authenticated users can manage email sequences" ON public.ai_email_sequences;
DROP POLICY IF EXISTS "Authenticated users can view email sequences" ON public.ai_email_sequences;
CREATE POLICY "Manage email sequences for accessible leads" ON public.ai_email_sequences FOR ALL TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR (lead_id IS NOT NULL AND public.can_access_lead(lead_id, auth.uid())))
WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager') OR (lead_id IS NOT NULL AND public.can_access_lead(lead_id, auth.uid())));

DROP POLICY IF EXISTS "Authenticated users can read email attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload email attachments" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their email attachments" ON storage.objects;
CREATE POLICY "Users upload email attachments to own folder" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'email-attachments' AND (storage.foldername(name))[1] = (select auth.uid()::text));
CREATE POLICY "Users delete own email attachments" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'email-attachments' AND owner_id = (select auth.uid()::text));