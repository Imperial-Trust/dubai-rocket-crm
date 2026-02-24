
-- Create calendar_events table
CREATE TABLE public.calendar_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_by UUID NOT NULL,
  title TEXT NOT NULL,
  event_date DATE NOT NULL,
  event_time TIME NOT NULL,
  end_time TIME,
  repeat_type TEXT NOT NULL DEFAULT 'never',
  notes TEXT,
  url TEXT,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own events" ON public.calendar_events
  FOR SELECT USING (created_by = auth.uid() OR is_admin(auth.uid()));

CREATE POLICY "Users can create events" ON public.calendar_events
  FOR INSERT WITH CHECK (created_by = auth.uid());

CREATE POLICY "Users can update their own events" ON public.calendar_events
  FOR UPDATE USING (created_by = auth.uid() OR is_admin(auth.uid()));

CREATE POLICY "Users can delete their own events" ON public.calendar_events
  FOR DELETE USING (created_by = auth.uid() OR is_admin(auth.uid()));

-- Trigger for updated_at
CREATE TRIGGER update_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Create calendar_event_reminders table
CREATE TABLE public.calendar_event_reminders (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  remind_at TIMESTAMP WITH TIME ZONE NOT NULL,
  reminder_offset TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'pending',
  sent_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.calendar_event_reminders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view reminders for their events" ON public.calendar_event_reminders
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.calendar_events WHERE id = calendar_event_reminders.event_id
    AND (created_by = auth.uid() OR is_admin(auth.uid()))
  ));

CREATE POLICY "Users can create reminders for their events" ON public.calendar_event_reminders
  FOR INSERT WITH CHECK (EXISTS (
    SELECT 1 FROM public.calendar_events WHERE id = calendar_event_reminders.event_id
    AND created_by = auth.uid()
  ));

CREATE POLICY "Users can update reminders for their events" ON public.calendar_event_reminders
  FOR UPDATE USING (EXISTS (
    SELECT 1 FROM public.calendar_events WHERE id = calendar_event_reminders.event_id
    AND (created_by = auth.uid() OR is_admin(auth.uid()))
  ));

CREATE POLICY "Users can delete reminders for their events" ON public.calendar_event_reminders
  FOR DELETE USING (EXISTS (
    SELECT 1 FROM public.calendar_events WHERE id = calendar_event_reminders.event_id
    AND (created_by = auth.uid() OR is_admin(auth.uid()))
  ));

-- Enable realtime for calendar events
ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
