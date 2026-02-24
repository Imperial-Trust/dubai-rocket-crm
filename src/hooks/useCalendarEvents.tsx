import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

export interface CalendarEvent {
  id: string;
  created_by: string;
  title: string;
  event_date: string;
  event_time: string;
  end_time: string | null;
  repeat_type: string;
  notes: string | null;
  url: string | null;
  lead_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CalendarEventReminder {
  id: string;
  event_id: string;
  remind_at: string;
  reminder_offset: string;
  channel: string;
  status: string;
  sent_at: string | null;
}

export interface CreateEventInput {
  title: string;
  event_date: string;
  event_time: string;
  end_time?: string;
  repeat_type: string;
  notes?: string;
  url?: string;
  lead_id?: string;
  reminders: { offset: string; channel: string }[];
}

export function useCalendarEvents() {
  const { user } = useAuth();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEvents = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*')
      .order('event_date', { ascending: true });

    if (error) {
      console.error('Error fetching events:', error);
      toast.error('Failed to load events');
    } else {
      setEvents(data || []);
    }
    setLoading(false);
  }, [user]);

  const createEvent = async (input: CreateEventInput): Promise<CalendarEvent | null> => {
    if (!user) return null;

    const { data: event, error } = await supabase
      .from('calendar_events')
      .insert({
        created_by: user.id,
        title: input.title,
        event_date: input.event_date,
        event_time: input.event_time,
        end_time: input.end_time || null,
        repeat_type: input.repeat_type,
        notes: input.notes || null,
        url: input.url || null,
        lead_id: input.lead_id || null,
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating event:', error);
      toast.error('Failed to create event');
      return null;
    }

    // Create reminders
    if (input.reminders.length > 0 && event) {
      const eventDateTime = new Date(`${input.event_date}T${input.event_time}`);
      const reminderRows = input.reminders.map(r => {
        const remindAt = getRemindAt(eventDateTime, r.offset);
        return {
          event_id: event.id,
          remind_at: remindAt.toISOString(),
          reminder_offset: r.offset,
          channel: r.channel,
        };
      });

      const { error: remError } = await supabase
        .from('calendar_event_reminders')
        .insert(reminderRows);

      if (remError) {
        console.error('Error creating reminders:', remError);
        toast.error('Event created but reminders failed');
      }
    }

    setEvents(prev => [...prev, event]);
    toast.success('Event created');
    return event;
  };

  const updateEvent = async (eventId: string, input: Partial<CreateEventInput>): Promise<boolean> => {
    const updatePayload: Record<string, unknown> = {};
    if (input.title !== undefined) updatePayload.title = input.title;
    if (input.event_date !== undefined) updatePayload.event_date = input.event_date;
    if (input.event_time !== undefined) updatePayload.event_time = input.event_time;
    if (input.end_time !== undefined) updatePayload.end_time = input.end_time || null;
    if (input.repeat_type !== undefined) updatePayload.repeat_type = input.repeat_type;
    if (input.notes !== undefined) updatePayload.notes = input.notes || null;
    if (input.url !== undefined) updatePayload.url = input.url || null;

    const { error } = await supabase
      .from('calendar_events')
      .update(updatePayload)
      .eq('id', eventId);

    if (error) {
      toast.error('Failed to update event');
      return false;
    }

    // Update reminders if provided
    if (input.reminders && input.event_date && input.event_time) {
      await supabase.from('calendar_event_reminders').delete().eq('event_id', eventId);
      
      const eventDateTime = new Date(`${input.event_date}T${input.event_time}`);
      const reminderRows = input.reminders.map(r => ({
        event_id: eventId,
        remind_at: getRemindAt(eventDateTime, r.offset).toISOString(),
        reminder_offset: r.offset,
        channel: r.channel,
      }));

      if (reminderRows.length > 0) {
        await supabase.from('calendar_event_reminders').insert(reminderRows);
      }
    }

    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, ...updatePayload } as CalendarEvent : e));
    toast.success('Event updated');
    return true;
  };

  const deleteEvent = async (eventId: string): Promise<boolean> => {
    const { error } = await supabase.from('calendar_events').delete().eq('id', eventId);
    if (error) {
      toast.error('Failed to delete event');
      return false;
    }
    setEvents(prev => prev.filter(e => e.id !== eventId));
    toast.success('Event deleted');
    return true;
  };

  useEffect(() => {
    fetchEvents();

    const channel = supabase
      .channel('calendar_events_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_events' }, () => {
        fetchEvents();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [fetchEvents]);

  return { events, loading, createEvent, updateEvent, deleteEvent, refetch: fetchEvents };
}

function getRemindAt(eventDateTime: Date, offset: string): Date {
  const d = new Date(eventDateTime);
  switch (offset) {
    case 'at_time': return d;
    case '5min': d.setMinutes(d.getMinutes() - 5); return d;
    case '15min': d.setMinutes(d.getMinutes() - 15); return d;
    case '30min': d.setMinutes(d.getMinutes() - 30); return d;
    case '1hour': d.setHours(d.getHours() - 1); return d;
    case '2hours': d.setHours(d.getHours() - 2); return d;
    case '1day': d.setDate(d.getDate() - 1); return d;
    default: return d;
  }
}
