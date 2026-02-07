import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Twilio sends form data
    const formData = await req.formData();
    const callSid = formData.get('CallSid') as string;
    const callStatus = formData.get('CallStatus') as string;
    const callDuration = formData.get('CallDuration') as string;
    const to = formData.get('To') as string;
    const from = formData.get('From') as string;

    console.log('Call status update:', { callSid, callStatus, callDuration });

    // Find the interaction by call SID
    const { data: interactions } = await supabase
      .from('ai_channel_interactions')
      .select('*')
      .filter('metadata->twilio_call_sid', 'eq', callSid)
      .limit(1);

    const interaction = interactions?.[0];

    if (interaction) {
      // Map Twilio status to our status
      let status = 'in_progress';
      switch (callStatus) {
        case 'completed':
          status = 'completed';
          break;
        case 'busy':
          status = 'busy';
          break;
        case 'no-answer':
          status = 'no_answer';
          break;
        case 'canceled':
          status = 'canceled';
          break;
        case 'failed':
          status = 'failed';
          break;
        case 'ringing':
          status = 'ringing';
          break;
        case 'in-progress':
          status = 'in_progress';
          break;
        case 'initiated':
        case 'queued':
          status = 'pending';
          break;
      }

      await supabase
        .from('ai_channel_interactions')
        .update({
          status,
          call_duration_seconds: callDuration ? parseInt(callDuration, 10) : null,
          completed_at: callStatus === 'completed' ? new Date().toISOString() : null,
          metadata: {
            ...interaction.metadata,
            twilio_status: callStatus,
            to,
            from,
          },
        })
        .eq('id', interaction.id);

      // Log activity for completed or failed calls
      if (callStatus === 'completed' || callStatus === 'failed' || callStatus === 'no-answer') {
        const statusEmoji = callStatus === 'completed' ? '✅' : '❌';
        const durationText = callDuration ? ` (${callDuration}s)` : '';
        
        await supabase.from('activities').insert({
          lead_id: interaction.lead_id,
          type: 'call',
          title: `${statusEmoji} AI Call ${callStatus}${durationText}`,
          body: `Call to ${to} ended with status: ${callStatus}`,
          created_by_type: 'AI',
        });
      }
    }

    return new Response(
      JSON.stringify({ received: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in twilio-call-status:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
