
-- Create emails table to store sent and received emails per lead
CREATE TABLE public.emails (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE NOT NULL,
  from_address TEXT NOT NULL,
  from_name TEXT,
  to_address TEXT NOT NULL,
  to_name TEXT,
  subject TEXT NOT NULL,
  body_html TEXT,
  body_text TEXT,
  direction TEXT NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound', 'inbound')),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'failed', 'received')),
  resend_message_id TEXT,
  in_reply_to TEXT,
  thread_id TEXT,
  sent_by UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.emails ENABLE ROW LEVEL SECURITY;

-- Policies: authenticated users can read emails for leads they can access
CREATE POLICY "Users can view emails for accessible leads"
ON public.emails FOR SELECT TO authenticated
USING (
  public.is_admin(auth.uid()) 
  OR EXISTS (
    SELECT 1 FROM public.leads 
    WHERE leads.id = emails.lead_id 
    AND (leads.assigned_to = auth.uid() OR leads.created_by = auth.uid())
  )
);

CREATE POLICY "Users can insert emails for accessible leads"
ON public.emails FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin(auth.uid()) 
  OR EXISTS (
    SELECT 1 FROM public.leads 
    WHERE leads.id = emails.lead_id 
    AND (leads.assigned_to = auth.uid() OR leads.created_by = auth.uid())
  )
);

-- Index for fast lead lookups and threading
CREATE INDEX idx_emails_lead_id ON public.emails(lead_id);
CREATE INDEX idx_emails_thread_id ON public.emails(thread_id);
CREATE INDEX idx_emails_resend_message_id ON public.emails(resend_message_id);

-- Enable realtime for emails
ALTER PUBLICATION supabase_realtime ADD TABLE public.emails;

-- Store per-user sender email in profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS sender_email TEXT;
