import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const WINDOW_MS = 24 * 60 * 60 * 1000;
const GRAPH = 'https://graph.facebook.com/v22.0';

interface WhatsAppRequest {
  action?: 'send' | 'status' | 'list_templates';
  leadId?: string;
  message?: string;
  templateName?: string;
  templateLanguage?: string;
  templateComponents?: unknown[];
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    // Verified session (or internal service call from ai-orchestrator)
    const auth = await requireUser(req, corsHeaders, { allowService: true });
    if (!auth.ok) return auth.response;

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const body: WhatsAppRequest = await req.json().catch(() => ({}));
    const action = body.action ?? 'send';

    const WHATSAPP_ACCESS_TOKEN = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
    const WHATSAPP_PHONE_NUMBER_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');

    // ---- Template list (any signed-in user) ----
    if (action === 'list_templates') {
      const WABA_ID = Deno.env.get('WHATSAPP_BUSINESS_ACCOUNT_ID');
      if (!WABA_ID || !WHATSAPP_ACCESS_TOKEN) {
        return json({ templates: [], configured: false });
      }
      const r = await fetch(`${GRAPH}/${WABA_ID}/message_templates?fields=name,status,language,components&limit=100`, {
        headers: { Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}` },
      });
      const d = await r.json();
      if (!r.ok) return json({ error: 'Could not load templates', details: d }, r.status);
      const templates = (d.data ?? []).filter((t: any) => t.status === 'APPROVED');
      return json({ templates, configured: true });
    }

    // ---- Lead lookup (server-side; never trust a client phone number) ----
    if (!body.leadId || typeof body.leadId !== 'string') {
      return json({ error: 'leadId is required', code: 'LEAD_REQUIRED' }, 400);
    }
    const { data: lead, error: leadErr } = await supabase
      .from('leads')
      .select('id, full_name, phone, assigned_to, do_not_contact, whatsapp_opt_in')
      .eq('id', body.leadId)
      .maybeSingle();
    if (leadErr || !lead) return json({ error: 'Lead not found', code: 'LEAD_NOT_FOUND' }, 404);

    // ---- Permission: assigned user, or admin/manager ----
    if (!auth.isService) {
      let allowed = lead.assigned_to === auth.userId;
      if (!allowed) {
        const { data: roles } = await supabase
          .from('user_roles').select('role').eq('user_id', auth.userId!).in('role', ['admin', 'manager']);
        allowed = (roles?.length ?? 0) > 0;
      }
      if (!allowed) {
        return json({ error: 'You can only message leads assigned to you.', code: 'FORBIDDEN' }, 403);
      }
    }

    // ---- 24h customer-service window ----
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    const { data: lastInbound } = await supabase
      .from('ai_channel_interactions')
      .select('created_at')
      .eq('lead_id', lead.id).eq('channel', 'whatsapp').eq('direction', 'inbound')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    const lastInboundAt = lastInbound?.created_at ?? null;
    const windowOpen = !!lastInboundAt && lastInboundAt >= since;
    const windowExpiresAt = lastInboundAt ? new Date(new Date(lastInboundAt).getTime() + WINDOW_MS).toISOString() : null;

    if (action === 'status') {
      return json({
        canSend: !lead.do_not_contact,
        doNotContact: !!lead.do_not_contact,
        windowOpen, lastInboundAt, windowExpiresAt,
      });
    }

    // ---- Send ----
    if (lead.do_not_contact) {
      return json({ error: 'This lead is marked Do Not Contact.', code: 'DO_NOT_CONTACT' }, 403);
    }
    if (!lead.phone) return json({ error: 'Lead has no phone number.', code: 'NO_PHONE' }, 400);

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const templateName = typeof body.templateName === 'string' ? body.templateName.trim() : '';
    if (!message && !templateName) {
      return json({ error: 'Either message or templateName is required', code: 'EMPTY' }, 400);
    }
    if (message.length > 4096) return json({ error: 'Message too long (max 4096 chars)' }, 400);
    if (templateName && !/^[a-z0-9_]{1,512}$/.test(templateName)) {
      return json({ error: 'Invalid template name' }, 400);
    }
    if (!templateName && !windowOpen) {
      return json({
        error: "This lead hasn't messaged you in the last 24 hours. WhatsApp only allows approved template messages outside that window.",
        code: 'OUTSIDE_24H_WINDOW', windowOpen: false, lastInboundAt,
      }, 422);
    }

    if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
      return json({ error: 'WhatsApp credentials not configured' }, 500);
    }

    const to = lead.phone.replace(/[^\d]/g, '');
    const payload = templateName
      ? {
          messaging_product: 'whatsapp', to, type: 'template',
          template: {
            name: templateName,
            language: { code: body.templateLanguage || 'en_US' },
            ...(Array.isArray(body.templateComponents) && body.templateComponents.length ? { components: body.templateComponents } : {}),
          },
        }
      : { messaging_product: 'whatsapp', to, type: 'text', text: { body: message } };

    const response = await fetch(`${GRAPH}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const responseData = await response.json();
    if (!response.ok) {
      console.error('WhatsApp API error:', response.status, JSON.stringify(responseData));
      return json({ error: responseData?.error?.message || 'Failed to send WhatsApp message', details: responseData }, response.status);
    }
    const messageId = responseData.messages?.[0]?.id ?? null;

    let senderName = 'AI orchestrator';
    if (auth.userId) {
      const { data: p } = await supabase.from('profiles').select('full_name').eq('id', auth.userId).maybeSingle();
      senderName = p?.full_name || 'Unknown user';
    }
    const text = message || `Template: ${templateName}`;

    await supabase.from('ai_channel_interactions').insert({
      lead_id: lead.id, channel: 'whatsapp', direction: 'outbound', status: 'completed',
      transcript: text,
      metadata: { message_id: messageId, sent_by: auth.userId, sent_by_name: senderName, template: templateName || null, human: !auth.isService },
    });
    await supabase.from('activities').insert({
      lead_id: lead.id, type: 'whatsapp',
      title: templateName ? `WhatsApp template sent by ${senderName}: ${templateName}` : `WhatsApp sent by ${senderName}`,
      body: text,
      created_by: auth.userId,
      created_by_type: auth.isService ? 'AI' : 'Human',
      metadata: { message_id: messageId, template: templateName || null },
    });
    await supabase.from('leads').update({ last_activity_at: new Date().toISOString() }).eq('id', lead.id);

    return json({ success: true, messageId });
  } catch (error: unknown) {
    console.error('Error in send-whatsapp function:', error);
    return json({ error: 'Internal server error' }, 500);
  }
});
