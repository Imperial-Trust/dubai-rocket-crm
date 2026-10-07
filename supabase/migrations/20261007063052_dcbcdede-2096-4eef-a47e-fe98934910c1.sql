CREATE TABLE public.answered_numbers (
  phone_normalized text PRIMARY KEY,
  first_answered_at timestamptz NOT NULL DEFAULT now(),
  campaign_id uuid,
  contact_id uuid
);
GRANT SELECT ON public.answered_numbers TO authenticated;
GRANT ALL ON public.answered_numbers TO service_role;
ALTER TABLE public.answered_numbers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users can view answered numbers" ON public.answered_numbers FOR SELECT TO authenticated USING (true);

ALTER TABLE public.campaign_contacts ADD COLUMN duplicate_approved boolean NOT NULL DEFAULT false;

INSERT INTO public.answered_numbers (phone_normalized, first_answered_at, campaign_id, contact_id)
SELECT DISTINCT ON (c.phone_normalized) c.phone_normalized, COALESCE(a.ended_at, a.started_at), c.campaign_id, c.id
FROM public.campaign_call_attempts a JOIN public.campaign_contacts c ON c.id = a.contact_id
WHERE a.outcome = 'completed' AND COALESCE(a.duration_seconds,0) > 0
ORDER BY c.phone_normalized, a.started_at
ON CONFLICT DO NOTHING;

INSERT INTO public.answered_numbers (phone_normalized, campaign_id, contact_id)
SELECT DISTINCT ON (phone_normalized) phone_normalized, campaign_id, id FROM public.campaign_contacts
WHERE last_outcome = 'answered' ORDER BY phone_normalized, updated_at
ON CONFLICT DO NOTHING;