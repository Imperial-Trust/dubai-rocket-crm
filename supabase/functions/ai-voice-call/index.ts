import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface VoiceCallRequest {
  leadId: string;
  agentId?: string; // ElevenLabs agent ID
  phoneNumber?: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const ELEVENLABS_API_KEY = Deno.env.get('ELEVENLABS_API_KEY');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!ELEVENLABS_API_KEY) {
      console.error('Missing ELEVENLABS_API_KEY');
      return new Response(
        JSON.stringify({ error: 'ElevenLabs API key not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { leadId, agentId, phoneNumber }: VoiceCallRequest = await req.json();

    if (!leadId) {
      return new Response(
        JSON.stringify({ error: 'Lead ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch lead details
    const { data: lead, error: leadError } = await supabase
      .from('leads')
      .select('*')
      .eq('id', leadId)
      .single();

    if (leadError || !lead) {
      console.error('Lead not found:', leadError);
      return new Response(
        JSON.stringify({ error: 'Lead not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if lead has opted out of calls
    if (lead.do_not_call || lead.do_not_contact) {
      return new Response(
        JSON.stringify({ error: 'Lead has opted out of calls' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const targetPhone = phoneNumber || lead.phone;
    if (!targetPhone) {
      return new Response(
        JSON.stringify({ error: 'No phone number available for this lead' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create interaction record
    const { data: interaction, error: interactionError } = await supabase
      .from('ai_channel_interactions')
      .insert({
        lead_id: leadId,
        channel: 'voice',
        direction: 'outbound',
        status: 'pending',
        ai_model: 'elevenlabs-conversational',
        metadata: {
          phone_number: targetPhone,
          lead_name: lead.full_name,
          lead_status: lead.status,
          lead_temperature: lead.temperature,
        }
      })
      .select()
      .single();

    if (interactionError) {
      console.error('Failed to create interaction:', interactionError);
    }

    // Get signed URL for ElevenLabs conversation
    // Note: For actual phone calls, you'd use Twilio + ElevenLabs
    // This creates a conversation token for the web-based voice agent
    const defaultAgentId = agentId || Deno.env.get('ELEVENLABS_AGENT_ID');
    
    if (!defaultAgentId) {
      // Return info about setting up the agent
      return new Response(
        JSON.stringify({ 
          success: true,
          message: 'AI Voice system ready. Please configure your ElevenLabs Agent ID.',
          interactionId: interaction?.id,
          leadInfo: {
            name: lead.full_name,
            phone: targetPhone,
            status: lead.status,
          },
          setup_instructions: {
            step1: 'Go to https://elevenlabs.io/conversational-ai',
            step2: 'Create an AI Agent with your voice and real estate script',
            step3: 'Copy the Agent ID and add it as ELEVENLABS_AGENT_ID secret',
            step4: 'For phone calls, integrate with Twilio SIP trunking',
          }
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get conversation token for the agent
    const tokenResponse = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${defaultAgentId}`,
      {
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
        },
      }
    );

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error('ElevenLabs token error:', errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to initialize voice call', details: errorText }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { signed_url } = await tokenResponse.json();

    // Update interaction status
    if (interaction) {
      await supabase
        .from('ai_channel_interactions')
        .update({ status: 'in_progress' })
        .eq('id', interaction.id);
    }

    // Log activity
    await supabase.from('activities').insert({
      lead_id: leadId,
      type: 'ai_call',
      title: 'AI Voice Call Initiated',
      body: `AI voice agent call initiated to ${targetPhone}`,
      created_by_type: 'system',
    });

    // Update lead's last AI contact
    await supabase
      .from('leads')
      .update({ last_ai_contact_at: new Date().toISOString() })
      .eq('id', leadId);

    console.log(`AI voice call initiated for lead ${leadId} to ${targetPhone}`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        signedUrl: signed_url,
        interactionId: interaction?.id,
        leadInfo: {
          name: lead.full_name,
          phone: targetPhone,
          status: lead.status,
          temperature: lead.temperature,
          preferences: {
            area: lead.preferred_area,
            unitType: lead.preferred_unit_type,
            budgetMin: lead.budget_min,
            budgetMax: lead.budget_max,
          }
        }
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in ai-voice-call function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);
