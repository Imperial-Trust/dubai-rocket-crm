import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface CallRequest {
  leadId: string;
  to: string;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const ELEVENLABS_API_KEY = Deno.env.get('ELEVENLABS_API_KEY');
    const ELEVENLABS_AGENT_ID = Deno.env.get('ELEVENLABS_AGENT_ID');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY is not configured');
    if (!ELEVENLABS_AGENT_ID) throw new Error('ELEVENLABS_AGENT_ID is not configured');

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { leadId, to }: CallRequest = await req.json();

    if (!leadId || !to) {
      return new Response(
        JSON.stringify({ error: 'leadId and to (phone number) are required' }),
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
      return new Response(
        JSON.stringify({ error: 'Lead not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check opt-out status
    if (lead.voice_call_opt_in === false || lead.do_not_call || lead.do_not_contact) {
      return new Response(
        JSON.stringify({ error: 'Lead has opted out of voice calls' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Log the interaction
    const { data: interaction, error: interactionError } = await supabase
      .from('ai_channel_interactions')
      .insert({
        lead_id: leadId,
        channel: 'voice',
        direction: 'outbound',
        status: 'pending',
        ai_model: 'elevenlabs-native',
        metadata: {
          to_number: to,
          lead_name: lead.full_name,
        },
      })
      .select()
      .single();

    if (interactionError) {
      console.error('Failed to log interaction:', interactionError);
    }

    console.log('Initiating ElevenLabs outbound call to:', to, 'Agent:', ELEVENLABS_AGENT_ID);

    // Use ElevenLabs native Twilio integration API to initiate the outbound call
    // This is the correct endpoint for outbound calling
    const elevenLabsResponse = await fetch(
      `https://api.elevenlabs.io/v1/convai/agents/${ELEVENLABS_AGENT_ID}/initiate-call`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone_number: to,
          first_message: `Hello, this is an AI assistant from Imperial Trust Real Estate. I'm calling to follow up on your property inquiry about ${lead.preferred_area || 'Dubai'}. How can I help you today?`,
        }),
      }
    );

    if (!elevenLabsResponse.ok) {
      const errorText = await elevenLabsResponse.text();
      console.error('ElevenLabs API error:', errorText);
      
      if (interaction?.id) {
        await supabase
          .from('ai_channel_interactions')
          .update({ 
            status: 'failed', 
            metadata: { 
              error: errorText,
              error_code: elevenLabsResponse.status,
            } 
          })
          .eq('id', interaction.id);
      }
      
      return new Response(
        JSON.stringify({ error: 'Failed to initiate call', details: errorText }),
        { status: elevenLabsResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const callData = await elevenLabsResponse.json();
    console.log('ElevenLabs outbound call initiated:', callData);

    // Update interaction with call details
    if (interaction?.id) {
      await supabase
        .from('ai_channel_interactions')
        .update({ 
          status: 'in_progress',
          elevenlabs_conversation_id: callData.call_id || callData.conversation_id,
          metadata: { 
            to_number: to,
            lead_name: lead.full_name,
            elevenlabs_call_id: callData.call_id || callData.conversation_id,
          },
        })
        .eq('id', interaction.id);
    }

    // Update lead's last AI contact
    await supabase
      .from('leads')
      .update({ last_ai_contact_at: new Date().toISOString() })
      .eq('id', leadId);

    // Log activity
    await supabase.from('activities').insert({
      lead_id: leadId,
      type: 'call',
      title: '📞 AI Voice Call Initiated',
      body: `Outbound AI call to ${to} started`,
      created_by_type: 'AI',
    });

    return new Response(
      JSON.stringify({ 
        success: true, 
        callId: callData.call_id || callData.conversation_id,
        interactionId: interaction?.id,
        message: 'AI call initiated successfully via ElevenLabs',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in twilio-ai-call:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
