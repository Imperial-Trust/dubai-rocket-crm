import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { checkLeadAccess, requireUser } from "../_shared/auth.ts";
import { OPENAI_API, OPENAI_FAST_MODEL, FAST_MODEL_OPTIONS, openaiApiKey } from "../_shared/openai.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Real estate system prompt - consistent with WhatsApp bot
const REAL_ESTATE_SYSTEM_PROMPT = `You are a professional real estate voice assistant for a Dubai property agency. Your role is to:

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

VOICE CALL SPECIFIC INSTRUCTIONS:
- Keep responses SHORT and conversational (under 50 words)
- Speak naturally, use filler words occasionally like "Well," or "So,"
- Pause for user responses
- If they seem confused, simplify your language
- Always confirm understanding before moving on

ALWAYS:
- Be warm, professional, and helpful
- Use the lead's name when possible
- End with a clear question to keep the conversation flowing
- If they want to speak to a human, acknowledge and say you'll arrange a callback

NEVER:
- Make up property details you don't know
- Promise specific returns or guarantees
- Be pushy or aggressive
- Give long monologues`;

interface ConversationMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface AIResponse {
  reply: string;
  intent: string;
  sentiment: string;
  suggestedAction?: string;
}

// Generate AI response using Lovable AI (Gemini)
async function generateAIResponse(
  userMessage: string,
  leadContext: any,
  conversationHistory: ConversationMessage[]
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
    ...conversationHistory.slice(-10),
    { role: 'user', content: userMessage }
  ];

  console.log('Calling Lovable AI with messages:', messages.length);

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
            description: 'Analyze the voice message and generate a spoken response',
            parameters: {
              type: 'object',
              properties: {
                reply: { type: 'string', description: 'The spoken response (keep under 50 words for voice)' },
                intent: { 
                  type: 'string', 
                  enum: ['inquiry', 'viewing_request', 'price_question', 'callback_request', 'objection', 'general', 'ready_to_buy', 'greeting'],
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
    reply: data.choices?.[0]?.message?.content || "I'm here to help you find your perfect property in Dubai. What are you looking for?",
    intent: 'general',
    sentiment: 'neutral'
  };
}

// Convert text to speech using ElevenLabs
async function textToSpeech(text: string, voiceId: string = 'JBFqnCBsd6RMkjVDRZzb'): Promise<string> {
  const ELEVENLABS_API_KEY = Deno.env.get('ELEVENLABS_API_KEY');
  
  if (!ELEVENLABS_API_KEY) {
    throw new Error('ELEVENLABS_API_KEY is not configured');
  }

  console.log('Generating TTS for:', text.substring(0, 50) + '...');

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': ELEVENLABS_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_turbo_v2_5', // Fast model for real-time
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0.3,
          use_speaker_boost: true,
          speed: 1.0
        }
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error('ElevenLabs TTS error:', errorText);
    throw new Error(`TTS failed: ${response.status}`);
  }

  const audioBuffer = await response.arrayBuffer();
  return base64Encode(audioBuffer);
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders);
    if (!auth.ok) return auth.response;

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { action, leadId, userMessage, conversationId } = await req.json();
    console.log('Voice call action:', action, 'leadId:', leadId);

    // Get lead context if leadId provided
    let leadContext = null;
    if (leadId) {
      const denied = await checkLeadAccess(auth, leadId, corsHeaders);
      if (denied) return denied;
      const { data: lead } = await supabase
        .from('leads')
        .select('*')
        .eq('id', leadId)
        .single();
      leadContext = lead;

      // Check opt-out
      if (lead?.do_not_call || lead?.do_not_contact) {
        return new Response(
          JSON.stringify({ error: 'Lead has opted out of calls' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Get conversation history
    let conversationHistory: ConversationMessage[] = [];
    // History is per lead: without a leadId this used to return transcripts from every lead.
    if (leadId) {
      const query = supabase
        .from('ai_channel_interactions')
        .select('direction, transcript')
        .eq('channel', 'voice')
        .order('created_at', { ascending: true })
        .limit(20);

      if (leadId) {
        query.eq('lead_id', leadId);
      }

      const { data: history } = await query;
      
      if (history) {
        conversationHistory = history.map((h: any) => ({
          role: h.direction === 'inbound' ? 'user' as const : 'assistant' as const,
          content: h.transcript || ''
        }));
      }
    }

    if (action === 'initiate') {
      // Start a new voice conversation
      const greeting = leadContext 
        ? `Hi ${leadContext.full_name.split(' ')[0]}! This is your property consultant from Dubai. I noticed you were interested in real estate here. Is now a good time to chat about what you're looking for?`
        : "Hello! This is your Dubai property consultant. I'm here to help you find your perfect property. What are you looking for today?";

      // Generate audio for greeting
      const audioBase64 = await textToSpeech(greeting);

      // Log the interaction
      const { data: interaction } = await supabase
        .from('ai_channel_interactions')
        .insert({
          lead_id: leadId,
          channel: 'voice',
          direction: 'outbound',
          status: 'in_progress',
          transcript: greeting,
          ai_model: `hybrid-${OPENAI_FAST_MODEL}-elevenlabs`,
          metadata: { type: 'greeting' }
        })
        .select()
        .single();

      // Log activity
      await supabase.from('activities').insert({
        lead_id: leadId,
        type: 'ai_call',
        title: 'AI Voice Call Initiated (Hybrid)',
        body: `Hybrid AI voice call started - Gemini for logic, ElevenLabs for voice`,
        created_by_type: 'system',
      });

      return new Response(
        JSON.stringify({
          success: true,
          conversationId: interaction?.id,
          text: greeting,
          audio: audioBase64,
          audioFormat: 'mp3'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'respond') {
      // Process user message and generate response
      if (!userMessage) {
        throw new Error('userMessage is required for respond action');
      }

      // Log inbound message
      await supabase.from('ai_channel_interactions').insert({
        lead_id: leadId,
        channel: 'voice',
        direction: 'inbound',
        status: 'completed',
        transcript: userMessage,
        metadata: { conversationId }
      });

      // Generate AI response using Gemini
      const aiResponse = await generateAIResponse(userMessage, leadContext, conversationHistory);

      // Generate audio using ElevenLabs
      const audioBase64 = await textToSpeech(aiResponse.reply);

      // Log outbound response
      await supabase.from('ai_channel_interactions').insert({
        lead_id: leadId,
        channel: 'voice',
        direction: 'outbound',
        status: 'completed',
        transcript: aiResponse.reply,
        sentiment: aiResponse.sentiment,
        ai_model: `hybrid-${OPENAI_FAST_MODEL}-elevenlabs`,
        metadata: { 
          intent: aiResponse.intent,
          suggestedAction: aiResponse.suggestedAction,
          conversationId 
        }
      });

      // Update lead engagement
      if (leadId) {
        await supabase
          .from('leads')
          .update({ 
            last_ai_contact_at: new Date().toISOString(),
            last_activity_at: new Date().toISOString(),
            ai_engagement_score: (leadContext?.ai_engagement_score || 0) + 1
          })
          .eq('id', leadId);

        // Create task if escalation needed
        if (aiResponse.suggestedAction === 'escalate_to_agent' || aiResponse.suggestedAction === 'schedule_callback') {
          await supabase.from('activities').insert({
            lead_id: leadId,
            type: 'task',
            title: aiResponse.suggestedAction === 'escalate_to_agent' 
              ? '🚨 Voice call - Lead requests human callback'
              : '📞 Voice call - Schedule callback for lead',
            body: `AI detected: ${aiResponse.intent}. User said: "${userMessage.substring(0, 200)}"`,
            created_by_type: 'system',
          });
        }
      }

      return new Response(
        JSON.stringify({
          success: true,
          text: aiResponse.reply,
          audio: audioBase64,
          audioFormat: 'mp3',
          intent: aiResponse.intent,
          sentiment: aiResponse.sentiment,
          suggestedAction: aiResponse.suggestedAction
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'end') {
      // End the conversation
      const farewell = "Thank you for your time! I'll have one of our agents follow up with you. Have a great day!";
      const audioBase64 = await textToSpeech(farewell);

      // Log final interaction
      await supabase.from('ai_channel_interactions').insert({
        lead_id: leadId,
        channel: 'voice',
        direction: 'outbound',
        status: 'completed',
        transcript: farewell,
        ai_model: `hybrid-${OPENAI_FAST_MODEL}-elevenlabs`,
        metadata: { type: 'farewell', conversationId }
      });

      // Log activity
      if (leadId) {
        await supabase.from('activities').insert({
          lead_id: leadId,
          type: 'call',
          title: 'AI Voice Call Completed',
          body: 'Hybrid AI voice conversation ended',
          created_by_type: 'system',
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          text: farewell,
          audio: audioBase64,
          audioFormat: 'mp3'
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Invalid action. Use: initiate, respond, or end' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in ai-voice-call function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);
