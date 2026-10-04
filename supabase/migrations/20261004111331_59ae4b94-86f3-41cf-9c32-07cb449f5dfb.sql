ALTER TABLE public.campaign_call_attempts
  ADD COLUMN IF NOT EXISTS recording_sid text,
  ADD COLUMN IF NOT EXISTS recording_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS recording_saved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recording_saved_by uuid,
  ADD COLUMN IF NOT EXISTS recording_saved_at timestamptz,
  ADD COLUMN IF NOT EXISTS recording_deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_summary jsonb;
ALTER TABLE public.ai_channel_interactions
  ADD COLUMN IF NOT EXISTS transcript_segments jsonb;
CREATE INDEX IF NOT EXISTS idx_cca_recording_expiry ON public.campaign_call_attempts (recording_expires_at)
  WHERE recording_saved = false AND recording_deleted_at IS NULL AND recording_sid IS NOT NULL;