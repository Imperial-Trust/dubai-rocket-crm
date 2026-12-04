import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";
import { isMetaRequest } from "../_shared/guards.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Escape special characters for Telegram MarkdownV2
function escapeMarkdown(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}

async function sendTelegramNotification(
  supabaseAdmin: any,
  lead: { id: string; full_name: string; phone: string; source: string; source_campaign?: string },
) {
  const telegramBotToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!telegramBotToken) return;

  try {
    const appUrl = "https://dubai-rocket-crm.lovable.app";
    const leadLink = `${appUrl}/leads/${lead.id}`;

    // Get all admin telegram chat IDs
    const { data: adminRoles } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");

    const chatIds = new Set<string>();

    if (adminRoles && adminRoles.length > 0) {
      const adminIds = adminRoles.map((r: any) => r.user_id);
      const { data: adminProfiles } = await supabaseAdmin
        .from("profiles")
        .select("telegram_chat_id")
        .in("id", adminIds);

      adminProfiles?.forEach((profile: any) => {
        const cid = profile.telegram_chat_id?.trim();
        if (cid && /^-?\d+$/.test(cid)) chatIds.add(cid);
      });
    }

    if (chatIds.size === 0) {
      console.log("[receive-meta-lead] No Telegram chat IDs found for admins");
      return;
    }

    const name = escapeMarkdown(lead.full_name);
    const phone = escapeMarkdown(lead.phone);
    const source = escapeMarkdown(lead.source);
    const campaign = lead.source_campaign ? escapeMarkdown(lead.source_campaign) : null;

    let message = `🆕 *New Lead Received*\n\n*Name:* ${name}\n*Phone:* ${phone}\n*Source:* ${source}`;
    if (campaign) message += `\n*Campaign:* ${campaign}`;
    message += `\n\n[👤 View Lead](${leadLink})`;

    for (const chatId of chatIds) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: "MarkdownV2", disable_web_page_preview: true }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.ok) {
          console.error("[receive-meta-lead] Telegram failed:", { chatId, error: result?.description });
          // Fallback plain text
          const plainMsg = `🆕 New Lead Received\n\nName: ${lead.full_name}\nPhone: ${lead.phone}\nSource: ${lead.source}${lead.source_campaign ? `\nCampaign: ${lead.source_campaign}` : ""}\n\n👤 View Lead: ${leadLink}`;
          await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text: plainMsg }),
          });
        } else {
          console.log(`[receive-meta-lead] Telegram sent to ${chatId}`);
        }
      } catch (tgErr) {
        console.error("[receive-meta-lead] Telegram error:", chatId, tgErr);
      }
    }
  } catch (err) {
    console.error("[receive-meta-lead] Telegram notification error:", err);
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  console.log(`[receive-meta-lead] ${req.method} request`);

  // TEST ENDPOINT: POST ?test=true
  if (req.method === "POST" && url.searchParams.get("test") === "true") {
    // Creates a real lead, so only a signed-in CRM user may use it.
    const auth = await requireUser(req, corsHeaders);
    if (!auth.ok) return auth.response;
    try {
      const body = await req.json();
      console.log("[receive-meta-lead] Test lead:", JSON.stringify(body));

      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
      );

      const { data, error } = await supabase
        .from("leads")
        .insert({
          full_name: body.full_name || "Meta Test Lead",
          phone: body.phone || "+1234567890",
          email: body.email || null,
          source: "Meta",
          source_campaign: body.campaign || "Test Campaign",
          status: "New",
          temperature: "Warm",
          lead_notes: body.notes || "Test lead from Meta webhook",
          preferred_area: body.area || null,
        })
        .select()
        .single();

      if (error) {
        console.error("[receive-meta-lead] Insert error:", error);
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await supabase.from("activities").insert({
        lead_id: data.id,
        type: "lead_created",
        title: "Lead imported from Meta",
        body: "Test lead via Meta webhook",
        created_by_type: "system",
      });

      // Send Telegram notification for new lead
      await sendTelegramNotification(supabase, {
        id: data.id,
        full_name: data.full_name,
        phone: data.phone,
        source: data.source,
        source_campaign: data.source_campaign,
      });

      console.log("[receive-meta-lead] Created:", data.id);
      return new Response(JSON.stringify({ success: true, lead: data }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (e) {
      console.error("[receive-meta-lead] Error:", e);
      return new Response(JSON.stringify({ error: "Failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  // META WEBHOOK VERIFICATION (GET)
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    const verifyToken = Deno.env.get("META_VERIFY_TOKEN");
    console.log("[receive-meta-lead] Verification:", { mode });

    if (verifyToken && mode === "subscribe" && token === verifyToken) {
      console.log("[receive-meta-lead] Verified!");
      return new Response(challenge || "", { status: 200, headers: corsHeaders });
    }
    return new Response("Forbidden", { status: 403, headers: corsHeaders });
  }

  // META WEBHOOK EVENT (POST)
  if (req.method === "POST") {
    try {
      const body = await req.text();
      // Only Meta may post here: the body must be signed with the Meta app secret.
      if (!(await isMetaRequest(req, body, ["META_APP_SECRET"]))) {
        return new Response("Unauthorized", { status: 401, headers: corsHeaders });
      }
      console.log("[receive-meta-lead] Webhook body:", body);

      const payload = JSON.parse(body);

      if (payload.object === "page") {
        const supabase = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
        );

        for (const entry of payload.entry || []) {
          for (const change of entry.changes || []) {
            if (change.field === "leadgen") {
              const { leadgen_id, page_id, form_id, ad_id } = change.value;
              console.log(`[receive-meta-lead] Processing lead ${leadgen_id}`);

              const accessToken = Deno.env.get("META_ACCESS_TOKEN");
              if (!accessToken) {
                console.error("[receive-meta-lead] META_ACCESS_TOKEN not set");
                continue;
              }

              const leadRes = await fetch(
                `https://graph.facebook.com/v18.0/${leadgen_id}?access_token=${accessToken}`
              );

              if (!leadRes.ok) {
                console.error("[receive-meta-lead] Failed to fetch lead:", await leadRes.text());
                continue;
              }

              const leadData = await leadRes.json();
              console.log("[receive-meta-lead] Lead data:", JSON.stringify(leadData));

              const fields: Record<string, string> = {};
              const formAnswers: string[] = [];
              
              for (const f of leadData.field_data || []) {
                const fieldName = f.name;
                const fieldValue = f.values?.[0] || "";
                fields[fieldName.toLowerCase()] = fieldValue;
                if (fieldValue) {
                  formAnswers.push(`${fieldName}: ${fieldValue}`);
                }
              }

              const fullName = fields.full_name || fields.name ||
                `${fields.first_name || ""} ${fields.last_name || ""}`.trim() ||
                "Meta Lead";
              const phone = fields.phone_number || fields.phone || fields.mobile || "+0000000000";
              const email = fields.email || null;

              const leadNotes = [
                `📋 Meta Lead Ads`,
                `📄 Form ID: ${form_id}`,
                ad_id ? `📢 Ad ID: ${ad_id}` : null,
                `📅 Page ID: ${page_id}`,
                `🔗 Lead ID: ${leadgen_id}`,
                '',
                '--- Form Answers ---',
                ...formAnswers
              ].filter(Boolean).join('\n');

              const sourceCampaign = `Form: ${form_id}${ad_id ? ` | Ad: ${ad_id}` : ""}`;

              const { data: newLead, error } = await supabase
                .from("leads")
                .insert({
                  full_name: fullName,
                  phone,
                  email,
                  source: "Meta",
                  source_campaign: sourceCampaign,
                  status: "New",
                  temperature: "Warm",
                  lead_notes: leadNotes,
                  language: fields.locale || null,
                  nationality: fields.country || null,
                  preferred_area: fields.city || fields.location || null,
                })
                .select()
                .single();

              if (error) {
                console.error("[receive-meta-lead] Insert error:", error);
              } else {
                console.log("[receive-meta-lead] Created lead:", newLead.id);

                await supabase.from("activities").insert({
                  lead_id: newLead.id,
                  type: "lead_created",
                  title: "Lead imported from Meta",
                  body: `Facebook/Instagram lead. Form: ${form_id}`,
                  created_by_type: "system",
                });

                // Send Telegram notification for new lead
                await sendTelegramNotification(supabase, {
                  id: newLead.id,
                  full_name: fullName,
                  phone,
                  source: "Meta",
                  source_campaign: sourceCampaign,
                });
              }
            }
          }
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (e) {
      console.error("[receive-meta-lead] Error:", e);
      return new Response(JSON.stringify({ error: "Failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  return new Response("OK", { status: 200, headers: corsHeaders });
});