import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isTwilioRequest } from "../_shared/guards.ts";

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
    const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID')!;
    const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN')!;
    
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Twilio sends form data for recording webhooks
    const formData = new URLSearchParams(await req.text());
    if (!(await isTwilioRequest(req, 'twilio-recording-webhook', formData))) {
      return new Response('Unauthorized', { status: 401, headers: corsHeaders });
    }
    const callSid = formData.get('CallSid') as string;
    const recordingSid = formData.get('RecordingSid') as string;
    const recordingUrl = formData.get('RecordingUrl') as string;
    const recordingStatus = formData.get('RecordingStatus') as string;
    const recordingDuration = formData.get('RecordingDuration') as string;

    console.log('Recording webhook:', { callSid, recordingSid, recordingStatus, recordingDuration });

    if (recordingStatus !== 'completed') {
      return new Response(
        JSON.stringify({ received: true, message: 'Waiting for recording to complete' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Find the interaction by call SID
    const { data: interactions } = await supabase
      .from('ai_channel_interactions')
      .select('*')
      .filter('metadata->twilio_call_sid', 'eq', callSid)
      .limit(1);

    const interaction = interactions?.[0];

    if (interaction) {
      // Download the recording from Twilio (with authentication)
      const audioUrl = `${recordingUrl}.mp3`;
      const audioResponse = await fetch(audioUrl, {
        headers: {
          'Authorization': 'Basic ' + btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`),
        },
      });

      let storedRecordingUrl = recordingUrl;

      // Optionally store in Supabase Storage (if bucket exists)
      if (audioResponse.ok) {
        const audioBlob = await audioResponse.blob();
        const fileName = `recordings/${callSid}_${recordingSid}.mp3`;
        
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('call-recordings')
          .upload(fileName, audioBlob, {
            contentType: 'audio/mpeg',
            upsert: true,
          });

        if (!uploadError && uploadData) {
          const { data: publicUrlData } = supabase.storage
            .from('call-recordings')
            .getPublicUrl(fileName);
          storedRecordingUrl = publicUrlData.publicUrl;
        } else {
          console.log('Storage upload skipped or failed:', uploadError?.message);
        }
      }

      // Update the interaction with recording info
      await supabase
        .from('ai_channel_interactions')
        .update({
          metadata: {
            ...interaction.metadata,
            recording_sid: recordingSid,
            recording_url: storedRecordingUrl,
            recording_duration: recordingDuration,
          },
        })
        .eq('id', interaction.id);

      // Log activity
      await supabase.from('activities').insert({
        lead_id: interaction.lead_id,
        type: 'note',
        title: '🎙️ Call Recording Available',
        body: `Recording duration: ${recordingDuration}s`,
        metadata: {
          recording_url: storedRecordingUrl,
          recording_duration: recordingDuration,
        },
        created_by_type: 'AI',
      });
    }

    return new Response(
      JSON.stringify({ received: true, recorded: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in twilio-recording-webhook:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
