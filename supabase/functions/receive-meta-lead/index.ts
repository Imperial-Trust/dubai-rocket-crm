import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  console.log(`[receive-meta-lead] ${req.method} request`);

  // TEST ENDPOINT: POST ?test=true
  if (req.method === "POST" && url.searchParams.get("test") === "true") {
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

    console.log("[receive-meta-lead] Verification:", { mode, token });

    if (mode === "subscribe" && token === "imperial_crm_meta_webhook_2024") {
      console.log("[receive-meta-lead] Verified!");
      return new Response(challenge || "", { status: 200, headers: corsHeaders });
    }
    return new Response("Forbidden", { status: 403, headers: corsHeaders });
  }

  // META WEBHOOK EVENT (POST)
  if (req.method === "POST") {
    try {
      const body = await req.text();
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

              // Fetch lead details from Meta Graph API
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

              // Parse fields and build form answers for notes
              const fields: Record<string, string> = {};
              const formAnswers: string[] = [];
              
              for (const f of leadData.field_data || []) {
                const fieldName = f.name;
                const fieldValue = f.values?.[0] || "";
                fields[fieldName.toLowerCase()] = fieldValue;
                
                // Add all fields to form answers (readable format)
                if (fieldValue) {
                  formAnswers.push(`${fieldName}: ${fieldValue}`);
                }
              }

              const fullName = fields.full_name || fields.name ||
                `${fields.first_name || ""} ${fields.last_name || ""}`.trim() ||
                "Meta Lead";
              const phone = fields.phone_number || fields.phone || fields.mobile || "+0000000000";
              const email = fields.email || null;

              // Build lead notes with all form answers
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

              // Insert lead
              const { data: newLead, error } = await supabase
                .from("leads")
                .insert({
                  full_name: fullName,
                  phone,
                  email,
                  source: "Meta",
                  source_campaign: `Form: ${form_id}${ad_id ? ` | Ad: ${ad_id}` : ""}`,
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