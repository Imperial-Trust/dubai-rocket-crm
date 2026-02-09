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
    const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID');
    const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN');
    const TWILIO_PHONE_NUMBER = Deno.env.get('TWILIO_PHONE_NUMBER');
    const ELEVENLABS_API_KEY = Deno.env.get('ELEVENLABS_API_KEY');
    const ELEVENLABS_AGENT_ID = Deno.env.get('ELEVENLABS_AGENT_ID');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!TWILIO_ACCOUNT_SID) throw new Error('TWILIO_ACCOUNT_SID is not configured');
    if (!TWILIO_AUTH_TOKEN) throw new Error('TWILIO_AUTH_TOKEN is not configured');
    if (!TWILIO_PHONE_NUMBER) throw new Error('TWILIO_PHONE_NUMBER is not configured');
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
        ai_model: 'elevenlabs-twilio',
        metadata: {
          to_number: to,
          from_number: TWILIO_PHONE_NUMBER,
          lead_name: lead.full_name,
        },
      })
      .select()
      .single();

    if (interactionError) {
      console.error('Failed to log interaction:', interactionError);
    }

    // Build the correct ElevenLabs Twilio outbound WebSocket URL
    // Format: wss://api.elevenlabs.io/v1/convai/twilio/outbound
    // With API key and agent_id as stream parameters in TwiML
    const firstName = lead.full_name?.split(' ')[0] || 'there';
    const firstMessage = `Hello ${firstName}, this is an AI assistant from Imperial Trust Real Estate. I'm calling to follow up on your property inquiry. How can I help you today?`;

    console.log('Initiating call with ElevenLabs agent:', ELEVENLABS_AGENT_ID);

    // Create TwiML that connects to ElevenLabs via Media Streams
    // The correct endpoint for Twilio outbound is the /twilio/outbound path
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="wss://api.elevenlabs.io/v1/convai/twilio/outbound">
      <Parameter name="xi-api-key" value="${ELEVENLABS_API_KEY}" />
      <Parameter name="agent_id" value="${ELEVENLABS_AGENT_ID}" />
      <Parameter name="first_message" value="${firstMessage.replace(/"/g, '&quot;')}" />
    </Stream>
  </Connect>
</Response>`;

    // Initiate outbound call via Twilio
    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls.json`;
    
    const callParams = new URLSearchParams({
      To: to,
      From: TWILIO_PHONE_NUMBER,
      Twiml: twiml,
      Record: 'true',
      RecordingStatusCallback: `${SUPABASE_URL}/functions/v1/twilio-recording-webhook`,
      StatusCallback: `${SUPABASE_URL}/functions/v1/twilio-call-status`,
      StatusCallbackEvent: 'initiated ringing answered completed',
    });

    const twilioResponse = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': 'Basic ' + btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: callParams.toString(),
    });

    if (!twilioResponse.ok) {
      const errorText = await twilioResponse.text();
      console.error('Twilio API error:', errorText);
      
      if (interaction?.id) {
        await supabase
          .from('ai_channel_interactions')
          .update({ status: 'failed', metadata: { error: errorText } })
          .eq('id', interaction.id);
      }
      
      return new Response(
        JSON.stringify({ error: 'Failed to initiate call', details: errorText }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const callData = await twilioResponse.json();
    console.log('Twilio call initiated:', callData.sid);

    // Update interaction with call SID
    if (interaction?.id) {
      await supabase
        .from('ai_channel_interactions')
        .update({ 
          status: 'in_progress',
          metadata: { 
            ...interaction.metadata,
            twilio_call_sid: callData.sid,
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
        callSid: callData.sid,
        interactionId: interaction?.id,
        message: 'AI call initiated successfully',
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
