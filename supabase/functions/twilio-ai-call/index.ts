import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface CallRequest {
  leadId: string;
  to: string; // Phone number to dial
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
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!TWILIO_ACCOUNT_SID) {
      throw new Error('TWILIO_ACCOUNT_SID is not configured');
    }
    if (!TWILIO_AUTH_TOKEN) {
      throw new Error('TWILIO_AUTH_TOKEN is not configured');
    }
    if (!TWILIO_PHONE_NUMBER) {
      throw new Error('TWILIO_PHONE_NUMBER is not configured - add your verified UAE number');
    }
    if (!ELEVENLABS_API_KEY) {
      throw new Error('ELEVENLABS_API_KEY is not configured');
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { leadId, to }: CallRequest = await req.json();

    if (!leadId || !to) {
      return new Response(
        JSON.stringify({ error: 'leadId and to (phone number) are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch lead details for context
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

    // Check if lead has opted out of voice calls
    if (lead.voice_call_opt_in === false || lead.do_not_call || lead.do_not_contact) {
      return new Response(
        JSON.stringify({ error: 'Lead has opted out of voice calls' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create the ElevenLabs conversation token for this call
    // Using the ElevenLabs Conversational AI Agent
    const elevenLabsAgentId = Deno.env.get('ELEVENLABS_AGENT_ID');
    
    if (!elevenLabsAgentId) {
      throw new Error('ELEVENLABS_AGENT_ID is not configured - create an agent at elevenlabs.io');
    }

    // Get a signed URL for the Twilio <-> ElevenLabs WebSocket connection
    // This is required for private agents and provides secure authentication
    const signedUrlResponse = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${elevenLabsAgentId}`,
      {
        method: 'GET',
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
        },
      }
    );

    if (!signedUrlResponse.ok) {
      const errorText = await signedUrlResponse.text();
      console.error('Failed to get ElevenLabs signed URL:', errorText);
      throw new Error(`Failed to get ElevenLabs signed URL: ${signedUrlResponse.status}`);
    }

    const signedUrlData = await signedUrlResponse.json();
    const signedUrl = signedUrlData.signed_url;
    console.log('Got ElevenLabs signed URL for agent:', elevenLabsAgentId);

    // Build dynamic variables to pass lead context to the ElevenLabs agent
    const dynamicVariables = {
      lead_name: lead.full_name || 'there',
      lead_budget: lead.budget_min ? `AED ${lead.budget_min?.toLocaleString()} - ${lead.budget_max?.toLocaleString()}` : 'not specified',
      preferred_area: lead.preferred_area || 'Dubai',
      lead_id: leadId,
      interaction_id: interaction?.id || '',
    };

    // Encode variables as query params for the signed URL
    const varsParam = encodeURIComponent(JSON.stringify(dynamicVariables));
    const streamUrl = `${signedUrl}${signedUrl.includes('?') ? '&' : '?'}dynamic_variables=${varsParam}`;

    // Create TwiML that starts a media stream to ElevenLabs
    // The signed URL authenticates the connection - no API key in TwiML
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${streamUrl}" />
  </Connect>
</Response>`;

    // Initiate the outbound call via Twilio
    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls.json`;
    
    const callParams = new URLSearchParams({
      To: to,
      From: TWILIO_PHONE_NUMBER,
      Twiml: twiml,
      Record: 'true', // Record the call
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
      
      // Update interaction status to failed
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

    // Update interaction with Twilio call SID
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

    // Update lead's last AI contact timestamp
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
