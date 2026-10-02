DROP POLICY IF EXISTS "Authenticated users can insert AI interactions" ON public.ai_channel_interactions;
DROP POLICY IF EXISTS "Authenticated users can update AI interactions" ON public.ai_channel_interactions;
DROP POLICY IF EXISTS "Authenticated users can view AI interactions" ON public.ai_channel_interactions;
DROP POLICY IF EXISTS "Users can view call results for accessible leads" ON public.ai_call_results;
GRANT ALL ON public.ai_channel_interactions TO service_role;
GRANT ALL ON public.ai_call_results TO service_role;
CREATE POLICY "Admins/managers or assigned users view AI interactions" ON public.ai_channel_interactions
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.assigned_to = auth.uid()));
CREATE POLICY "Admins/managers or assigned users view AI call results" ON public.ai_call_results
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager')
  OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.assigned_to = auth.uid()));