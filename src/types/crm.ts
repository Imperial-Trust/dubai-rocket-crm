// CRM Type Definitions

export type UserRole = 'admin' | 'manager' | 'agent';

export type LeadStatus = 'New' | 'Contacted' | 'Qualified' | 'Meeting' | 'Negotiation' | 'Won' | 'Lost' | 'Ready to call' | 'Called';

// Extended lead temperature for quick qualification
export type LeadTemperature = 'Cold' | 'Warm' | 'Hot';

export type CallOutcome = 'Answered' | 'No Answer' | 'Busy' | 'Call Back' | 'Wrong Number' | 'Voicemail';

export type LeadSource = 'Meta' | 'Google' | 'TikTok' | 'Referral' | 'Website' | 'WhatsApp' | 'Property Finder' | 'Bayut' | 'Dubizzle' | 'Other';

/** leads.source value of each property portal (leads.portal). */
export const PORTAL_SOURCE: Record<string, LeadSource> = {
  property_finder: 'Property Finder',
  bayut: 'Bayut',
  dubizzle: 'Dubizzle',
};

export type LeadPurpose = 'investment' | 'end-user';

export type AIState = 'Idle' | 'TimerRunning' | 'AIEngaging' | 'HumanTookOver' | 'Disabled';

export type ActivityType = 'call' | 'whatsapp' | 'email' | 'meeting' | 'note' | 'task' | 'system' | 'file_sent' | 'status_change';

export type CreatedByType = 'AI' | 'Human' | 'System';

export type DealStage = 'New' | 'Contacted' | 'Qualified' | 'Meeting' | 'Negotiation' | 'Won' | 'Lost';

export type BrochureCategory = 'offplan' | 'ready' | 'investment' | 'golden_visa' | 'developer' | 'project' | 'other';

export type PropertyStatus = 'active' | 'inactive' | 'sold';

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  phone_optional?: string;
  ai_enabled_user: boolean;
  created_at: string;
  avatar_url?: string;
}

export interface Lead {
  id: string;
  created_at: string;
  updated_at: string;
  full_name: string;
  phone: string;
  email?: string;
  nationality?: string;
  language?: string;
  budget_min?: number;
  budget_max?: number;
  purpose?: LeadPurpose;
  preferred_area?: string;
  preferred_unit_type?: string;
  lead_notes?: string;
  tags?: string[];
  source: LeadSource;
  source_campaign?: string;
  /** Property portal the lead first came from: property_finder, bayut or dubizzle. */
  portal?: string;
  portal_lead_id?: string;
  status: LeadStatus;
  temperature?: LeadTemperature;
  assigned_to?: string;
  last_activity_at?: string;
  answered_at?: string;
  answered_by?: string;
  last_inbound_at?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  landing_page_url?: string;
  referrer_url?: string;
  whatsapp_opt_in: boolean;
  whatsapp_opt_in_source?: 'checkbox' | 'form' | 'whatsapp';
  do_not_contact: boolean;
  do_not_call: boolean;
  ai_enabled_override?: boolean | null;
  ai_state: AIState;
  ai_last_message_at?: string;
  won_lost_reason?: string;
  next_contact_date?: string;
  // AI engagement fields
  last_ai_contact_at?: string;
  ai_engagement_score?: number;
  preferred_channel?: string;
  voice_call_opt_in?: boolean;
  // Joined fields
  assigned_user?: User;
}

export interface Contact {
  id: string;
  created_at: string;
  full_name: string;
  phone: string;
  email?: string;
  nationality?: string;
  language?: string;
  tags?: string[];
}

export interface Company {
  id: string;
  name: string;
  industry?: string;
  contact_person_id?: string;
}

export interface Deal {
  id: string;
  created_at: string;
  updated_at: string;
  lead_id?: string;
  contact_id?: string;
  deal_name: string;
  stage: DealStage;
  value?: number;
  probability?: number;
  expected_close_date?: string;
  assigned_to?: string;
  // Joined fields
  lead?: Lead;
  assigned_user?: User;
}

export interface Activity {
  id: string;
  created_at: string;
  lead_id?: string;
  deal_id?: string;
  type: ActivityType;
  title: string;
  body?: string;
  due_date?: string;
  completed: boolean;
  created_by?: string;
  created_by_type: CreatedByType;
  provider_message_id?: string;
  metadata?: Record<string, unknown>;
  // Joined fields
  creator?: User;
}

export interface Template {
  id: string;
  created_at: string;
  type: 'email' | 'whatsapp';
  title: string;
  content: string;
  is_active: boolean;
}

export interface Brochure {
  id: string;
  created_at: string;
  title: string;
  description?: string;
  file_url: string;
  file_type: 'pdf' | 'image' | 'link';
  category: BrochureCategory;
  tags?: string[];
  is_often_used: boolean;
  is_active: boolean;
}

export interface QuickMessage {
  id: string;
  created_at: string;
  channel: 'whatsapp' | 'email';
  title: string;
  message: string;
  is_often_used: boolean;
  tags?: string[];
  is_active: boolean;
}

export interface Property {
  id: string;
  created_at: string;
  project_name: string;
  developer?: string;
  location?: string;
  unit_type?: string;
  starting_price?: number;
  handover_date?: string;
  payment_plan?: string;
  status: PropertyStatus;
  notes?: string;
}

export interface Setting {
  key: string;
  value_json: Record<string, unknown>;
}

export interface IntegrationLog {
  id: string;
  created_at: string;
  provider: 'meta' | 'google' | 'whatsapp' | 'twilio' | 'email' | 'webhook' | 'chat';
  event_type: string;
  status: 'success' | 'fail';
  message?: string;
  payload_preview?: Record<string, unknown>;
}

// Dashboard KPIs
export interface DashboardKPIs {
  newLeadsToday: number;
  avgResponseTime: number;
  leadsNotAnsweredIn3Min: number;
  pipelineTotalValue: number;
  wonDealsThisMonth: number;
  agentPerformance: {
    userId: string;
    userName: string;
    leadsHandled: number;
    dealsWon: number;
  }[];
}