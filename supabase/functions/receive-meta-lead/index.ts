import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";
import { isMetaRequest } from "../_shared/guards.ts";
import { nextRoundRobinAgent } from "../_shared/leads-routing.ts";
import { type LeadAlert, sendNewLeadTelegram } from "../_shared/lead-notify.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Telegram alert to admins and the assigned agent (shared with the portal lead intake).
function sendTelegramNotification(supabaseAdmin: any, lead: LeadAlert) {
  return sendNewLeadTelegram(supabaseAdmin, lead, "receive-meta-lead");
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
      console.log("[receive-meta-lead] Test lead request");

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
        console.error("[receive-meta-lead] Insert error:", error.code ?? error.message);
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
        assigned_to: data.assigned_to,
      });

      console.log("[receive-meta-lead] Created:", data.id);
      return new Response(JSON.stringify({ success: true, lead: data }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (e) {
      console.error("[receive-meta-lead] Error:", e instanceof Error ? e.message : String(e));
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
      const payload = JSON.parse(body);
      // Leads that could not be stored. Any failure answers 5xx so Meta retries the
      // delivery; leads already stored are skipped on retry via meta_leadgen_id.
      let failed = 0;

      if (payload.object === "page") {
        const supabase = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
        );

        for (const entry of payload.entry || []) {
          for (const change of entry.changes || []) {
            if (change.field !== "leadgen") continue;

            const { leadgen_id, page_id, form_id, ad_id } = change.value || {};
            if (!leadgen_id) {
              console.error("[receive-meta-lead] leadgen change without leadgen_id");
              continue;
            }
            const leadgenId = String(leadgen_id);
            console.log(`[receive-meta-lead] Processing leadgen ${leadgenId}`);

            // Already stored (a retry of a delivery we handled): nothing to do.
            const { data: existing, error: existingError } = await supabase
              .from("leads")
              .select("id")
              .eq("meta_leadgen_id", leadgenId)
              .maybeSingle();
            if (existingError) {
              console.error("[receive-meta-lead] Dedupe lookup failed:", existingError.code ?? existingError.message);
              failed++;
              continue;
            }
            if (existing) {
              console.log(`[receive-meta-lead] Leadgen ${leadgenId} already stored as lead ${existing.id}, skipping`);
              continue;
            }

            const accessToken = Deno.env.get("META_ACCESS_TOKEN");
            if (!accessToken) {
              console.error("[receive-meta-lead] META_ACCESS_TOKEN not set");
              failed++;
              continue;
            }

            let leadData: any;
            try {
              const leadRes = await fetch(
                `https://graph.facebook.com/v18.0/${encodeURIComponent(leadgenId)}?access_token=${accessToken}`
              );
              if (!leadRes.ok) {
                const errBody = await leadRes.json().catch(() => null);
                console.error("[receive-meta-lead] Failed to fetch leadgen", leadgenId, {
                  status: leadRes.status,
                  code: errBody?.error?.code,
                });
                failed++;
                continue;
              }
              leadData = await leadRes.json();
            } catch (fetchErr) {
              console.error("[receive-meta-lead] Graph request error for leadgen", leadgenId, String(fetchErr));
              failed++;
              continue;
            }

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
            // leads.phone is NOT NULL and the app treats it as a string, so a lead without a
            // phone is stored with an empty phone (never a fake dialable number) and tagged.
            const phone = (fields.phone_number || fields.phone || fields.mobile || "").trim();
            const email = fields.email || null;
            const missingPhone = !phone;

            const leadNotes = [
              `📋 Meta Lead Ads`,
              `📄 Form ID: ${form_id}`,
              ad_id ? `📢 Ad ID: ${ad_id}` : null,
              `📅 Page ID: ${page_id}`,
              `🔗 Lead ID: ${leadgenId}`,
              missingPhone ? `⚠️ No phone number in the form: contact by email` : null,
              '',
              '--- Form Answers ---',
              ...formAnswers
            ].filter((line) => line !== null).join('\n');

            const sourceCampaign = `Form: ${form_id}${ad_id ? ` | Ad: ${ad_id}` : ""}`;

            // Round-robin to an active agent; unassigned (admins only) when there are none.
            const assignedTo = await nextRoundRobinAgent(supabase, "receive-meta-lead");

            const { data: inserted, error } = await supabase
              .from("leads")
              .upsert({
                meta_leadgen_id: leadgenId,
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
                assigned_to: assignedTo,
                tags: missingPhone ? ["needs_phone"] : null,
              }, { onConflict: "meta_leadgen_id", ignoreDuplicates: true })
              .select();

            if (error) {
              console.error("[receive-meta-lead] Insert error for leadgen", leadgenId, error.code ?? error.message);
              failed++;
              continue;
            }

            const newLead = inserted?.[0];
            if (!newLead) {
              // A concurrent delivery stored it first.
              console.log(`[receive-meta-lead] Leadgen ${leadgenId} stored concurrently, skipping`);
              continue;
            }

            console.log("[receive-meta-lead] Created lead:", newLead.id, assignedTo ? "assigned" : "unassigned");

            await supabase.from("activities").insert({
              lead_id: newLead.id,
              type: "lead_created",
              title: "Lead imported from Meta",
              body: `Facebook/Instagram lead. Form: ${form_id}` +
                (assignedTo ? "" : ". No active agent to assign it to.") +
                (missingPhone ? " No phone number in the form." : ""),
              created_by_type: "system",
            });

            // Send Telegram notification for new lead
            await sendTelegramNotification(supabase, {
              id: newLead.id,
              full_name: fullName,
              phone,
              source: "Meta",
              source_campaign: sourceCampaign,
              assigned_to: assignedTo,
            });
          }
        }
      }

      if (failed > 0) {
        return new Response(JSON.stringify({ error: "Some leads could not be stored", failed }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (e) {
      console.error("[receive-meta-lead] Error:", e instanceof Error ? e.message : String(e));
      return new Response(JSON.stringify({ error: "Failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  return new Response("OK", { status: 200, headers: corsHeaders });
});