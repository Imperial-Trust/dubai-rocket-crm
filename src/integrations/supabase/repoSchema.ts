// Snapshot of the schema defined by supabase/migrations, for tables and columns the live database does not have yet.
// Delete this file and repoClient.ts once the generated types.ts includes them.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      calling_policy: {
        Row: {
          id: number
          call_window_start: string
          call_window_end: string
          use_destination_time_zone: boolean
          default_time_zone: string
          time_zone_overrides: Json
          allowed_weekdays: number[]
          blocked_periods: Json
          blocked_dates: string[]
          max_attempts_per_day: number | null
          max_attempts_per_week: number | null
          cap_period: string
          consent_required_purposes: string[]
          recording_enabled: boolean
          disclosure_text: string
          objection_action: string
          delete_recording_on_objection: boolean
          recording_retention_days: number
          staff_numbers_bypass: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          call_window_start?: string
          call_window_end?: string
          use_destination_time_zone?: boolean
          default_time_zone?: string
          time_zone_overrides?: Json
          allowed_weekdays?: number[]
          blocked_periods?: Json
          blocked_dates?: string[]
          max_attempts_per_day?: number | null
          max_attempts_per_week?: number | null
          cap_period?: string
          consent_required_purposes?: string[]
          recording_enabled?: boolean
          disclosure_text?: string
          objection_action?: string
          delete_recording_on_objection?: boolean
          recording_retention_days?: number
          staff_numbers_bypass?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          call_window_start?: string
          call_window_end?: string
          use_destination_time_zone?: boolean
          default_time_zone?: string
          time_zone_overrides?: Json
          allowed_weekdays?: number[]
          blocked_periods?: Json
          blocked_dates?: string[]
          max_attempts_per_day?: number | null
          max_attempts_per_week?: number | null
          cap_period?: string
          consent_required_purposes?: string[]
          recording_enabled?: boolean
          disclosure_text?: string
          objection_action?: string
          delete_recording_on_objection?: boolean
          recording_retention_days?: number
          staff_numbers_bypass?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      calling_policy_history: {
        Row: {
          id: number
          changed_at: string
          changed_by: string | null
          old_row: Json | null
          new_row: Json | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          changed_at?: string
          changed_by?: string | null
          old_row?: Json | null
          new_row?: Json | null
        }
        Update: {
          id?: number
          changed_at?: string
          changed_by?: string | null
          old_row?: Json | null
          new_row?: Json | null
        }
        Relationships: []
      }
      job_runs: {
        Row: {
          id: string
          job: string
          started_at: string
          finished_at: string | null
          status: "ok" | "error"
          duration_ms: number | null
          summary: Json | null
          error: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          job: string
          started_at?: string
          finished_at?: string | null
          status: "ok" | "error"
          duration_ms?: number | null
          summary?: Json | null
          error?: string | null
        }
        Update: {
          id?: string
          job?: string
          started_at?: string
          finished_at?: string | null
          status?: "ok" | "error"
          duration_ms?: number | null
          summary?: Json | null
          error?: string | null
        }
        Relationships: []
      }
      system_alerts: {
        Row: {
          id: string
          created_at: string
          source: string
          severity: "info" | "warning" | "critical"
          title: string
          detail: string | null
          resolved_at: string | null
          resolved_by: string | null
          occurrences: number
          last_seen_at: string
          last_notified_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          created_at?: string
          source: string
          severity: "info" | "warning" | "critical"
          title: string
          detail?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          occurrences?: number
          last_seen_at?: string
          last_notified_at?: string | null
        }
        Update: {
          id?: string
          created_at?: string
          source?: string
          severity?: "info" | "warning" | "critical"
          title?: string
          detail?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          occurrences?: number
          last_seen_at?: string
          last_notified_at?: string | null
        }
        Relationships: []
      }
      deals: {
        Row: {
          id: string
          lead_id: string | null
          title: string
          deal_type: string
          stage: string
          value_aed: number | null
          commission_pct: number | null
          expected_close: string | null
          community: string | null
          next_step: string | null
          next_step_due: string | null
          lost_reason: string | null
          owner_id: string | null
          stage_changed_at: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          lead_id?: string | null
          title: string
          deal_type?: string
          stage?: string
          value_aed?: number | null
          commission_pct?: number | null
          expected_close?: string | null
          community?: string | null
          next_step?: string | null
          next_step_due?: string | null
          lost_reason?: string | null
          owner_id?: string | null
          stage_changed_at?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          lead_id?: string | null
          title?: string
          deal_type?: string
          stage?: string
          value_aed?: number | null
          commission_pct?: number | null
          expected_close?: string | null
          community?: string | null
          next_step?: string | null
          next_step_due?: string | null
          lost_reason?: string | null
          owner_id?: string | null
          stage_changed_at?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deals_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          id: string
          name: string
          developer: string | null
          community: string | null
          handover_quarter: string | null
          starting_price_aed: number | null
          payment_plan: Json | null
          units_available: number | null
          status: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          developer?: string | null
          community?: string | null
          handover_quarter?: string | null
          starting_price_aed?: number | null
          payment_plan?: Json | null
          units_available?: number | null
          status?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          developer?: string | null
          community?: string | null
          handover_quarter?: string | null
          starting_price_aed?: number | null
          payment_plan?: Json | null
          units_available?: number | null
          status?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      properties: {
        Row: {
          id: string
          reference: string | null
          listing_type: string
          project_id: string | null
          community: string | null
          building: string | null
          unit_number: string | null
          property_type: string
          bedrooms: number | null
          size_sqft: number | null
          price_aed: number | null
          status: string
          trakheesi_permit: string | null
          permit_expires: string | null
          listing_agent_id: string | null
          description: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          reference?: string | null
          listing_type?: string
          project_id?: string | null
          community?: string | null
          building?: string | null
          unit_number?: string | null
          property_type?: string
          bedrooms?: number | null
          size_sqft?: number | null
          price_aed?: number | null
          status?: string
          trakheesi_permit?: string | null
          permit_expires?: string | null
          listing_agent_id?: string | null
          description?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          reference?: string | null
          listing_type?: string
          project_id?: string | null
          community?: string | null
          building?: string | null
          unit_number?: string | null
          property_type?: string
          bedrooms?: number | null
          size_sqft?: number | null
          price_aed?: number | null
          status?: string
          trakheesi_permit?: string | null
          permit_expires?: string | null
          listing_agent_id?: string | null
          description?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "properties_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      brochures: {
        Row: {
          id: string
          title: string
          language: string
          project_id: string | null
          property_id: string | null
          storage_path: string
          created_by: string | null
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          title: string
          language?: string
          project_id?: string | null
          property_id?: string | null
          storage_path: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          title?: string
          language?: string
          project_id?: string | null
          property_id?: string | null
          storage_path?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "brochures_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brochures_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          id: string
          channel: string
          name: string
          language: string
          subject: string | null
          body: string
          whatsapp_template_name: string | null
          shared: boolean
          created_by: string | null
          created_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          channel: string
          name: string
          language?: string
          subject?: string | null
          body: string
          whatsapp_template_name?: string | null
          shared?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          channel?: string
          name?: string
          language?: string
          subject?: string | null
          body?: string
          whatsapp_template_name?: string | null
          shared?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      portal_lead_events: {
        Row: {
          id: string
          portal: string
          portal_lead_id: string
          via: string
          received_at: string
          lead_id: string | null
          listing_ref: string | null
          raw_payload: Json | null
          status: string
          error: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          portal: string
          portal_lead_id: string
          via: string
          received_at?: string
          lead_id?: string | null
          listing_ref?: string | null
          raw_payload?: Json | null
          status?: string
          error?: string | null
        }
        Update: {
          id?: string
          portal?: string
          portal_lead_id?: string
          via?: string
          received_at?: string
          lead_id?: string | null
          listing_ref?: string | null
          raw_payload?: Json | null
          status?: string
          error?: string | null
        }
        Relationships: []
      }
      integration_status: {
        Row: {
          provider: string
          ok: boolean | null
          last_success_at: string | null
          last_error: string | null
          last_error_at: string | null
          checked_at: string
        }
        ComputedFields: never
        Insert: {
          provider: string
          ok?: boolean | null
          last_success_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          checked_at?: string
        }
        Update: {
          provider?: string
          ok?: boolean | null
          last_success_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          checked_at?: string
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          key: string
          value: Json
          updated_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          key: string
          value?: Json
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          key?: string
          value?: Json
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          user_id: string
          notifications: Json
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          user_id?: string
          notifications?: Json
          updated_at?: string
        }
        Update: {
          user_id?: string
          notifications?: Json
          updated_at?: string
        }
        Relationships: []
      }
      saved_lead_views: {
        Row: {
          id: string
          user_id: string
          name: string
          filters: Json
          shared: boolean
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          user_id?: string
          name: string
          filters?: Json
          shared?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          filters?: Json
          shared?: boolean
          created_at?: string
        }
        Relationships: []
      }
      activities: {
        Row: {
          body: string | null
          completed: boolean
          created_at: string
          created_by: string | null
          created_by_type: string | null
          due_date: string | null
          id: string
          lead_id: string | null
          metadata: Json | null
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          completed?: boolean
          created_at?: string
          created_by?: string | null
          created_by_type?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          title: string
          type: string
        }
        Update: {
          body?: string | null
          completed?: boolean
          created_at?: string
          created_by?: string | null
          created_by_type?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_call_results: {
        Row: {
          asking_price: number | null
          asking_price_currency: string | null
          call_summary: string | null
          created_at: string
          do_not_contact: boolean
          existing_offers: string | null
          human_handoff_reason: string | null
          human_handoff_required: boolean
          id: string
          interaction_id: string | null
          lead_id: string | null
          lead_temperature: string | null
          next_action: string | null
          next_action_at: string | null
          objections: Json | null
          openai_session_id: string | null
          raw_result: Json | null
          seller_motivation: string | null
          sentiment: string | null
          urgency: string | null
        }
        ComputedFields: never
        Insert: {
          asking_price?: number | null
          asking_price_currency?: string | null
          call_summary?: string | null
          created_at?: string
          do_not_contact?: boolean
          existing_offers?: string | null
          human_handoff_reason?: string | null
          human_handoff_required?: boolean
          id?: string
          interaction_id?: string | null
          lead_id?: string | null
          lead_temperature?: string | null
          next_action?: string | null
          next_action_at?: string | null
          objections?: Json | null
          openai_session_id?: string | null
          raw_result?: Json | null
          seller_motivation?: string | null
          sentiment?: string | null
          urgency?: string | null
        }
        Update: {
          asking_price?: number | null
          asking_price_currency?: string | null
          call_summary?: string | null
          created_at?: string
          do_not_contact?: boolean
          existing_offers?: string | null
          human_handoff_reason?: string | null
          human_handoff_required?: boolean
          id?: string
          interaction_id?: string | null
          lead_id?: string | null
          lead_temperature?: string | null
          next_action?: string | null
          next_action_at?: string | null
          objections?: Json | null
          openai_session_id?: string | null
          raw_result?: Json | null
          seller_motivation?: string | null
          sentiment?: string | null
          urgency?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_call_results_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_channel_interactions: {
        Row: {
          ai_model: string | null
          call_duration_seconds: number | null
          channel: string
          completed_at: string | null
          created_at: string
          direction: string
          elevenlabs_conversation_id: string | null
          id: string
          lead_id: string | null
          metadata: Json | null
          sentiment: string | null
          status: string
          summary: string | null
          transcript: string | null
          transcript_segments: Json | null
        }
        ComputedFields: never
        Insert: {
          ai_model?: string | null
          call_duration_seconds?: number | null
          channel: string
          completed_at?: string | null
          created_at?: string
          direction: string
          elevenlabs_conversation_id?: string | null
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          sentiment?: string | null
          status?: string
          summary?: string | null
          transcript?: string | null
          transcript_segments?: Json | null
        }
        Update: {
          ai_model?: string | null
          call_duration_seconds?: number | null
          channel?: string
          completed_at?: string | null
          created_at?: string
          direction?: string
          elevenlabs_conversation_id?: string | null
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          sentiment?: string | null
          status?: string
          summary?: string | null
          transcript?: string | null
          transcript_segments?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_channel_interactions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_email_sequences: {
        Row: {
          created_at: string
          current_step: number
          id: string
          lead_id: string | null
          next_email_at: string | null
          sequence_type: string
          status: string
          total_steps: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_step?: number
          id?: string
          lead_id?: string | null
          next_email_at?: string | null
          sequence_type: string
          status?: string
          total_steps?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_step?: number
          id?: string
          lead_id?: string | null
          next_email_at?: string | null
          sequence_type?: string
          status?: string
          total_steps?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_email_sequences_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_orchestration_log: {
        Row: {
          confidence_score: number | null
          created_at: string
          decision: string
          executed: boolean | null
          id: string
          lead_id: string | null
          reasoning: string | null
          selected_channel: string | null
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          created_at?: string
          decision: string
          executed?: boolean | null
          id?: string
          lead_id?: string | null
          reasoning?: string | null
          selected_channel?: string | null
        }
        Update: {
          confidence_score?: number | null
          created_at?: string
          decision?: string
          executed?: boolean | null
          id?: string
          lead_id?: string | null
          reasoning?: string | null
          selected_channel?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_orchestration_log_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      answered_numbers: {
        Row: {
          campaign_id: string | null
          contact_id: string | null
          first_answered_at: string
          phone_normalized: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          contact_id?: string | null
          first_answered_at?: string
          phone_normalized: string
        }
        Update: {
          campaign_id?: string | null
          contact_id?: string | null
          first_answered_at?: string
          phone_normalized?: string
        }
        Relationships: []
      }
      calendar_event_reminders: {
        Row: {
          channel: string
          created_at: string
          event_id: string
          id: string
          remind_at: string
          reminder_offset: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          event_id: string
          id?: string
          remind_at: string
          reminder_offset: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          channel?: string
          created_at?: string
          event_id?: string
          id?: string
          remind_at?: string
          reminder_offset?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_event_reminders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          created_at: string
          created_by: string
          end_time: string | null
          event_date: string
          event_time: string
          id: string
          lead_id: string | null
          notes: string | null
          repeat_type: string
          title: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          end_time?: string | null
          event_date: string
          event_time: string
          id?: string
          lead_id?: string | null
          notes?: string | null
          repeat_type?: string
          title: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          end_time?: string | null
          event_date?: string
          event_time?: string
          id?: string
          lead_id?: string | null
          notes?: string | null
          repeat_type?: string
          title?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      call_campaigns: {
        Row: {
          consent_confirmed: boolean
          consent_confirmed_at: string | null
          consent_confirmed_by: string | null
          ai_model: string | null
          ai_provider: string
          ai_voice: string | null
          ai_voice_id: string | null
          backend_checked_at: string | null
          backend_error: string | null
          backend_error_at: string | null
          brief: NonNullable<Json>
          completed_at: string | null
          concurrency: number
          created_at: string
          created_by: string
          id: string
          last_call_started_at: string | null
          max_attempts: number
          name: string
          purpose: string
          purpose_custom: string | null
          retry_hours: number
          retry_schedule_hours: number[]
          session_call_limit: number | null
          session_calls_made: number
          speaking_style: string
          started_at: string | null
          status: string
          updated_at: string
          voice_settings: NonNullable<Json>
          wait_seconds: number
          wrapup_seconds: number
        }
        ComputedFields: never
        Insert: {
          consent_confirmed?: boolean
          consent_confirmed_at?: string | null
          consent_confirmed_by?: string | null
          ai_model?: string | null
          ai_provider?: string
          ai_voice?: string | null
          ai_voice_id?: string | null
          backend_checked_at?: string | null
          backend_error?: string | null
          backend_error_at?: string | null
          brief?: NonNullable<Json>
          completed_at?: string | null
          concurrency?: number
          created_at?: string
          created_by: string
          id?: string
          last_call_started_at?: string | null
          max_attempts?: number
          name: string
          purpose?: string
          purpose_custom?: string | null
          retry_hours?: number
          retry_schedule_hours?: number[]
          session_call_limit?: number | null
          session_calls_made?: number
          speaking_style?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          voice_settings?: NonNullable<Json>
          wait_seconds?: number
          wrapup_seconds?: number
        }
        Update: {
          consent_confirmed?: boolean
          consent_confirmed_at?: string | null
          consent_confirmed_by?: string | null
          ai_model?: string | null
          ai_provider?: string
          ai_voice?: string | null
          ai_voice_id?: string | null
          backend_checked_at?: string | null
          backend_error?: string | null
          backend_error_at?: string | null
          brief?: NonNullable<Json>
          completed_at?: string | null
          concurrency?: number
          created_at?: string
          created_by?: string
          id?: string
          last_call_started_at?: string | null
          max_attempts?: number
          name?: string
          purpose?: string
          purpose_custom?: string | null
          retry_hours?: number
          retry_schedule_hours?: number[]
          session_call_limit?: number | null
          session_calls_made?: number
          speaking_style?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          voice_settings?: NonNullable<Json>
          wait_seconds?: number
          wrapup_seconds?: number
        }
        Relationships: []
      }
      callbacks: {
        Row: {
          callback_time: string
          completed: boolean
          created_at: string
          created_by: string | null
          id: string
          lead_id: string
          notes: string | null
          synced_to_external: boolean | null
        }
        ComputedFields: never
        Insert: {
          callback_time: string
          completed?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id: string
          notes?: string | null
          synced_to_external?: boolean | null
        }
        Update: {
          callback_time?: string
          completed?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id?: string
          notes?: string | null
          synced_to_external?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "callbacks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_call_attempts: {
        Row: {
          phone_normalized: string | null
          ai_summary: Json | null
          call_sid: string | null
          campaign_id: string
          contact_id: string
          duration_seconds: number | null
          ended_at: string | null
          error: string | null
          id: string
          interaction_id: string | null
          outcome: string | null
          recording_deleted_at: string | null
          recording_expires_at: string | null
          recording_saved: boolean
          recording_saved_at: string | null
          recording_saved_by: string | null
          recording_sid: string | null
          recording_url: string | null
          started_at: string
          state: string
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          phone_normalized?: string | null
          ai_summary?: Json | null
          call_sid?: string | null
          campaign_id: string
          contact_id: string
          duration_seconds?: number | null
          ended_at?: string | null
          error?: string | null
          id?: string
          interaction_id?: string | null
          outcome?: string | null
          recording_deleted_at?: string | null
          recording_expires_at?: string | null
          recording_saved?: boolean
          recording_saved_at?: string | null
          recording_saved_by?: string | null
          recording_sid?: string | null
          recording_url?: string | null
          started_at?: string
          state?: string
          summary?: string | null
        }
        Update: {
          phone_normalized?: string | null
          ai_summary?: Json | null
          call_sid?: string | null
          campaign_id?: string
          contact_id?: string
          duration_seconds?: number | null
          ended_at?: string | null
          error?: string | null
          id?: string
          interaction_id?: string | null
          outcome?: string | null
          recording_deleted_at?: string | null
          recording_expires_at?: string | null
          recording_saved?: boolean
          recording_saved_at?: string | null
          recording_saved_by?: string | null
          recording_sid?: string | null
          recording_url?: string | null
          started_at?: string
          state?: string
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_call_attempts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "call_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_call_attempts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "campaign_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_contacts: {
        Row: {
          attempts: number
          call_priority: number
          campaign_id: string
          created_at: string
          do_not_contact: boolean
          duplicate_approved: boolean
          extra: NonNullable<Json>
          full_name: string | null
          id: string
          last_attempt_at: string | null
          last_outcome: string | null
          lead_id: string | null
          notes: string | null
          phone: string
          phone_normalized: string
          property: NonNullable<Json>
          redial_requested: boolean
          result: string | null
          status: string
          updated_at: string
          upload_seq: number | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          call_priority?: number
          campaign_id: string
          created_at?: string
          do_not_contact?: boolean
          duplicate_approved?: boolean
          extra?: NonNullable<Json>
          full_name?: string | null
          id?: string
          last_attempt_at?: string | null
          last_outcome?: string | null
          lead_id?: string | null
          notes?: string | null
          phone: string
          phone_normalized: string
          property?: NonNullable<Json>
          redial_requested?: boolean
          result?: string | null
          status?: string
          updated_at?: string
          upload_seq?: number | null
        }
        Update: {
          attempts?: number
          call_priority?: number
          campaign_id?: string
          created_at?: string
          do_not_contact?: boolean
          duplicate_approved?: boolean
          extra?: NonNullable<Json>
          full_name?: string | null
          id?: string
          last_attempt_at?: string | null
          last_outcome?: string | null
          lead_id?: string | null
          notes?: string | null
          phone?: string
          phone_normalized?: string
          property?: NonNullable<Json>
          redial_requested?: boolean
          result?: string | null
          status?: string
          updated_at?: string
          upload_seq?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_contacts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "call_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_contacts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_imports: {
        Row: {
          column_mapping: Json | null
          created_at: string
          created_by: string
          duplicates_skipped: number | null
          error_log: Json | null
          errors: number | null
          file_name: string
          id: string
          new_leads_created: number | null
          processed_rows: number | null
          status: string
          total_rows: number | null
        }
        ComputedFields: never
        Insert: {
          column_mapping?: Json | null
          created_at?: string
          created_by: string
          duplicates_skipped?: number | null
          error_log?: Json | null
          errors?: number | null
          file_name: string
          id?: string
          new_leads_created?: number | null
          processed_rows?: number | null
          status?: string
          total_rows?: number | null
        }
        Update: {
          column_mapping?: Json | null
          created_at?: string
          created_by?: string
          duplicates_skipped?: number | null
          error_log?: Json | null
          errors?: number | null
          file_name?: string
          id?: string
          new_leads_created?: number | null
          processed_rows?: number | null
          status?: string
          total_rows?: number | null
        }
        Relationships: []
      }
      contact_opt_outs: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          phone_normalized: string
          reason: string | null
          source: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          phone_normalized: string
          reason?: string | null
          source?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          phone_normalized?: string
          reason?: string | null
          source?: string | null
        }
        Relationships: []
      }
      departments: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      dld_lookup_cache: {
        Row: {
          cache_key: string
          created_at: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          result: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          created_at?: string
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      email_campaigns: {
        Row: {
          body_html: string | null
          body_text: string | null
          bounced_count: number | null
          clicked_count: number | null
          completed_at: string | null
          created_at: string
          created_by: string
          id: string
          name: string
          opened_count: number | null
          scheduled_at: string | null
          sent_count: number | null
          started_at: string | null
          status: string
          subject: string
          total_recipients: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_html?: string | null
          body_text?: string | null
          bounced_count?: number | null
          clicked_count?: number | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          name: string
          opened_count?: number | null
          scheduled_at?: string | null
          sent_count?: number | null
          started_at?: string | null
          status?: string
          subject: string
          total_recipients?: number | null
          updated_at?: string
        }
        Update: {
          body_html?: string | null
          body_text?: string | null
          bounced_count?: number | null
          clicked_count?: number | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          opened_count?: number | null
          scheduled_at?: string | null
          sent_count?: number | null
          started_at?: string | null
          status?: string
          subject?: string
          total_recipients?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      email_events: {
        Row: {
          created_at: string
          email_id: string | null
          event_type: string
          id: string
          metadata: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_id?: string | null
          event_type: string
          id?: string
          metadata?: Json | null
        }
        Update: {
          created_at?: string
          email_id?: string | null
          event_type?: string
          id?: string
          metadata?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "email_events_email_id_fkey"
            columns: ["email_id"]
            isOneToOne: false
            referencedRelation: "emails"
            referencedColumns: ["id"]
          },
        ]
      }
      email_queue: {
        Row: {
          body_html: string | null
          body_text: string | null
          campaign_id: string | null
          created_at: string
          created_by: string
          error_message: string | null
          from_address: string
          from_name: string | null
          id: string
          lead_id: string | null
          resend_message_id: string | null
          scheduled_at: string | null
          sent_at: string | null
          status: string
          subject: string
          to_address: string
          to_name: string | null
        }
        ComputedFields: never
        Insert: {
          body_html?: string | null
          body_text?: string | null
          campaign_id?: string | null
          created_at?: string
          created_by: string
          error_message?: string | null
          from_address: string
          from_name?: string | null
          id?: string
          lead_id?: string | null
          resend_message_id?: string | null
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject: string
          to_address: string
          to_name?: string | null
        }
        Update: {
          body_html?: string | null
          body_text?: string | null
          campaign_id?: string | null
          created_at?: string
          created_by?: string
          error_message?: string | null
          from_address?: string
          from_name?: string | null
          id?: string
          lead_id?: string | null
          resend_message_id?: string | null
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          to_address?: string
          to_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_queue_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "email_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_queue_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      emails: {
        Row: {
          attachments: Json | null
          body_html: string | null
          body_text: string | null
          bounced_at: string | null
          campaign_id: string | null
          clicked_at: string | null
          created_at: string
          delivered_at: string | null
          direction: string
          from_address: string
          from_name: string | null
          id: string
          in_reply_to: string | null
          lead_id: string | null
          opened_at: string | null
          read_at: string | null
          resend_message_id: string | null
          sent_by: string | null
          status: string
          subject: string
          thread_id: string | null
          to_address: string
          to_name: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: Json | null
          body_html?: string | null
          body_text?: string | null
          bounced_at?: string | null
          campaign_id?: string | null
          clicked_at?: string | null
          created_at?: string
          delivered_at?: string | null
          direction?: string
          from_address: string
          from_name?: string | null
          id?: string
          in_reply_to?: string | null
          lead_id?: string | null
          opened_at?: string | null
          read_at?: string | null
          resend_message_id?: string | null
          sent_by?: string | null
          status?: string
          subject: string
          thread_id?: string | null
          to_address: string
          to_name?: string | null
        }
        Update: {
          attachments?: Json | null
          body_html?: string | null
          body_text?: string | null
          bounced_at?: string | null
          campaign_id?: string | null
          clicked_at?: string | null
          created_at?: string
          delivered_at?: string | null
          direction?: string
          from_address?: string
          from_name?: string | null
          id?: string
          in_reply_to?: string | null
          lead_id?: string | null
          opened_at?: string | null
          read_at?: string | null
          resend_message_id?: string | null
          sent_by?: string | null
          status?: string
          subject?: string
          thread_id?: string | null
          to_address?: string
          to_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emails_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "email_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emails_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      inbound_calls: {
        Row: {
          call_sid: string
          campaign_id: string | null
          contact_id: string | null
          contact_name: string | null
          created_at: string
          duration_seconds: number | null
          from_normalized: string | null
          from_number: string
          handled: boolean
          id: string
          recording_url: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          call_sid: string
          campaign_id?: string | null
          contact_id?: string | null
          contact_name?: string | null
          created_at?: string
          duration_seconds?: number | null
          from_normalized?: string | null
          from_number: string
          handled?: boolean
          id?: string
          recording_url?: string | null
          status?: string
        }
        Update: {
          call_sid?: string
          campaign_id?: string | null
          contact_id?: string | null
          contact_name?: string | null
          created_at?: string
          duration_seconds?: number | null
          from_normalized?: string | null
          from_number?: string
          handled?: boolean
          id?: string
          recording_url?: string | null
          status?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          ai_enabled_override: boolean | null
          ai_engagement_score: number | null
          ai_state: string | null
          answered_at: string | null
          answered_by: string | null
          assigned_to: string | null
          budget_max: number | null
          budget_min: number | null
          created_at: string
          created_by: string | null
          do_not_call: boolean | null
          do_not_contact: boolean | null
          email: string | null
          full_name: string
          id: string
          language: string | null
          last_activity_at: string | null
          last_ai_contact_at: string | null
          lead_notes: string | null
          nationality: string | null
          next_contact_date: string | null
          phone: string
          portal: string | null
          portal_lead_id: string | null
          preferred_area: string | null
          preferred_channel: string | null
          preferred_unit_type: string | null
          purpose: string | null
          source: string
          source_campaign: string | null
          status: string
          tags: string[] | null
          temperature: string | null
          updated_at: string
          voice_call_opt_in: boolean | null
          whatsapp_opt_in: boolean | null
          won_lost_reason: string | null
        }
        ComputedFields: never
        Insert: {
          ai_enabled_override?: boolean | null
          ai_engagement_score?: number | null
          ai_state?: string | null
          answered_at?: string | null
          answered_by?: string | null
          assigned_to?: string | null
          budget_max?: number | null
          budget_min?: number | null
          created_at?: string
          created_by?: string | null
          do_not_call?: boolean | null
          do_not_contact?: boolean | null
          email?: string | null
          full_name: string
          id?: string
          language?: string | null
          last_activity_at?: string | null
          last_ai_contact_at?: string | null
          lead_notes?: string | null
          nationality?: string | null
          next_contact_date?: string | null
          phone: string
          portal?: string | null
          portal_lead_id?: string | null
          preferred_area?: string | null
          preferred_channel?: string | null
          preferred_unit_type?: string | null
          purpose?: string | null
          source?: string
          source_campaign?: string | null
          status?: string
          tags?: string[] | null
          temperature?: string | null
          updated_at?: string
          voice_call_opt_in?: boolean | null
          whatsapp_opt_in?: boolean | null
          won_lost_reason?: string | null
        }
        Update: {
          ai_enabled_override?: boolean | null
          ai_engagement_score?: number | null
          ai_state?: string | null
          answered_at?: string | null
          answered_by?: string | null
          assigned_to?: string | null
          budget_max?: number | null
          budget_min?: number | null
          created_at?: string
          created_by?: string | null
          do_not_call?: boolean | null
          do_not_contact?: boolean | null
          email?: string | null
          full_name?: string
          id?: string
          language?: string | null
          last_activity_at?: string | null
          last_ai_contact_at?: string | null
          lead_notes?: string | null
          nationality?: string | null
          next_contact_date?: string | null
          phone?: string
          portal?: string | null
          portal_lead_id?: string | null
          preferred_area?: string | null
          preferred_channel?: string | null
          preferred_unit_type?: string | null
          purpose?: string | null
          source?: string
          source_campaign?: string | null
          status?: string
          tags?: string[] | null
          temperature?: string | null
          updated_at?: string
          voice_call_opt_in?: boolean | null
          whatsapp_opt_in?: boolean | null
          won_lost_reason?: string | null
        }
        Relationships: []
      }
      meeting_reminders: {
        Row: {
          created_at: string
          id: string
          interval_label: string
          meeting_id: string
          remind_at: string
          reminder_type: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          interval_label: string
          meeting_id: string
          remind_at: string
          reminder_type: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          interval_label?: string
          meeting_id?: string
          remind_at?: string
          reminder_type?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_reminders_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          agent_name: string
          cancelled_at: string | null
          created_at: string
          created_by: string
          id: string
          lead_id: string | null
          meeting_date: string
          message: string | null
          status: string
          updated_at: string
          with_reminder: boolean
          zoom_link: string | null
        }
        ComputedFields: never
        Insert: {
          agent_name: string
          cancelled_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          lead_id?: string | null
          meeting_date: string
          message?: string | null
          status?: string
          updated_at?: string
          with_reminder?: boolean
          zoom_link?: string | null
        }
        Update: {
          agent_name?: string
          cancelled_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          lead_id?: string | null
          meeting_date?: string
          message?: string | null
          status?: string
          updated_at?: string
          with_reminder?: boolean
          zoom_link?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meetings_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          department_id: string | null
          elevenlabs_voice_id: string | null
          elevenlabs_voice_name: string | null
          email: string
          email_signature: string | null
          full_name: string
          id: string
          is_active: boolean
          personal_email: string | null
          phone: string | null
          preferred_language: string | null
          sender_email: string | null
          telegram_chat_id: string | null
          temp_password_set: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          department_id?: string | null
          elevenlabs_voice_id?: string | null
          elevenlabs_voice_name?: string | null
          email: string
          email_signature?: string | null
          full_name: string
          id: string
          is_active?: boolean
          personal_email?: string | null
          phone?: string | null
          preferred_language?: string | null
          sender_email?: string | null
          telegram_chat_id?: string | null
          temp_password_set?: boolean
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          department_id?: string | null
          elevenlabs_voice_id?: string | null
          elevenlabs_voice_name?: string | null
          email?: string
          email_signature?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          personal_email?: string | null
          phone?: string | null
          preferred_language?: string | null
          sender_email?: string | null
          telegram_chat_id?: string | null
          temp_password_set?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_access_lead: {
        Args: { _lead_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_campaign: {
        Args: { _campaign_id: string; _user_id: string }
        Returns: boolean
      }
      get_team_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          department_id: string
          email: string
          full_name: string
          id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      verify_cron_secret: {
        Args: { _name: string; _secret: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "manager" | "agent"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "manager", "agent"],
    },
  },
} as const
