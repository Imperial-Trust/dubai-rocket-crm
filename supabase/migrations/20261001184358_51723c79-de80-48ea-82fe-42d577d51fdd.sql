CREATE TABLE public.ai_call_results (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  interaction_id UUID,
  openai_session_id TEXT,
  lead_temperature TEXT,
  urgency TEXT,
  sentiment TEXT,
  asking_price NUMERIC,
  asking_price_currency TEXT DEFAULT 'AED',
  seller_motivation TEXT,
  existing_offers TEXT,
  objections JSONB DEFAULT '[]'::jsonb,
  next_action TEXT,
  next_action_at TIMESTAMPTZ,
  human_handoff_required BOOLEAN NOT NULL DEFAULT false,
  human_handoff_reason TEXT,
  call_summary TEXT,
  do_not_contact BOOLEAN NOT NULL DEFAULT false,
  raw_result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_call_results TO authenticated;
GRANT ALL ON public.ai_call_results TO service_role;
ALTER TABLE public.ai_call_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view call results for accessible leads"
ON public.ai_call_results FOR SELECT TO authenticated
USING (lead_id IS NOT NULL AND public.can_access_lead(lead_id, auth.uid()));
CREATE INDEX idx_ai_call_results_lead ON public.ai_call_results(lead_id, created_at DESC);