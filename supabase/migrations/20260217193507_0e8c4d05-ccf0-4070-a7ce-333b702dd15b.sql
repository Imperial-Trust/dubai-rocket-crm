
-- Email events table for tracking delivered/opened/clicked/bounced
CREATE TABLE public.email_events (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email_id uuid REFERENCES public.emails(id) ON DELETE CASCADE,
  event_type text NOT NULL, -- delivered, opened, clicked, bounced, complained
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_email_events_email_id ON public.email_events(email_id);
CREATE INDEX idx_email_events_type ON public.email_events(event_type);

ALTER TABLE public.email_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view email events"
ON public.email_events FOR SELECT
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Service role can insert email events"
ON public.email_events FOR INSERT
WITH CHECK (true);

-- Email campaigns table for bulk/scheduled sends
CREATE TABLE public.email_campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  subject text NOT NULL,
  body_html text,
  body_text text,
  status text NOT NULL DEFAULT 'draft', -- draft, scheduled, sending, sent, cancelled
  scheduled_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  total_recipients integer DEFAULT 0,
  sent_count integer DEFAULT 0,
  opened_count integer DEFAULT 0,
  clicked_count integer DEFAULT 0,
  bounced_count integer DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their campaigns"
ON public.email_campaigns FOR SELECT
USING (created_by = auth.uid() OR is_admin(auth.uid()));

CREATE POLICY "Users can create campaigns"
ON public.email_campaigns FOR INSERT
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Users can update their campaigns"
ON public.email_campaigns FOR UPDATE
USING (created_by = auth.uid() OR is_admin(auth.uid()));

CREATE POLICY "Admins can delete campaigns"
ON public.email_campaigns FOR DELETE
USING (is_admin(auth.uid()));

-- Email queue for individual scheduled/bulk emails
CREATE TABLE public.email_queue (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  campaign_id uuid REFERENCES public.email_campaigns(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  to_address text NOT NULL,
  to_name text,
  subject text NOT NULL,
  body_html text,
  body_text text,
  from_address text NOT NULL,
  from_name text,
  status text NOT NULL DEFAULT 'pending', -- pending, sending, sent, failed, cancelled
  scheduled_at timestamptz,
  sent_at timestamptz,
  error_message text,
  resend_message_id text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_email_queue_campaign ON public.email_queue(campaign_id);
CREATE INDEX idx_email_queue_status ON public.email_queue(status);
CREATE INDEX idx_email_queue_scheduled ON public.email_queue(scheduled_at) WHERE status = 'pending';

ALTER TABLE public.email_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their queue items"
ON public.email_queue FOR SELECT
USING (created_by = auth.uid() OR is_admin(auth.uid()));

CREATE POLICY "Users can create queue items"
ON public.email_queue FOR INSERT
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Users can update their queue items"
ON public.email_queue FOR UPDATE
USING (created_by = auth.uid() OR is_admin(auth.uid()));

-- Contact imports table
CREATE TABLE public.contact_imports (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  file_name text NOT NULL,
  total_rows integer DEFAULT 0,
  processed_rows integer DEFAULT 0,
  new_leads_created integer DEFAULT 0,
  duplicates_skipped integer DEFAULT 0,
  errors integer DEFAULT 0,
  status text NOT NULL DEFAULT 'pending', -- pending, processing, completed, failed
  column_mapping jsonb, -- maps file columns to lead fields
  error_log jsonb DEFAULT '[]'::jsonb,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.contact_imports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their imports"
ON public.contact_imports FOR SELECT
USING (created_by = auth.uid() OR is_admin(auth.uid()));

CREATE POLICY "Users can create imports"
ON public.contact_imports FOR INSERT
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Users can update their imports"
ON public.contact_imports FOR UPDATE
USING (created_by = auth.uid() OR is_admin(auth.uid()));

-- Add open/click tracking columns to emails table
ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS opened_at timestamptz;
ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS clicked_at timestamptz;
ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS bounced_at timestamptz;
ALTER TABLE public.emails ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.email_campaigns(id) ON DELETE SET NULL;

-- Allow updates on emails table for tracking
CREATE POLICY "Service can update email tracking"
ON public.emails FOR UPDATE
USING (is_admin(auth.uid()) OR sent_by = auth.uid());

-- Enable realtime for email events
ALTER PUBLICATION supabase_realtime ADD TABLE public.email_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.email_queue;

-- Trigger for updated_at on campaigns
CREATE TRIGGER update_email_campaigns_updated_at
BEFORE UPDATE ON public.email_campaigns
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
