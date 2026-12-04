import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkLeadAccess, requireUser } from "../_shared/auth.ts";
import {
  callingWindow, capMessage, type CapResult, effectiveDisclosure, loadCallingPolicy, parseStaffNumbers, windowMessage,
} from "../_shared/calling-policy.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface CallRequest {
  leadId: string;
  /** Ignored: the call always goes to the lead's stored phone number. */
  to?: string;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Places a paid outbound call: only a signed-in CRM user or the internal scheduler may trigger it.
  const auth = await requireUser(req, corsHeaders, { allowService: true });
  if (!auth.ok) return auth.response;

  try {
    const ELEVENLABS_API_KEY = Deno.env.get('ELEVENLABS_API_KEY');
    const ELEVENLABS_AGENT_ID = Deno.env.get('ELEVENLABS_AGENT_ID');
    const ELEVENLABS_PHONE_NUMBER_ID = Deno.env.get('ELEVENLABS_PHONE_NUMBER_ID');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY is not configured');
    if (!ELEVENLABS_AGENT_ID) throw new Error('ELEVENLABS_AGENT_ID is not configured');
    if (!ELEVENLABS_PHONE_NUMBER_ID) throw new Error('ELEVENLABS_PHONE_NUMBER_ID is not configured - import your Twilio number into ElevenLabs first');

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { leadId }: CallRequest = await req.json();

    const denied = await checkLeadAccess(auth, leadId, corsHeaders);
    if (denied) return denied;

    if (!leadId) {
      return new Response(
        JSON.stringify({ error: 'leadId is required' }),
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

    // Dial the number stored on the lead, never one supplied by the caller.
    const to: string | null = lead.phone ? String(lead.phone).replace(/[\s\-()]/g, '') : null;
    if (!to || !/^\+[1-9]\d{6,14}$/.test(to)) {
      return new Response(
        JSON.stringify({ error: 'Lead has no valid phone number (E.164, e.g. +971501234567)' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check opt-out status
    if (lead.voice_call_opt_in === false || lead.do_not_call || lead.do_not_contact) {
      return new Response(
        JSON.stringify({ error: 'Lead has opted out of voice calls' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Calling policy (admin-editable): calling window and per-number caps apply to single calls too.
    const { policy } = await loadCallingPolicy(supabase);
    const isStaff = policy.staff_numbers_bypass &&
      parseStaffNumbers(Deno.env.get('STAFF_FORWARD_NUMBERS')).includes(to);
    if (!isStaff) {
      const win = callingWindow(to, policy);
      if (!win.allowed) {
        return new Response(
          JSON.stringify({ error: windowMessage(win), code: win.reason, timeZone: win.timeZone, localTime: win.localTime }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Checks the per-number caps (shared with campaigns) and logs the interaction in one transaction.
    const { data: claim, error: claimError } = await supabase.rpc('claim_manual_call', {
      _lead_id: leadId, _to_number: to, _lead_name: lead.full_name ?? null, _enforce_caps: !isStaff,
    });
    if (claimError) throw new Error(`Could not check the calling limits: ${claimError.message}`);
    const claimResult = String(claim?.result ?? '');
    if (claimResult !== 'claimed') {
      return new Response(
        JSON.stringify({ error: capMessage(claimResult as CapResult, policy), code: claimResult }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const interaction: { id: string } | null = claim?.interaction_id ? { id: String(claim.interaction_id) } : null;

    console.log('Initiating ElevenLabs outbound call');
    console.log('Agent ID:', ELEVENLABS_AGENT_ID);
    console.log('Phone Number ID:', ELEVENLABS_PHONE_NUMBER_ID);

    // Use ElevenLabs Twilio outbound call API
    // Docs: https://elevenlabs.io/docs/api-reference/twilio/outbound-call
    const firstName = lead.full_name?.split(' ')[0] || 'there';
    
    const elevenLabsResponse = await fetch(
      'https://api.elevenlabs.io/v1/convai/twilio/outbound-call',
      {
        method: 'POST',
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          agent_id: ELEVENLABS_AGENT_ID,
          agent_phone_number_id: ELEVENLABS_PHONE_NUMBER_ID,
          to_number: to,
          conversation_initiation_client_data: {
            dynamic_variables: {
              lead_name: firstName,
              lead_full_name: lead.full_name,
              preferred_area: lead.preferred_area || 'Dubai',
              budget: lead.budget_min ? `AED ${lead.budget_min?.toLocaleString()} - ${lead.budget_max?.toLocaleString()}` : 'not specified',
              lead_id: leadId,
              interaction_id: interaction?.id || '',
              // Disclosure from calling_policy: the ElevenLabs agent's first message must speak {{disclosure}}.
              disclosure: effectiveDisclosure(policy),
              recording_enabled: policy.recording_enabled ? 'yes' : 'no',
            },
          },
        }),
      }
    );

    const responseText = await elevenLabsResponse.text();
    console.log('ElevenLabs API response:', elevenLabsResponse.status);

    if (!elevenLabsResponse.ok) {
      console.error('ElevenLabs API error:', elevenLabsResponse.status, responseText.slice(0, 200).replace(/\+?\d{7,}/g, '[number]'));
      
      if (interaction?.id) {
        await supabase
          .from('ai_channel_interactions')
          .update({ 
            status: 'failed', 
            metadata: { 
              error: responseText,
              error_code: elevenLabsResponse.status,
            } 
          })
          .eq('id', interaction.id);
      }
      
      return new Response(
        JSON.stringify({ error: 'Failed to initiate call', details: responseText }),
        { status: elevenLabsResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const callData = JSON.parse(responseText);
    console.log('ElevenLabs outbound call initiated:', callData?.callSid ?? callData?.conversation_id ?? '');

    // Update interaction with call details
    if (interaction?.id) {
      await supabase
        .from('ai_channel_interactions')
        .update({ 
          status: 'in_progress',
          elevenlabs_conversation_id: callData.conversation_id,
          metadata: { 
            to_number: to,
            lead_name: lead.full_name,
            elevenlabs_conversation_id: callData.conversation_id,
            twilio_call_sid: callData.callSid,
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
        conversationId: callData.conversation_id,
        callSid: callData.callSid,
        interactionId: interaction?.id,
        message: 'AI call initiated successfully',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in twilio-ai-call:', error instanceof Error ? error.message : 'unknown error');
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
