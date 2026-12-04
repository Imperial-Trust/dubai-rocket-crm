import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isMetaRequest } from "../_shared/guards.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface WhatsAppMessage {
  from: string;
  text: string;
  messageId: string;
  timestamp: string;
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
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  
  if (!LOVABLE_API_KEY) {
    throw new Error('LOVABLE_API_KEY is not configured');
  }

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

  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${LOVABLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-3-flash-preview',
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
    const errorText = await response.text();
    console.error('AI API error:', errorText);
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
        text: `💬 WhatsApp reply from ${lead.full_name}:\n\n${text.substring(0, 500)}\n\nhttps://crm.imperialtrust.ae/leads/${lead.id}`,
      }),
    });
  } catch (e) {
    console.error('notifyAssignedAgent failed:', e);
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
      const from = msg.from;
      const text = msg.text?.body || '';
      const messageId = msg.id;
      const timestamp = msg.timestamp;

      console.log(`Incoming message from ${from}: ${text}`);

      // Match lead by phone: exact digits, then by the last 9 digits (handles +, 00, leading 0)
      const digits = String(from).replace(/\D/g, '');
      let lead: any = null;
      for (const candidate of [digits, `+${digits}`]) {
        const { data } = await supabase.from('leads').select('*').eq('phone', candidate).limit(1).maybeSingle();
        if (data) { lead = data; break; }
      }
      if (!lead && digits.length >= 9) {
        const last9 = digits.slice(-9);
        const { data } = await supabase.from('leads').select('*').ilike('phone', `%${last9}`)
          .order('created_at', { ascending: false }).limit(1).maybeSingle();
        lead = data;
      }
      if (!lead) console.warn('Inbound WhatsApp from unknown number, no lead matched');
      if (lead) await notifyAssignedAgent(supabase, lead, text);

      // Get conversation history
      let conversationHistory: any[] = [];
      if (lead) {
        const { data: history } = await supabase
          .from('ai_channel_interactions')
          .select('*')
          .eq('lead_id', lead.id)
          .eq('channel', 'whatsapp')
          .order('created_at', { ascending: true })
          .limit(20);
        
        conversationHistory = history || [];
      }

      // Check if AI should respond
      const shouldAIRespond = !lead?.do_not_contact && 
                              (lead?.whatsapp_opt_in !== false) &&
                              (lead?.ai_enabled_override !== false);

      if (!shouldAIRespond && lead) {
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

        continue;
      }

      // Generate AI response
      const aiResponse = await generateAIResponse(text, lead, conversationHistory);

      // Log inbound message
      const { data: inboundInteraction } = await supabase
        .from('ai_channel_interactions')
        .insert({
          lead_id: lead?.id,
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
        })
        .select()
        .single();

      // Send AI response
      const sentSuccessfully = await sendWhatsAppReply(from, aiResponse.reply);

      // Log outbound response
      await supabase.from('ai_channel_interactions').insert({
        lead_id: lead?.id,
        channel: 'whatsapp',
        direction: 'outbound',
        status: sentSuccessfully ? 'completed' : 'failed',
        transcript: aiResponse.reply,
        ai_model: 'google/gemini-3-flash-preview',
        metadata: { 
          intent: aiResponse.intent,
          suggested_action: aiResponse.suggestedAction
        }
      });

      // Update lead if exists
      if (lead) {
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
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: unknown) {
    console.error('Error in ai-whatsapp-bot function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);
