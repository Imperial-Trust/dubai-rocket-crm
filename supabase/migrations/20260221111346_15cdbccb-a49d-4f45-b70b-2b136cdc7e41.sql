
-- Create meetings table
CREATE TABLE public.meetings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_id UUID REFERENCES public.leads(id) ON DELETE CASCADE,
  created_by UUID NOT NULL,
  agent_name TEXT NOT NULL,
  meeting_date TIMESTAMPTZ NOT NULL,
  zoom_link TEXT,
  message TEXT,
  with_reminder BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'scheduled',
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view meetings for accessible leads"
ON public.meetings FOR SELECT
USING (
  is_admin(auth.uid())
  OR created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM leads WHERE leads.id = meetings.lead_id
    AND (leads.assigned_to = auth.uid() OR leads.created_by = auth.uid())
  )
);

CREATE POLICY "Users can insert meetings"
ON public.meetings FOR INSERT
WITH CHECK (auth.uid() = created_by);

CREATE POLICY "Users can update their meetings"
ON public.meetings FOR UPDATE
USING (
  is_admin(auth.uid())
  OR created_by = auth.uid()
);

CREATE POLICY "Users can delete their meetings"
ON public.meetings FOR DELETE
USING (
  is_admin(auth.uid())
  OR created_by = auth.uid()
);

-- Create meeting_reminders table to track individual scheduled reminders
CREATE TABLE public.meeting_reminders (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL, -- 'email' or 'sms'
  remind_at TIMESTAMPTZ NOT NULL,
  interval_label TEXT NOT NULL, -- '24h', '60min', '30min', '5min', '1min'
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'sent', 'cancelled'
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.meeting_reminders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view reminders for their meetings"
ON public.meeting_reminders FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM meetings WHERE meetings.id = meeting_reminders.meeting_id
    AND (meetings.created_by = auth.uid() OR is_admin(auth.uid()))
  )
);

CREATE POLICY "Users can insert reminders for their meetings"
ON public.meeting_reminders FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM meetings WHERE meetings.id = meeting_reminders.meeting_id
    AND meetings.created_by = auth.uid()
  )
);

CREATE POLICY "Users can update reminders for their meetings"
ON public.meeting_reminders FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM meetings WHERE meetings.id = meeting_reminders.meeting_id
    AND (meetings.created_by = auth.uid() OR is_admin(auth.uid()))
  )
);

-- Trigger for updated_at
CREATE TRIGGER update_meetings_updated_at
BEFORE UPDATE ON public.meetings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for meetings
ALTER PUBLICATION supabase_realtime ADD TABLE public.meetings;
