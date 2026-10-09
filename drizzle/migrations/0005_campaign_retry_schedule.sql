-- Per-attempt retry gaps for AI Calling campaigns: call on day 1, day 2 (24h later), day 4 (48h after 2nd attempt), then stop.
ALTER TABLE public.call_campaigns ADD COLUMN IF NOT EXISTS retry_schedule_hours integer[] NOT NULL DEFAULT '{24,48}';

COMMENT ON COLUMN public.call_campaigns.retry_hours IS 'DEPRECATED: replaced by retry_schedule_hours (per-attempt gaps in hours)';