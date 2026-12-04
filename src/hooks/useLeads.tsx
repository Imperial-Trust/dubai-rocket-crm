import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { Lead, LeadSource, LeadStatus, LeadTemperature, AIState, LeadPurpose } from '@/types/crm';

export interface DatabaseLead {
  id: string;
  created_at: string;
  updated_at: string;
  full_name: string;
  phone: string;
  email: string | null;
  nationality: string | null;
  language: string | null;
  budget_min: number | null;
  budget_max: number | null;
  purpose: string | null;
  preferred_area: string | null;
  preferred_unit_type: string | null;
  lead_notes: string | null;
  tags: string[] | null;
  source: string;
  source_campaign: string | null;
  portal?: string | null;
  portal_lead_id?: string | null;
  status: string;
  temperature: string | null;
  assigned_to: string | null;
  created_by: string | null;
  last_activity_at: string | null;
  answered_at: string | null;
  answered_by: string | null;
  next_contact_date: string | null;
  whatsapp_opt_in: boolean | null;
  do_not_contact: boolean | null;
  do_not_call: boolean | null;
  ai_enabled_override: boolean | null;
  ai_state: string | null;
  won_lost_reason: string | null;
}

// Normalize source to match LeadSource type (handle case differences)
function normalizeSource(source: string): LeadSource {
  const sourceMap: Record<string, LeadSource> = {
    'meta': 'Meta',
    'google': 'Google',
    'tiktok': 'TikTok',
    'referral': 'Referral',
    'website': 'Website',
    'whatsapp': 'WhatsApp',
    'property finder': 'Property Finder',
    'bayut': 'Bayut',
    'dubizzle': 'Dubizzle',
    'other': 'Other',
  };
  return sourceMap[source.toLowerCase()] || 'Other';
}

export function mapDatabaseLeadToLead(dbLead: DatabaseLead): Lead {
  return {
    id: dbLead.id,
    created_at: dbLead.created_at,
    updated_at: dbLead.updated_at,
    full_name: dbLead.full_name,
    phone: dbLead.phone,
    email: dbLead.email || undefined,
    nationality: dbLead.nationality || undefined,
    language: dbLead.language || undefined,
    budget_min: dbLead.budget_min || undefined,
    budget_max: dbLead.budget_max || undefined,
    purpose: (dbLead.purpose as LeadPurpose) || undefined,
    preferred_area: dbLead.preferred_area || undefined,
    preferred_unit_type: dbLead.preferred_unit_type || undefined,
    lead_notes: dbLead.lead_notes || undefined,
    tags: dbLead.tags || undefined,
    source: normalizeSource(dbLead.source),
    source_campaign: dbLead.source_campaign || undefined,
    portal: dbLead.portal || undefined,
    portal_lead_id: dbLead.portal_lead_id || undefined,
    status: (dbLead.status as LeadStatus) || 'New',
    temperature: (dbLead.temperature as LeadTemperature) || undefined,
    assigned_to: dbLead.assigned_to || undefined,
    last_activity_at: dbLead.last_activity_at || undefined,
    answered_at: dbLead.answered_at || undefined,
    answered_by: dbLead.answered_by || undefined,
    whatsapp_opt_in: dbLead.whatsapp_opt_in || false,
    do_not_contact: dbLead.do_not_contact || false,
    do_not_call: dbLead.do_not_call || false,
    ai_enabled_override: dbLead.ai_enabled_override,
    ai_state: (dbLead.ai_state as AIState) || 'Idle',
    won_lost_reason: dbLead.won_lost_reason || undefined,
    next_contact_date: dbLead.next_contact_date || undefined,
  };
}

/** All leads in memory. Pass `autoLoad: false` when you only need createLead and friends. */
export function useLeads({ autoLoad = true }: { autoLoad?: boolean } = {}) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(autoLoad);
  const { user } = useAuth();

  const fetchLeads = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      // PostgREST returns at most 1000 rows per request, so read in pages until a short page comes back.
      const PAGE = 1000;
      const all: DatabaseLead[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('leads')
          .select('*')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + PAGE - 1);
        if (error) throw error;
        all.push(...(data || []));
        if (!data || data.length < PAGE) break;
      }

      setLeads(all.map(mapDatabaseLeadToLead));
    } catch (error) {
      console.error('Error fetching leads:', error);
      toast.error('Failed to load leads');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoLoad) fetchLeads();
  }, [user, autoLoad]);

  const createLead = async (leadData: Partial<Lead>) => {
    if (!user) return null;

    try {
      const { data, error } = await supabase
        .from('leads')
        .insert({
          full_name: leadData.full_name!,
          phone: leadData.phone!,
          email: leadData.email || null,
          source: leadData.source || 'Other',
          status: leadData.status || 'New',
          temperature: leadData.temperature || null,
          budget_min: leadData.budget_min || null,
          budget_max: leadData.budget_max || null,
          purpose: leadData.purpose || null,
          preferred_area: leadData.preferred_area || null,
          preferred_unit_type: leadData.preferred_unit_type || null,
          lead_notes: leadData.lead_notes || null,
          assigned_to: user.id,
          created_by: user.id,
        })
        .select()
        .single();

      if (error) throw error;
      
      const newLead = mapDatabaseLeadToLead(data);
      setLeads(prev => [newLead, ...prev]);
      toast.success('Lead created successfully');
      return newLead;
    } catch (error) {
      console.error('Error creating lead:', error);
      toast.error('Failed to create lead');
      return null;
    }
  };

  const updateLead = async (leadId: string, updates: Partial<Lead>) => {
    try {
      const { data, error } = await supabase
        .from('leads')
        .update({
          full_name: updates.full_name,
          phone: updates.phone,
          email: updates.email || null,
          status: updates.status,
          temperature: updates.temperature || null,
          budget_min: updates.budget_min || null,
          budget_max: updates.budget_max || null,
          purpose: updates.purpose || null,
          preferred_area: updates.preferred_area || null,
          preferred_unit_type: updates.preferred_unit_type || null,
          lead_notes: updates.lead_notes || null,
          ai_state: updates.ai_state || null,
          answered_at: updates.answered_at || null,
          answered_by: updates.answered_by || null,
        })
        .eq('id', leadId)
        .select()
        .single();

      if (error) throw error;
      
      const updatedLead = mapDatabaseLeadToLead(data);
      setLeads(prev => prev.map(l => l.id === leadId ? updatedLead : l));
      return updatedLead;
    } catch (error) {
      console.error('Error updating lead:', error);
      toast.error('Failed to update lead');
      return null;
    }
  };

  const deleteLeads = async (leadIds: string[]) => {
    if (!user || leadIds.length === 0) return false;

    try {
      const { error } = await supabase
        .from('leads')
        .delete()
        .in('id', leadIds);

      if (error) throw error;

      setLeads(prev => prev.filter(l => !leadIds.includes(l.id)));
      toast.success(`${leadIds.length} lead${leadIds.length > 1 ? 's' : ''} deleted`);
      return true;
    } catch (error) {
      console.error('Error deleting leads:', error);
      toast.error('Failed to delete leads. You may not have permission.');
      return false;
    }
  };

  return {
    leads,
    loading,
    createLead,
    updateLead,
    deleteLeads,
    refetch: fetchLeads,
  };
}

export function useLead(leadId: string | undefined) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  const fetchLead = async () => {
    if (!leadId) {
      setLoading(false);
      return;
    }
    
    // Wait a bit for auth to settle if user is null
    if (!user) {
      console.log('[useLead] Waiting for user auth...');
      setLoading(false);
      return;
    }
    
    setLoading(true);
    console.log('[useLead] Fetching lead:', leadId, 'for user:', user.id);
    
    try {
      const { data, error, status } = await supabase
        .from('leads')
        .select('*')
        .eq('id', leadId)
        .maybeSingle();

      console.log('[useLead] Response:', { data: data?.full_name, error, status });

      if (error) throw error;
      
      if (!data) {
        console.warn('[useLead] Lead not found or access denied for lead:', leadId);
      }
      
      setLead(data ? mapDatabaseLeadToLead(data) : null);
    } catch (error) {
      console.error('[useLead] Error fetching lead:', error);
      toast.error('Failed to load lead');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLead();
  }, [user, leadId]);

  const updateLead = async (updates: Partial<Lead>) => {
    if (!leadId) return null;
    
    try {
      // Build update payload with only defined fields to avoid overwriting with null
      const updatePayload: Record<string, any> = {};
      const fieldMap: Record<string, string> = {
        full_name: 'full_name',
        phone: 'phone',
        email: 'email',
        status: 'status',
        temperature: 'temperature',
        budget_min: 'budget_min',
        budget_max: 'budget_max',
        purpose: 'purpose',
        preferred_area: 'preferred_area',
        preferred_unit_type: 'preferred_unit_type',
        lead_notes: 'lead_notes',
        ai_state: 'ai_state',
        answered_at: 'answered_at',
        answered_by: 'answered_by',
        assigned_to: 'assigned_to',
        next_contact_date: 'next_contact_date',
        do_not_contact: 'do_not_contact',
      };

      for (const [key, dbKey] of Object.entries(fieldMap)) {
        if (updates[key as keyof Lead] !== undefined) {
          updatePayload[dbKey] = updates[key as keyof Lead] ?? null;
        }
      }

      const { data, error } = await supabase
        .from('leads')
        .update(updatePayload)
        .eq('id', leadId)
        .select()
        .single();

      if (error) throw error;
      
      const updatedLead = mapDatabaseLeadToLead(data);
      setLead(updatedLead);
      return updatedLead;
    } catch (error) {
      console.error('Error updating lead:', error);
      toast.error('Failed to update lead');
      return null;
    }
  };

  return {
    lead,
    loading,
    updateLead,
    refetch: fetchLead,
  };
}
