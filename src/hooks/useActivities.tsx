import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { toast } from 'sonner';
import type { Json } from '@/integrations/supabase/types';

export interface Activity {
  id: string;
  created_at: string;
  lead_id: string;
  type: string;
  title: string;
  body?: string | null;
  due_date?: string | null;
  completed: boolean;
  created_by?: string | null;
  created_by_type?: string | null;
  metadata?: Json | null;
}

export interface CreateActivityInput {
  lead_id: string;
  type: string;
  title: string;
  body?: string;
  due_date?: string;
  completed?: boolean;
  created_by_type?: string;
  metadata?: Json;
}

export function useActivities(leadId?: string) {
  const { user } = useAuth();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Fetch activities for a lead
  const fetchActivities = useCallback(async () => {
    if (!leadId) {
      setActivities([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data, error: fetchError } = await supabase
        .from('activities')
        .select('*')
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      
      setActivities((data || []) as Activity[]);
      setError(null);
    } catch (err) {
      console.error('Error fetching activities:', err);
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  // Create a new activity
  const createActivity = useCallback(async (input: CreateActivityInput): Promise<Activity | null> => {
    if (!user) {
      toast.error('You must be logged in to create activities');
      return null;
    }

    try {
      const insertData = {
        lead_id: input.lead_id,
        type: input.type,
        title: input.title,
        body: input.body || null,
        due_date: input.due_date || null,
        completed: input.completed ?? true,
        created_by: user.id,
        created_by_type: input.created_by_type || 'Human',
        metadata: input.metadata || null,
      };

      const { data, error: insertError } = await supabase
        .from('activities')
        .insert(insertData)
        .select()
        .single();

      if (insertError) throw insertError;

      const newActivity = data as Activity;
      setActivities(prev => [newActivity, ...prev]);
      return newActivity;
    } catch (err) {
      console.error('Error creating activity:', err);
      toast.error('Failed to save activity');
      return null;
    }
  }, [user]);

  // Delete an activity
  const deleteActivity = useCallback(async (activityId: string): Promise<boolean> => {
    try {
      const { error: deleteError } = await supabase
        .from('activities')
        .delete()
        .eq('id', activityId);

      if (deleteError) throw deleteError;

      setActivities(prev => prev.filter(a => a.id !== activityId));
      toast.success('Activity deleted');
      return true;
    } catch (err) {
      console.error('Error deleting activity:', err);
      toast.error('Failed to delete activity');
      return false;
    }
  }, []);

  // Update an activity
  const updateActivity = useCallback(async (
    activityId: string, 
    updates: { 
      title?: string; 
      body?: string | null; 
      completed?: boolean; 
      due_date?: string | null;
      metadata?: Json | null;
    }
  ): Promise<boolean> => {
    try {
      const { error: updateError } = await supabase
        .from('activities')
        .update(updates)
        .eq('id', activityId);

      if (updateError) throw updateError;

      setActivities(prev => prev.map(a => 
        a.id === activityId ? { ...a, ...updates } : a
      ));
      return true;
    } catch (err) {
      console.error('Error updating activity:', err);
      toast.error('Failed to update activity');
      return false;
    }
  }, []);

  // Load activities on mount
  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  // Subscribe to realtime updates
  useEffect(() => {
    if (!leadId) return;

    const channel = supabase
      .channel(`activities-${leadId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'activities',
          filter: `lead_id=eq.${leadId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setActivities(prev => {
              // Avoid duplicates
              if (prev.some(a => a.id === (payload.new as Activity).id)) return prev;
              return [payload.new as Activity, ...prev];
            });
          } else if (payload.eventType === 'DELETE') {
            setActivities(prev => prev.filter(a => a.id !== payload.old.id));
          } else if (payload.eventType === 'UPDATE') {
            setActivities(prev => prev.map(a => 
              a.id === (payload.new as Activity).id ? payload.new as Activity : a
            ));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [leadId]);

  return {
    activities,
    loading,
    error,
    createActivity,
    deleteActivity,
    updateActivity,
    refetch: fetchActivities,
  };
}
