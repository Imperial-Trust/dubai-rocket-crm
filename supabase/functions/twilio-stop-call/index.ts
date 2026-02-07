import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface StopCallRequest {
  callSid: string;
  graceful?: boolean; // If true, play a polite message before ending
  interactionId?: string; // For force-dismiss when call is stuck
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID');
    const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
      throw new Error('Twilio credentials not configured');
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { callSid, graceful = false, interactionId }: StopCallRequest = await req.json();

    // If we only have interactionId (force dismiss), just update the DB
    if (!callSid && interactionId) {
      console.log('Force dismissing stuck interaction:', interactionId);
      
      const { error: updateError } = await supabase
        .from('ai_channel_interactions')
        .update({
          status: 'failed',
          completed_at: new Date().toISOString(),
          metadata: {
            force_dismissed: true,
            dismissed_at: new Date().toISOString(),
          },
        })
        .eq('id', interactionId);

      if (updateError) {
        console.error('Error updating interaction:', updateError);
        throw updateError;
      }

      return new Response(
        JSON.stringify({ success: true, action: 'force_dismissed' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!callSid) {
      return new Response(
        JSON.stringify({ error: 'callSid or interactionId is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Stopping call:', callSid, 'graceful:', graceful);

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls/${callSid}.json`;

    if (graceful) {
      // Redirect the call to play a polite message before ending
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Joanna">Oh, one moment please. We will call you right back. Thank you!</Say>
  <Pause length="1"/>
  <Hangup/>
</Response>`;

      const response = await fetch(twilioUrl, {
        method: 'POST',
        headers: {
          'Authorization': 'Basic ' + btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: `Twiml=${encodeURIComponent(twiml)}`,
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Twilio API error:', errorText);
        // If call already ended, still update DB
        if (!errorText.includes('Call is not in-progress')) {
          throw new Error(`Failed to stop call: ${errorText}`);
        }
      }
    } else {
      // Immediate hangup
      const response = await fetch(twilioUrl, {
        method: 'POST',
        headers: {
          'Authorization': 'Basic ' + btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'Status=completed',
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Twilio API error:', errorText);
        // If call already ended, still update DB
        if (!errorText.includes('Call is not in-progress')) {
          throw new Error(`Failed to stop call: ${errorText}`);
        }
      }
    }

    // Update the interaction in the database
    const { error: updateError } = await supabase
      .from('ai_channel_interactions')
      .update({
        status: 'canceled',
        completed_at: new Date().toISOString(),
      })
      .filter('metadata->twilio_call_sid', 'eq', callSid);

    if (updateError) {
      console.error('Error updating interaction:', updateError);
    }

    return new Response(
      JSON.stringify({ success: true, graceful }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in twilio-stop-call:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
