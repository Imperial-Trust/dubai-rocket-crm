ALTER TABLE public.call_campaigns
  ADD COLUMN IF NOT EXISTS ai_provider text NOT NULL DEFAULT 'openai',
  ADD COLUMN IF NOT EXISTS ai_model text,
  ADD COLUMN IF NOT EXISTS ai_voice text,
  ADD COLUMN IF NOT EXISTS ai_voice_id text,
  ADD COLUMN IF NOT EXISTS speaking_style text NOT NULL DEFAULT 'natural',
  ADD COLUMN IF NOT EXISTS voice_settings jsonb NOT NULL DEFAULT '{}'::jsonb;