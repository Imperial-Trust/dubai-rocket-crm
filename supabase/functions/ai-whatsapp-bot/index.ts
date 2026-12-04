import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isMetaRequest } from "../_shared/guards.ts";
import { OPENAI_API, OPENAI_FAST_MODEL, FAST_MODEL_OPTIONS, openaiApiKey } from "../_shared/openai.ts";
import { isStopMessage, normalizePhone, phoneMatchCandidates } from "../_shared/leads-phone.ts";
import { leadUrl, nextRoundRobinAgent } from "../_shared/leads-routing.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

/** Error summary for logs: codes and messages only, never row values (which may hold PII). */
function errSummary(e: unknown): string {
  if (e && typeof e === 'object') {
    const anyE = e as { code?: string; message?: string };
    if (anyE.code) return String(anyE.code);
    if (anyE.message) return anyE.message;
  }
  return String(e);
}

interface AIResponse {
  reply: string;
  intent: string;
  sentiment: string;
  suggestedAction?: string;
}

const REAL_ESTATE_SYSTEM_PROMPT = `You are a professional real estate assistant for a Dubai property agency. Your role is to:

1. QUALIFY LEADS by asking about:
   - Budget range (AED)
   - Preferred areas (Dubai Marina, Downtown, Palm Jumeirah, etc.)
   - Property type (apartment, villa, townhouse)
   - Purpose (investment, own use, rental)
   - Timeline (immediate, 1-3 months, 6+ months)

2. PROVIDE INFORMATION about:
   - Available properties matching their criteria
   - Market trends and pricing
   - Payment plans and financing options
   - Developer reputation and project timelines

3. SCHEDULE VIEWINGS by:
   - Confirming their interest
   - Proposing available time slots
   - Getting their preferred contact method

4. HANDLE OBJECTIONS professionally:
   - Price concerns: Highlight ROI and payment plans
   - Location concerns: Explain benefits and alternatives
   - Timing concerns: Create urgency with market insights

ALWAYS:
- Be warm, professional, and helpful
- Use the lead's name when possible
- Keep responses concise (under 100 words)
- End with a clear call-to-action or question
- If they want to speak to a human, acknowledge and say you'll arrange a callback

NEVER:
- Make up property details you don't know
- Promise specific returns or guarantees
- Share competitor information
- Be pushy or aggressive`;

async function generateAIResponse(
  message: string, 
  leadContext: any,
  conversationHistory: any[]
): Promise<AIResponse> {
  const OPENAI_API_KEY = openaiApiKey();

  const contextMessage = leadContext ? `
Current lead context:
- Name: ${leadContext.full_name}
- Status: ${leadContext.status}
- Temperature: ${leadContext.temperature || 'Unknown'}
- Budget: ${leadContext.budget_min ? `AED ${leadContext.budget_min} - ${leadContext.budget_max}` : 'Not specified'}
- Preferred Area: ${leadContext.preferred_area || 'Not specified'}
- Property Type: ${leadContext.preferred_unit_type || 'Not specified'}
- Purpose: ${leadContext.purpose || 'Not specified'}
` : '';

  const messages = [
    { role: 'system', content: REAL_ESTATE_SYSTEM_PROMPT + contextMessage },
    ...conversationHistory.slice(-10).map((h: any) => ({
      role: h.direction === 'inbound' ? 'user' : 'assistant',
      content: h.transcript || ''
    })),
    { role: 'user', content: message }
  ];

  const response = await fetch(`${OPENAI_API}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_FAST_MODEL,
      ...FAST_MODEL_OPTIONS,
      messages,
      tools: [
        {
          type: 'function',
          function: {
            name: 'analyze_and_respond',
            description: 'Analyze the message and generate a response',
            parameters: {
              type: 'object',
              properties: {
                reply: { type: 'string', description: 'The response message to send' },
                intent: { 
                  type: 'string', 
                  enum: ['inquiry', 'viewing_request', 'price_question', 'callback_request', 'objection', 'general', 'ready_to_buy'],
                  description: 'The detected intent of the message'
                },
                sentiment: {
                  type: 'string',
                  enum: ['positive', 'neutral', 'negative'],
                  description: 'The sentiment of the message'
                },
                suggestedAction: {
                  type: 'string',
                  enum: ['schedule_callback', 'send_brochure', 'schedule_viewing', 'escalate_to_agent', 'continue_chat'],
                  description: 'Suggested next action'
                }
              },
              required: ['reply', 'intent', 'sentiment']
            }
          }
        }
      ],
      tool_choice: { type: 'function', function: { name: 'analyze_and_respond' } }
    }),
  });

  if (!response.ok) {
    await response.body?.cancel();
    console.error('AI API error, status', response.status);
    throw new Error(`AI API call failed: ${response.status}`);
  }

  const data = await response.json();
  const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
  
  if (toolCall?.function?.arguments) {
    return JSON.parse(toolCall.function.arguments);
  }

  // Fallback
  return {
    reply: data.choices?.[0]?.message?.content || "Thank you for your message. A member of our team will get back to you shortly.",
    intent: 'general',
    sentiment: 'neutral'
  };
}

async function sendWhatsAppReply(to: string, message: string): Promise<boolean> {
  const WHATSAPP_ACCESS_TOKEN = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  const WHATSAPP_PHONE_NUMBER_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');

  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.error('WhatsApp credentials not configured');
    return false;
  }

  const cleanPhone = to.replace(/[\s\-\(\)]/g, '').replace(/^\+/, '');

  const response = await fetch(
    `https://graph.facebook.com/v22.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'text',
        text: { body: message }
      }),
    }
  );

  return response.ok;
}

async function notifyAssignedAgent(supabase: any, lead: any, text: string) {
  try {
    await supabase.from('activities').insert({
      lead_id: lead.id,
      type: 'whatsapp',
      title: `WhatsApp reply from ${lead.full_name}`,
      body: text.substring(0, 1000),
      created_by_type: 'system',
      metadata: { direction: 'inbound', notify_user: lead.assigned_to },
    });
    await supabase.from('leads').update({ last_activity_at: new Date().toISOString() }).eq('id', lead.id);
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken || !lead.assigned_to) return;
    const { data: profile } = await supabase.from('profiles').select('telegram_chat_id').eq('id', lead.assigned_to).maybeSingle();
    if (!profile?.telegram_chat_id) return;
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: profile.telegram_chat_id,
        text: `💬 WhatsApp reply from ${lead.full_name}:\n\n${text.substring(0, 500)}\n\n${leadUrl(lead.id)}`,
      }),
    });
  } catch (e) {
    console.error('notifyAssignedAgent failed:', errSummary(e));
  }
}

async function findLeadByPhone(supabase: any, from: string): Promise<any> {
  const candidates = phoneMatchCandidates(from);
  if (candidates.length === 0) return null;
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .in('phone_normalized', candidates)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Lead lookup failed: ${errSummary(error)}`);
  return data;
}

/** New lead for a number we don't know. A human takes it from here: no AI reply. */
async function createWhatsAppLead(supabase: any, from: string, value: any, optedOut: boolean): Promise<any> {
  const contact = (value?.contacts || []).find((c: any) => c?.wa_id === from) || value?.contacts?.[0];
  const profileName = String(contact?.profile?.name || '').trim();
  const assignedTo = await nextRoundRobinAgent(supabase, 'ai-whatsapp-bot');

  const { data, error } = await supabase
    .from('leads')
    .insert({
      full_name: profileName || 'WhatsApp Lead',
      phone: normalizePhone(from) || '',
      source: 'WhatsApp',
      status: 'New',
      assigned_to: assignedTo,
      last_activity_at: new Date().toISOString(),
      ...(optedOut ? { do_not_contact: true, whatsapp_opt_in: false } : {}),
    })
    .select()
    .single();
  if (error) throw new Error(`Lead insert failed: ${errSummary(error)}`);

  await supabase.from('activities').insert({
    lead_id: data.id,
    type: 'lead_created',
    title: 'Lead created from an inbound WhatsApp message',
    body: assignedTo
      ? 'Unknown number messaged on WhatsApp. No AI reply was sent: please respond.'
      : 'Unknown number messaged on WhatsApp. No AI reply was sent and no active agent was available to assign it to.',
    created_by_type: 'system',
  });
  console.log(`Created lead ${data.id} from WhatsApp`, assignedTo ? 'assigned' : 'unassigned');
  return data;
}

async function handleInboundMessage(
  supabase: any,
  msg: any,
  value: any,
  progress: { replySent: boolean },
): Promise<void> {
  const from = String(msg.from || '');
  const text: string = msg.text?.body || '';
  const messageId: string = msg.id;
  const timestamp = msg.timestamp;
  const optOut = isStopMessage(text);

  console.log(`Inbound WhatsApp message ${messageId}`);

  let lead = await findLeadByPhone(supabase, from);
  const isNewLead = !lead;
  if (!lead) lead = await createWhatsAppLead(supabase, from, value, optOut);

  await supabase.from('whatsapp_inbound_messages').update({ lead_id: lead.id }).eq('message_id', messageId);

  // STOP / UNSUBSCRIBE / توقف / إلغاء: opt out, send nothing, log it.
  if (optOut) {
    if (!isNewLead) {
      const { error } = await supabase
        .from('leads')
        .update({ do_not_contact: true, whatsapp_opt_in: false, last_activity_at: new Date().toISOString() })
        .eq('id', lead.id);
      if (error) throw new Error(`Opt-out update failed: ${errSummary(error)}`);
    }
    await supabase.from('ai_channel_interactions').insert({
      lead_id: lead.id,
      channel: 'whatsapp',
      direction: 'inbound',
      status: 'completed',
      transcript: text,
      metadata: { message_id: messageId, timestamp, ai_response: false, opt_out: true },
    });
    await supabase.from('activities').insert({
      lead_id: lead.id,
      type: 'whatsapp',
      title: 'Opted out via WhatsApp',
      body: 'The lead sent an opt-out keyword on WhatsApp. Marked do not contact and WhatsApp opt-in removed.',
      created_by_type: 'system',
      metadata: { channel: 'whatsapp', message_id: messageId, opt_out: true },
    });
    console.log(`Lead ${lead.id} opted out via WhatsApp`);
    return;
  }

  await notifyAssignedAgent(supabase, lead, text);

  if (isNewLead) {
    await supabase.from('ai_channel_interactions').insert({
      lead_id: lead.id,
      channel: 'whatsapp',
      direction: 'inbound',
      status: 'completed',
      transcript: text,
      metadata: { message_id: messageId, timestamp, ai_response: false, new_lead: true },
    });
    return;
  }

  // Get conversation history
  const { data: history } = await supabase
    .from('ai_channel_interactions')
    .select('*')
    .eq('lead_id', lead.id)
    .eq('channel', 'whatsapp')
    .order('created_at', { ascending: true })
    .limit(20);
  const conversationHistory: any[] = history || [];

  // Check if AI should respond
  const shouldAIRespond = !lead.do_not_contact &&
                          (lead.whatsapp_opt_in !== false) &&
                          (lead.ai_enabled_override !== false);

  if (!shouldAIRespond) {
    // Log the message but don't auto-respond
    await supabase.from('ai_channel_interactions').insert({
      lead_id: lead.id,
      channel: 'whatsapp',
      direction: 'inbound',
      status: 'completed',
      transcript: text,
      metadata: { message_id: messageId, timestamp, ai_response: false }
    });

    // Create task for human agent
    await supabase.from('activities').insert({
      lead_id: lead.id,
      type: 'task',
      title: 'WhatsApp message requires response',
      body: `Lead sent: "${text.substring(0, 200)}..."`,
      created_by_type: 'system',
    });
    return;
  }

  // Generate AI response
  const aiResponse = await generateAIResponse(text, lead, conversationHistory);

  // Log inbound message
  await supabase
    .from('ai_channel_interactions')
    .insert({
      lead_id: lead.id,
      channel: 'whatsapp',
      direction: 'inbound',
      status: 'completed',
      transcript: text,
      sentiment: aiResponse.sentiment,
      metadata: {
        message_id: messageId,
        timestamp,
        detected_intent: aiResponse.intent
      }
    });

  // Send AI response. From here on the message counts as handled, even if a later step fails.
  progress.replySent = true;
  const sentSuccessfully = await sendWhatsAppReply(from, aiResponse.reply);

  // Log outbound response
  await supabase.from('ai_channel_interactions').insert({
    lead_id: lead.id,
    channel: 'whatsapp',
    direction: 'outbound',
    status: sentSuccessfully ? 'completed' : 'failed',
    transcript: aiResponse.reply,
    ai_model: OPENAI_FAST_MODEL,
    metadata: {
      in_reply_to: messageId,
      intent: aiResponse.intent,
      suggested_action: aiResponse.suggestedAction
    }
  });

  await supabase
    .from('leads')
    .update({
      last_ai_contact_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
      ai_engagement_score: (lead.ai_engagement_score || 0) + 1
    })
    .eq('id', lead.id);

  // Log activity
  await supabase.from('activities').insert({
    lead_id: lead.id,
    type: 'whatsapp',
    title: 'AI WhatsApp Conversation',
    body: `Lead: "${text.substring(0, 100)}..." | AI: "${aiResponse.reply.substring(0, 100)}..."`,
    created_by_type: 'system',
  });

  // Handle suggested actions
  if (aiResponse.suggestedAction === 'escalate_to_agent' || aiResponse.suggestedAction === 'schedule_callback') {
    await supabase.from('activities').insert({
      lead_id: lead.id,
      type: 'task',
      title: aiResponse.suggestedAction === 'escalate_to_agent'
        ? '🚨 Lead requests human callback'
        : '📞 Schedule callback for lead',
      body: `AI detected: ${aiResponse.intent}. Last message: "${text.substring(0, 200)}"`,
      created_by_type: 'system',
    });
  }
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Handle webhook verification for Meta
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');

    const VERIFY_TOKEN = Deno.env.get('WHATSAPP_VERIFY_TOKEN');

    if (VERIFY_TOKEN && mode === 'subscribe' && token === VERIFY_TOKEN) {
      console.log('Webhook verified');
      return new Response(challenge, { status: 200, headers: corsHeaders });
    }
    return new Response('Forbidden', { status: 403, headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Only Meta may post here: the body must be signed with the Meta app secret.
    const rawBody = await req.text();
    if (!(await isMetaRequest(req, rawBody, ['WHATSAPP_APP_SECRET', 'META_APP_SECRET']))) {
      return new Response('Unauthorized', { status: 401, headers: corsHeaders });
    }
    const body = JSON.parse(rawBody);
    console.log('WhatsApp webhook received');

    // Handle incoming messages
    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const messages = value?.messages;

    if (!messages || messages.length === 0) {
      // Status update or other notification
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    for (const msg of messages) {
      const messageId: string | undefined = msg.id;
      if (!messageId) continue;

      // Claim the message id first: Meta retries deliveries, and each message must be
      // handled (and replied to) at most once.
      const { data: claimed, error: claimError } = await supabase
        .from('whatsapp_inbound_messages')
        .upsert({ message_id: messageId }, { onConflict: 'message_id', ignoreDuplicates: true })
        .select('message_id');
      if (claimError) throw new Error(`Could not record message ${messageId}: ${errSummary(claimError)}`);
      if (!claimed || claimed.length === 0) {
        console.log(`Duplicate WhatsApp message ${messageId}, already handled`);
        continue;
      }

      const progress = { replySent: false };
      try {
        await handleInboundMessage(supabase, msg, value, progress);
      } catch (e) {
        // Release the claim so Meta's retry can process it, unless a reply already went out.
        if (!progress.replySent) {
          await supabase.from('whatsapp_inbound_messages').delete().eq('message_id', messageId);
        }
        throw e;
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: unknown) {
    console.error('Error in ai-whatsapp-bot function:', errSummary(error));
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);
