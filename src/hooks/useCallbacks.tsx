import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { toast } from 'sonner';

export interface Callback {
  id: string;
  lead_id: string;
  callback_time: string;
  notes?: string | null;
  completed: boolean;
  created_at: string;
  created_by?: string | null;
  synced_to_external?: boolean | null;
  // Joined data
  lead?: {
    id: string;
    full_name: string;
    phone: string;
    temperature?: string | null;
    lead_notes?: string | null;
  };
}

export interface CreateCallbackInput {
  lead_id: string;
  callback_time: string;
  notes?: string;
}

export function useCallbacks(options?: { leadId?: string; dateRange?: { start: Date; end: Date } }) {
  const { user } = useAuth();
  const [callbacks, setCallbacks] = useState<Callback[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Fetch callbacks
  const fetchCallbacks = useCallback(async () => {
    try {
      setLoading(true);
      
      let query = supabase
        .from('callbacks')
        .select(`
          *,
          lead:leads(id, full_name, phone, temperature, lead_notes)
        `)
        .eq('completed', false)
        .order('callback_time', { ascending: true });

      // Filter by lead if specified
      if (options?.leadId) {
        query = query.eq('lead_id', options.leadId);
      }

      // Filter by date range if specified
      if (options?.dateRange) {
        query = query
          .gte('callback_time', options.dateRange.start.toISOString())
          .lte('callback_time', options.dateRange.end.toISOString());
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      
      setCallbacks((data || []) as Callback[]);
      setError(null);
    } catch (err) {
      console.error('Error fetching callbacks:', err);
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }, [options?.leadId, options?.dateRange?.start?.toISOString(), options?.dateRange?.end?.toISOString()]);

  // Create a new callback
  const createCallback = useCallback(async (input: CreateCallbackInput): Promise<Callback | null> => {
    if (!user) {
      toast.error('You must be logged in to schedule callbacks');
      return null;
    }

    try {
      const { data, error: insertError } = await supabase
        .from('callbacks')
        .insert({
          lead_id: input.lead_id,
          callback_time: input.callback_time,
          notes: input.notes || null,
          created_by: user.id,
          completed: false,
        })
        .select(`
          *,
          lead:leads(id, full_name, phone, temperature, lead_notes)
        `)
        .single();

      if (insertError) throw insertError;

      const newCallback = data as Callback;
      setCallbacks(prev => [...prev, newCallback].sort(
        (a, b) => new Date(a.callback_time).getTime() - new Date(b.callback_time).getTime()
      ));
      
      return newCallback;
    } catch (err) {
      console.error('Error creating callback:', err);
      toast.error('Failed to schedule callback');
      return null;
    }
  }, [user]);

  // Delete a callback
  const deleteCallback = useCallback(async (callbackId: string): Promise<boolean> => {
    try {
      const { error: deleteError } = await supabase
        .from('callbacks')
        .delete()
        .eq('id', callbackId);

      if (deleteError) throw deleteError;

      setCallbacks(prev => prev.filter(c => c.id !== callbackId));
      toast.success('Callback removed');
      return true;
    } catch (err) {
      console.error('Error deleting callback:', err);
      toast.error('Failed to delete callback');
      return false;
    }
  }, []);

  // Mark callback as completed
  const completeCallback = useCallback(async (callbackId: string): Promise<boolean> => {
    try {
      const { error: updateError } = await supabase
        .from('callbacks')
        .update({ completed: true })
        .eq('id', callbackId);

      if (updateError) throw updateError;

      setCallbacks(prev => prev.filter(c => c.id !== callbackId));
      return true;
    } catch (err) {
      console.error('Error completing callback:', err);
      toast.error('Failed to update callback');
      return false;
    }
  }, []);

  // Update lead's next_contact_date when creating a callback
  const scheduleCallbackWithLead = useCallback(async (
    input: CreateCallbackInput
  ): Promise<Callback | null> => {
    const callback = await createCallback(input);
    
    if (callback) {
      // Also update the lead's next_contact_date
      await supabase
        .from('leads')
        .update({ next_contact_date: input.callback_time })
        .eq('id', input.lead_id);
    }
    
    return callback;
  }, [createCallback]);

  // Load callbacks on mount
  useEffect(() => {
    fetchCallbacks();
  }, [fetchCallbacks]);

  // Subscribe to realtime updates
  useEffect(() => {
    const filter = options?.leadId ? `lead_id=eq.${options.leadId}` : undefined;
    
    const channel = supabase
      .channel('callbacks-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'callbacks',
          filter,
        },
        () => {
          // Refetch to get joined data
          fetchCallbacks();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [options?.leadId, fetchCallbacks]);

  return {
    callbacks,
    loading,
    error,
    createCallback,
    deleteCallback,
    completeCallback,
    scheduleCallbackWithLead,
    refetch: fetchCallbacks,
  };
}

// Hook to get all callbacks for calendar view
export function useCalendarCallbacks() {
  const { user } = useAuth();
  const [callbacks, setCallbacks] = useState<Callback[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchCallbacks = useCallback(async () => {
    if (!user) {
      setCallbacks([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      
      const { data, error } = await supabase
        .from('callbacks')
        .select(`
          *,
          lead:leads(id, full_name, phone, temperature, lead_notes)
        `)
        .eq('completed', false)
        .order('callback_time', { ascending: true });

      if (error) throw error;
      
      setCallbacks((data || []) as Callback[]);
    } catch (err) {
      console.error('Error fetching calendar callbacks:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchCallbacks();
  }, [fetchCallbacks]);

  // Subscribe to realtime updates
  useEffect(() => {
    const channel = supabase
      .channel('calendar-callbacks')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'callbacks',
        },
        () => {
          fetchCallbacks();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchCallbacks]);

  return { callbacks, loading, refetch: fetchCallbacks };
}
