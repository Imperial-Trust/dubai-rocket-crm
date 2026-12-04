import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isElevenLabsRequest, isTwilioRequest } from "../_shared/guards.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

async function fetchElevenLabsConversation(conversationId: string, apiKey: string) {
  try {
    console.log('Fetching ElevenLabs conversation:', conversationId);
    const response = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversations/${conversationId}`,
      {
        headers: { 'xi-api-key': apiKey },
      }
    );

    if (!response.ok) {
      console.error('ElevenLabs conversation fetch failed:', response.status);
      return null;
    }

    const data = await response.json();
    console.log('ElevenLabs conversation data received');
    return data;
  } catch (err) {
    console.error('Error fetching ElevenLabs conversation:', err);
    return null;
  }
}

function buildTranscriptText(transcript: any[]): string {
  if (!transcript || !Array.isArray(transcript)) return '';
  return transcript
    .map((msg: any) => {
      const role = msg.role === 'agent' ? 'AI' : 'Client';
      return `${role}: ${msg.message}`;
    })
    .join('\n');
}

function buildSummaryBody(conversationData: any, callDuration: string | null): string {
  const parts: string[] = [];

  // Use the analysis summary if available
  const analysis = conversationData?.analysis;
  if (analysis?.call_successful !== undefined) {
    parts.push(`Call successful: ${analysis.call_successful ? 'Yes' : 'No'}`);
  }
  if (analysis?.transcript_summary) {
    parts.push(`Summary: ${analysis.transcript_summary}`);
  }
  if (analysis?.data_collection_results && Object.keys(analysis.data_collection_results).length > 0) {
    const collected = Object.entries(analysis.data_collection_results)
      .map(([key, val]: [string, any]) => `• ${key}: ${val.value || 'N/A'}`)
      .join('\n');
    parts.push(`Data collected:\n${collected}`);
  }

  if (callDuration) {
    parts.push(`Duration: ${callDuration}s`);
  }

  return parts.join('\n\n') || 'Call completed - summary unavailable.';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const ELEVENLABS_API_KEY = Deno.env.get('ELEVENLABS_API_KEY');
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Detect payload format: ElevenLabs sends JSON, Twilio sends form data
    const contentType = req.headers.get('content-type') || '';
    let callSid: string | null = null;
    let callStatus: string | null = null;
    let callDuration: string | null = null;
    let to: string | null = null;
    let from: string | null = null;
    let elevenLabsPayload: any = null;
    let conversationIdFromWebhook: string | null = null;

    if (contentType.includes('application/json')) {
      // ElevenLabs post-call webhook (JSON)
      const rawBody = await req.text();
      if (!(await isElevenLabsRequest(req, rawBody))) {
        return new Response('Unauthorized', { status: 401, headers: corsHeaders });
      }
      const jsonBody = JSON.parse(rawBody);
      // Never log the body: it holds the transcript and the caller's number.
      console.log('ElevenLabs post-call webhook received:', jsonBody?.type ?? 'unknown type');
      
      // ElevenLabs wraps payload in a "data" field: { type, event_timestamp, data: { ... } }
      const payload = jsonBody.data || jsonBody;
      
      conversationIdFromWebhook = payload.conversation_id || payload.id;
      elevenLabsPayload = payload;
      
      // Map ElevenLabs status to call status
      const elStatus = payload.status || payload.call_status;
      if (elStatus === 'done' || elStatus === 'completed' || elStatus === 'ended') {
        callStatus = 'completed';
      } else if (elStatus === 'failed') {
        callStatus = 'failed';
      } else {
        callStatus = elStatus || 'completed';
      }
      
      // Extract duration if available
      if (payload.metadata?.call_duration_secs) {
        callDuration = String(Math.round(payload.metadata.call_duration_secs));
      } else if (payload.call_duration_secs) {
        callDuration = String(Math.round(payload.call_duration_secs));
      }
    } else {
      // Twilio sends form data
      const formData = new URLSearchParams(await req.text());
      if (!(await isTwilioRequest(req, 'twilio-call-status', formData))) {
        return new Response('Unauthorized', { status: 401, headers: corsHeaders });
      }
      callSid = formData.get('CallSid') as string;
      callStatus = formData.get('CallStatus') as string;
      callDuration = formData.get('CallDuration') as string;
      to = formData.get('To') as string;
      from = formData.get('From') as string;
    }

    console.log('Call status update:', { callSid, callStatus, callDuration, conversationIdFromWebhook });

    // Find the interaction by call SID or conversation ID
    let interactions: any[] | null = null;
    
    if (conversationIdFromWebhook) {
      const { data } = await supabase
        .from('ai_channel_interactions')
        .select('*')
        .eq('elevenlabs_conversation_id', conversationIdFromWebhook)
        .limit(1);
      interactions = data;
    }
    
    if ((!interactions || interactions.length === 0) && callSid) {
      const { data } = await supabase
        .from('ai_channel_interactions')
        .select('*')
        .filter('metadata->twilio_call_sid', 'eq', callSid)
        .limit(1);
      interactions = data;
    }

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

      // For completed calls, fetch the conversation summary from ElevenLabs
      let conversationData = null;
      let transcriptText = '';
      let summaryText = '';
      const conversationId = conversationIdFromWebhook || interaction.elevenlabs_conversation_id || interaction.metadata?.elevenlabs_conversation_id;

      // If we got data directly from ElevenLabs post-call webhook, use it
      if (elevenLabsPayload?.analysis || elevenLabsPayload?.transcript) {
        conversationData = elevenLabsPayload;
        transcriptText = buildTranscriptText(conversationData.transcript);
        summaryText = buildSummaryBody(conversationData, callDuration);
        console.log('Using data from ElevenLabs post-call webhook directly');
      } else if (callStatus === 'completed' && conversationId && ELEVENLABS_API_KEY) {
        // Fallback: fetch from ElevenLabs API
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        conversationData = await fetchElevenLabsConversation(conversationId, ELEVENLABS_API_KEY);
        
        if (conversationData) {
          transcriptText = buildTranscriptText(conversationData.transcript);
          summaryText = buildSummaryBody(conversationData, callDuration);
        }
      }

      await supabase
        .from('ai_channel_interactions')
        .update({
          status,
          call_duration_seconds: callDuration ? parseInt(callDuration, 10) : null,
          completed_at: callStatus === 'completed' ? new Date().toISOString() : null,
          transcript: transcriptText || interaction.transcript,
          summary: summaryText || interaction.summary,
          sentiment: conversationData?.analysis?.user_sentiment || interaction.sentiment,
          metadata: {
            ...interaction.metadata,
            twilio_status: callStatus,
            to,
            from,
            ...(conversationData?.analysis ? { elevenlabs_analysis: conversationData.analysis } : {}),
          },
        })
        .eq('id', interaction.id);

      // For completed calls, try to fetch the recording from Twilio
      if (callStatus === 'completed' && interaction.metadata?.twilio_call_sid) {
        const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID');
        const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN');
        
        if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN) {
          try {
            const twilioCallSid = interaction.metadata.twilio_call_sid;
            const recordingsRes = await fetch(
              `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls/${twilioCallSid}/Recordings.json`,
              {
                headers: {
                  'Authorization': 'Basic ' + btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`),
                },
              }
            );
            
            if (recordingsRes.ok) {
              const recordingsData = await recordingsRes.json();
              const recording = recordingsData.recordings?.[0];
              if (recording) {
                const recordingUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Recordings/${recording.sid}.mp3`;
                await supabase
                  .from('ai_channel_interactions')
                  .update({
                    metadata: {
                      ...interaction.metadata,
                      recording_sid: recording.sid,
                      recording_url: recordingUrl,
                      recording_duration: recording.duration,
                    },
                  })
                  .eq('id', interaction.id);
                
                await supabase.from('activities').insert({
                  lead_id: interaction.lead_id,
                  type: 'note',
                  title: '🎙️ Call Recording Available',
                  body: `Recording duration: ${recording.duration}s`,
                  metadata: { recording_url: recordingUrl, recording_duration: recording.duration },
                  created_by_type: 'AI',
                });
                console.log('Recording fetched from Twilio:', recording.sid);
              }
            }
          } catch (recErr) {
            console.error('Error fetching recording from Twilio:', recErr);
          }
        }
      }

      // Log activity for completed or failed calls
      if (callStatus === 'completed' || callStatus === 'failed' || callStatus === 'no-answer') {
        const statusEmoji = callStatus === 'completed' ? '✅' : '❌';
        const durationText = callDuration ? ` (${callDuration}s)` : '';
        
        // For completed calls, include the AI summary in the activity
        const activityBody = callStatus === 'completed' && summaryText
          ? summaryText
          : `Call to ${to} ended with status: ${callStatus}`;

        await supabase.from('activities').insert({
          lead_id: interaction.lead_id,
          type: 'call',
          title: `${statusEmoji} AI Call ${callStatus}${durationText}`,
          body: activityBody,
          created_by_type: 'AI',
          metadata: {
            ...(callDuration ? { duration: `${callDuration}s` } : {}),
            ...(conversationData?.analysis?.user_sentiment ? { outcome: `Sentiment: ${conversationData.analysis.user_sentiment}` } : {}),
            ...(conversationData?.analysis?.call_successful !== undefined ? { call_successful: conversationData.analysis.call_successful } : {}),
          },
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
