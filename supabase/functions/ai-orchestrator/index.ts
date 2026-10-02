import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface OrchestrationRequest {
  leadId: string;
  trigger?: 'new_lead' | 'no_response' | 'manual' | 'scheduled';
}

interface ChannelDecision {
  channel: 'voice' | 'whatsapp' | 'email' | 'sms';
  reasoning: string;
  confidence: number;
  action: string;
  priority: number;
}

async function analyzeLeadAndDecide(
  lead: any,
  interactions: any[],
  activities: any[]
): Promise<ChannelDecision> {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  
  if (!LOVABLE_API_KEY) {
    throw new Error('LOVABLE_API_KEY not configured');
  }

  // Calculate engagement metrics
  const totalInteractions = interactions.length;
  const lastInteraction = interactions[0];
  const hoursSinceLastContact = lastInteraction 
    ? (Date.now() - new Date(lastInteraction.created_at).getTime()) / (1000 * 60 * 60)
    : 999;

  const voiceInteractions = interactions.filter(i => i.channel === 'voice');
  const whatsappInteractions = interactions.filter(i => i.channel === 'whatsapp');
  const emailInteractions = interactions.filter(i => i.channel === 'email');

  const recentSentiment = interactions
    .filter(i => i.sentiment)
    .slice(0, 5)
    .map(i => i.sentiment);

  const prompt = `You are an AI orchestrator for a real estate CRM. Analyze this lead and decide the best channel to contact them.

LEAD PROFILE:
- Name: ${lead.full_name}
- Status: ${lead.status}
- Temperature: ${lead.temperature || 'Unknown'}
- Budget: ${lead.budget_min ? `AED ${lead.budget_min} - ${lead.budget_max}` : 'Not specified'}
- Preferred Area: ${lead.preferred_area || 'Not specified'}
- WhatsApp Opt-in: ${lead.whatsapp_opt_in ? 'Yes' : 'No'}
- Voice Call Opt-in: ${lead.voice_call_opt_in !== false ? 'Yes' : 'No'}
- Do Not Contact: ${lead.do_not_contact ? 'Yes' : 'No'}
- AI Engagement Score: ${lead.ai_engagement_score || 0}

ENGAGEMENT HISTORY:
- Total interactions: ${totalInteractions}
- Hours since last contact: ${hoursSinceLastContact.toFixed(1)}
- Voice calls: ${voiceInteractions.length} (${voiceInteractions.filter(v => v.status === 'completed').length} completed)
- WhatsApp messages: ${whatsappInteractions.length}
- Emails: ${emailInteractions.length}
- Recent sentiment: ${recentSentiment.join(', ') || 'No data'}

CHANNEL RULES:
1. If no prior contact → Start with WhatsApp (less intrusive)
2. If WhatsApp not responded after 2 attempts → Try Voice Call
3. If Voice Call failed/no answer → Send Email
4. Hot leads (temperature=hot) → Prioritize Voice Call
5. International leads → Consider timezone, prefer WhatsApp
6. Re-engagement after 7+ days → Email first

Choose the best channel and explain your reasoning.`;

  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${LOVABLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-3-flash-preview',
      messages: [
        { role: 'system', content: 'You are an AI orchestrator that decides the best communication channel for sales outreach.' },
        { role: 'user', content: prompt }
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'decide_channel',
            description: 'Decide which channel to use for contacting the lead',
            parameters: {
              type: 'object',
              properties: {
                channel: { 
                  type: 'string', 
                  enum: ['voice', 'whatsapp', 'email'],
                  description: 'The recommended channel'
                },
                reasoning: { type: 'string', description: 'Brief explanation (under 50 words)' },
                confidence: { type: 'number', description: 'Confidence score 0-1' },
                action: { 
                  type: 'string',
                  enum: ['initiate_call', 'send_whatsapp', 'send_email', 'schedule_callback', 'wait', 'escalate_to_human'],
                  description: 'Specific action to take'
                },
                priority: { type: 'number', description: 'Priority 1-5 (5 = urgent)' }
              },
              required: ['channel', 'reasoning', 'confidence', 'action', 'priority']
            }
          }
        }
      ],
      tool_choice: { type: 'function', function: { name: 'decide_channel' } }
    }),
  });

  if (!response.ok) {
    throw new Error(`AI API call failed: ${response.status}`);
  }

  const data = await response.json();
  const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
  
  if (toolCall?.function?.arguments) {
    return JSON.parse(toolCall.function.arguments);
  }

  // Fallback logic
  if (totalInteractions === 0) {
    return {
      channel: 'whatsapp',
      reasoning: 'New lead - starting with less intrusive WhatsApp contact',
      confidence: 0.8,
      action: 'send_whatsapp',
      priority: 4
    };
  }

  return {
    channel: 'email',
    reasoning: 'Fallback to email for continued engagement',
    confidence: 0.6,
    action: 'send_email',
    priority: 2
  };
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders, { allowService: true });
    if (!auth.ok) return auth.response;

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { leadId, trigger = 'manual' }: OrchestrationRequest = await req.json();

    if (!leadId) {
      return new Response(
        JSON.stringify({ error: 'leadId is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch lead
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

    // Permission: assigned user, or admin/manager (service calls bypass)
    if (!auth.isService) {
      let allowed = lead.assigned_to === auth.userId;
      if (!allowed) {
        const { data: roles } = await supabase
          .from('user_roles').select('role').eq('user_id', auth.userId!).in('role', ['admin', 'manager']);
        allowed = (roles?.length ?? 0) > 0;
      }
      if (!allowed) {
        return new Response(
          JSON.stringify({ error: 'Forbidden' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Check opt-out
    if (lead.do_not_contact) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          decision: null,
          reason: 'Lead has opted out of contact' 
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Fetch interaction history
    const { data: interactions } = await supabase
      .from('ai_channel_interactions')
      .select('*')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: false })
      .limit(50);

    // Fetch activities
    const { data: activities } = await supabase
      .from('activities')
      .select('*')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: false })
      .limit(20);

    // Get AI decision
    const decision = await analyzeLeadAndDecide(
      lead, 
      interactions || [], 
      activities || []
    );

    console.log(`Orchestrator decision for lead ${leadId}:`, decision);

    // Log the decision
    await supabase.from('ai_orchestration_log').insert({
      lead_id: leadId,
      decision: decision.action,
      reasoning: decision.reasoning,
      selected_channel: decision.channel,
      confidence_score: decision.confidence,
      executed: false,
    });

    // Execute the action based on decision
    let executionResult: any = null;

    if (decision.action === 'send_whatsapp' && lead.phone && lead.whatsapp_opt_in !== false) {
      // Trigger WhatsApp
      const whatsappResponse = await fetch(`${SUPABASE_URL}/functions/v1/send-whatsapp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({
          to: lead.phone,
          templateName: 'hello_world', // Use appropriate template
          leadId: leadId,
        }),
      });
      executionResult = await whatsappResponse.json();
    } 
    else if (decision.action === 'send_email' && lead.email) {
      // Trigger email sequence
      const emailResponse = await fetch(`${SUPABASE_URL}/functions/v1/ai-email-sequence`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({
          leadId: leadId,
          sequenceType: trigger === 'new_lead' ? 'welcome' : 'follow_up',
        }),
      });
      executionResult = await emailResponse.json();
    }
    else if (decision.action === 'initiate_call' && lead.phone && lead.voice_call_opt_in !== false) {
      // Prepare for voice call (actual call requires user interaction)
      executionResult = { 
        ready: true, 
        message: 'Voice call prepared. Initiate from CRM interface.' 
      };
    }
    else if (decision.action === 'escalate_to_human') {
      // Create task for human
      await supabase.from('activities').insert({
        lead_id: leadId,
        type: 'task',
        title: '🚨 AI Escalation: Human attention needed',
        body: `Reason: ${decision.reasoning}`,
        created_by_type: 'system',
      });
      executionResult = { escalated: true };
    }

    // Mark as executed
    if (executionResult) {
      await supabase
        .from('ai_orchestration_log')
        .update({ executed: true })
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false })
        .limit(1);

      // Update lead's preferred channel based on engagement
      await supabase
        .from('leads')
        .update({ preferred_channel: decision.channel })
        .eq('id', leadId);
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        decision,
        executionResult,
        trigger,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in ai-orchestrator function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);
