import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkLeadAccess, requireUser } from "../_shared/auth.ts";
import { findBlockedAddresses, listUnsubscribeHeaders, NOREPLY_SENDER } from "../_shared/email-optout.ts";
import { OPENAI_API, OPENAI_FAST_MODEL, FAST_MODEL_OPTIONS, openaiApiKey } from "../_shared/openai.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface EmailSequenceRequest {
  leadId: string;
  sequenceType: 'welcome' | 'follow_up' | 'nurture' | 're_engagement';
  forceResend?: boolean;
}

const SEQUENCE_CONFIGS = {
  welcome: {
    totalSteps: 3,
    delays: [0, 24 * 60, 72 * 60], // 0, 24h, 72h in minutes
  },
  follow_up: {
    totalSteps: 4,
    delays: [0, 48 * 60, 120 * 60, 168 * 60], // 0, 2d, 5d, 7d
  },
  nurture: {
    totalSteps: 5,
    delays: [0, 168 * 60, 336 * 60, 504 * 60, 672 * 60], // weekly for 4 weeks
  },
  re_engagement: {
    totalSteps: 2,
    delays: [0, 72 * 60], // 0, 3d
  },
};

async function generateEmailContent(
  lead: any,
  sequenceType: string,
  stepNumber: number
): Promise<{ subject: string; html: string }> {
  const OPENAI_API_KEY = openaiApiKey();

  const prompts: Record<string, string> = {
    welcome_1: `Write a warm welcome email for a new real estate lead named ${lead.full_name}. 
      They're interested in Dubai properties${lead.preferred_area ? ` in ${lead.preferred_area}` : ''}.
      ${lead.budget_max ? `Budget: AED ${lead.budget_min || 0} - ${lead.budget_max}` : ''}
      Keep it professional, warm, and under 150 words. Include a call to schedule a consultation.`,
    
    welcome_2: `Write a follow-up email showcasing 3 featured properties in Dubai that match this lead's criteria.
      Lead: ${lead.full_name}
      Area preference: ${lead.preferred_area || 'Not specified'}
      Property type: ${lead.preferred_unit_type || 'apartment or villa'}
      Purpose: ${lead.purpose || 'investment or living'}
      Make up compelling property descriptions. Under 200 words.`,
    
    welcome_3: `Write a value-add email about Dubai real estate market insights for ${lead.full_name}.
      Include: Current market trends, ROI potential, and payment plan options.
      End with an offer for a free consultation. Under 180 words.`,
    
    follow_up_1: `Write a gentle follow-up email to ${lead.full_name} who showed interest in Dubai properties.
      Reference their interest and offer to answer any questions. Under 100 words.`,
    
    follow_up_2: `Write a second follow-up email highlighting a "hot property" or limited time offer.
      Create urgency without being pushy. For ${lead.full_name}. Under 120 words.`,
    
    follow_up_3: `Write a helpful email sharing a case study or success story about a Dubai property investor.
      Make it relatable for ${lead.full_name}. Under 150 words.`,
    
    follow_up_4: `Write a final "checking in" email offering to help whenever ${lead.full_name} is ready.
      Be understanding, no pressure. Leave door open. Under 80 words.`,
    
    nurture_1: `Write a monthly newsletter-style email with Dubai property market updates for ${lead.full_name}.
      Include: New project launches, price trends, investment tips. Under 200 words.`,
    
    re_engagement_1: `Write a re-engagement email for ${lead.full_name} who hasn't responded in a while.
      Include an exclusive offer or new properties. Be warm, not desperate. Under 100 words.`,
    
    re_engagement_2: `Write a final "We miss you" email with a special incentive for ${lead.full_name}.
      Offer something valuable to restart the conversation. Under 80 words.`,
  };

  const promptKey = `${sequenceType}_${stepNumber}`;
  const prompt = prompts[promptKey] || prompts[`${sequenceType}_1`];

  const response = await fetch(`${OPENAI_API}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_FAST_MODEL,
      ...FAST_MODEL_OPTIONS,
      messages: [
        { 
          role: 'system', 
          content: `You are an expert email copywriter for a premium Dubai real estate agency. 
            Write personalized, engaging emails that convert leads. 
            Return JSON with "subject" and "html" fields.
            The HTML should be well-formatted with proper styling.` 
        },
        { role: 'user', content: prompt }
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'generate_email',
            description: 'Generate email subject and HTML content',
            parameters: {
              type: 'object',
              properties: {
                subject: { type: 'string', description: 'Email subject line (under 60 chars)' },
                html: { type: 'string', description: 'Email HTML content with inline styles' }
              },
              required: ['subject', 'html']
            }
          }
        }
      ],
      tool_choice: { type: 'function', function: { name: 'generate_email' } }
    }),
  });

  if (!response.ok) {
    throw new Error(`AI API call failed: ${response.status}`);
  }

  const data = await response.json();
  const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
  
  if (toolCall?.function?.arguments) {
    const content = JSON.parse(toolCall.function.arguments);
    // Wrap in email template
    return {
      subject: content.subject,
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          ${content.html}
          <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
          <p style="font-size: 12px; color: #666;">
            Dubai Premium Properties<br>
            Your trusted partner in Dubai real estate<br>
            <a href="mailto:info@dubaiproperties.com">info@dubaiproperties.com</a>
          </p>
          <p style="font-size: 10px; color: #999;">
            To unsubscribe from these emails, please reply with "UNSUBSCRIBE".
          </p>
        </body>
        </html>
      `
    };
  }

  // Fallback
  return {
    subject: `Updates from Dubai Properties - ${lead.full_name}`,
    html: `<p>Dear ${lead.full_name},</p><p>Thank you for your interest in Dubai properties. We'd love to help you find your perfect property.</p><p>Best regards,<br>Your Real Estate Team</p>`
  };
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders, { allowService: true });
    if (!auth.ok) return auth.response;

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (!RESEND_API_KEY) {
      return new Response(
        JSON.stringify({ error: 'RESEND_API_KEY not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const resend = new Resend(RESEND_API_KEY);
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { leadId, sequenceType, forceResend }: EmailSequenceRequest = await req.json();

    if (!leadId || !sequenceType) {
      return new Response(
        JSON.stringify({ error: 'leadId and sequenceType are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Only someone who can work this lead (or an internal job) may email it.
    const leadDenied = await checkLeadAccess(auth, leadId, corsHeaders);
    if (leadDenied) return leadDenied;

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

    if (!lead.email) {
      return new Response(
        JSON.stringify({ error: 'Lead has no email address' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (lead.do_not_contact) {
      return new Response(
        JSON.stringify({ error: 'Lead has opted out of contact' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Never email an address that unsubscribed, bounced or complained.
    const blocked = await findBlockedAddresses(supabase, [lead.email]);
    if (blocked.size > 0) {
      return new Response(
        JSON.stringify({ error: 'Lead has unsubscribed from email', code: 'RECIPIENT_OPTED_OUT' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check for existing sequence
    let { data: sequence } = await supabase
      .from('ai_email_sequences')
      .select('*')
      .eq('lead_id', leadId)
      .eq('sequence_type', sequenceType)
      .eq('status', 'active')
      .single();

    const config = SEQUENCE_CONFIGS[sequenceType];

    if (!sequence) {
      // Create new sequence
      const { data: newSequence, error: seqError } = await supabase
        .from('ai_email_sequences')
        .insert({
          lead_id: leadId,
          sequence_type: sequenceType,
          current_step: 1,
          total_steps: config.totalSteps,
          status: 'active',
          next_email_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (seqError) {
        throw seqError;
      }
      sequence = newSequence;
    }

    // Generate and send email
    const emailContent = await generateEmailContent(lead, sequenceType, sequence.current_step);

    // The Resend SDK returns { data, error } and does not throw on API errors.
    const { data: sendData, error: sendError } = await resend.emails.send({
      from: 'Imperial Trust <noreply@imperialtrust.ae>',
      to: [lead.email],
      subject: emailContent.subject,
      html: emailContent.html,
      headers: listUnsubscribeHeaders(NOREPLY_SENDER),
    });

    if (sendError || !sendData?.id) {
      console.error('AI sequence email failed:', { leadId, sequenceId: sequence.id, error: sendError?.name ?? 'no_id' });
      return new Response(
        JSON.stringify({ error: 'Email could not be sent', details: sendError?.message ?? 'No message id returned' }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const emailResponse = { data: sendData };
    console.log('AI sequence email sent:', { leadId, sequenceId: sequence.id, resendId: sendData.id });

    // Log interaction
    await supabase.from('ai_channel_interactions').insert({
      lead_id: leadId,
      channel: 'email',
      direction: 'outbound',
      status: 'completed',
      ai_model: OPENAI_FAST_MODEL,
      transcript: emailContent.html,
      metadata: {
        subject: emailContent.subject,
        sequence_type: sequenceType,
        step: sequence.current_step,
        email_id: emailResponse.data?.id,
      }
    });

    // Update sequence
    const nextStep = sequence.current_step + 1;
    const isCompleted = nextStep > config.totalSteps;
    const nextEmailDelay = isCompleted ? null : config.delays[nextStep - 1];
    const nextEmailAt = nextEmailDelay 
      ? new Date(Date.now() + nextEmailDelay * 60 * 1000).toISOString()
      : null;

    await supabase
      .from('ai_email_sequences')
      .update({
        current_step: nextStep,
        status: isCompleted ? 'completed' : 'active',
        next_email_at: nextEmailAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sequence.id);

    // Log activity
    await supabase.from('activities').insert({
      lead_id: leadId,
      type: 'email',
      title: `AI Email Sent: ${sequenceType} (Step ${sequence.current_step}/${config.totalSteps})`,
      body: `Subject: ${emailContent.subject}`,
      created_by_type: 'system',
    });

    // Update lead
    await supabase
      .from('leads')
      .update({ 
        last_ai_contact_at: new Date().toISOString(),
        ai_engagement_score: (lead.ai_engagement_score || 0) + 1
      })
      .eq('id', leadId);

    return new Response(
      JSON.stringify({ 
        success: true, 
        emailId: emailResponse.data?.id,
        sequence: {
          step: sequence.current_step,
          total: config.totalSteps,
          nextEmailAt,
          status: isCompleted ? 'completed' : 'active'
        }
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in ai-email-sequence function:', error instanceof Error ? error.message : 'unknown error');
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);
