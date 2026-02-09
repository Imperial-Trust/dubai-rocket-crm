
ALTER TABLE public.ai_channel_interactions DROP CONSTRAINT ai_channel_interactions_status_check;
ALTER TABLE public.ai_channel_interactions ADD CONSTRAINT ai_channel_interactions_status_check CHECK (status = ANY (ARRAY['pending'::text, 'in_progress'::text, 'completed'::text, 'failed'::text, 'no_answer'::text, 'canceled'::text, 'busy'::text, 'ringing'::text]));
