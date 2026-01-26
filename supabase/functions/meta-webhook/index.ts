import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Verify the request signature from Meta
async function verifySignature(body: string, signature: string): Promise<boolean> {
  const appSecret = Deno.env.get("META_APP_SECRET");
  if (!appSecret) {
    console.error("META_APP_SECRET not configured");
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signatureBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  const expectedSignature = "sha256=" + Array.from(new Uint8Array(signatureBuffer))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");

  return signature === expectedSignature;
}

// Fetch lead data from Meta Lead Ads API
async function fetchLeadData(leadgenId: string): Promise<any> {
  const accessToken = Deno.env.get("META_ACCESS_TOKEN");
  if (!accessToken) {
    throw new Error("META_ACCESS_TOKEN not configured");
  }

  const response = await fetch(
    `https://graph.facebook.com/v18.0/${leadgenId}?access_token=${accessToken}`
  );

  if (!response.ok) {
    const error = await response.text();
    console.error("Failed to fetch lead data:", error);
    throw new Error(`Failed to fetch lead data: ${response.status}`);
  }

  return response.json();
}

// Parse lead fields from Meta format
function parseLeadFields(fieldData: any[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const field of fieldData) {
    fields[field.name.toLowerCase()] = field.values?.[0] || "";
  }
  return fields;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);

  // Handle manual test lead creation (POST with ?test=true)
  if (req.method === "POST" && url.searchParams.get("test") === "true") {
    try {
      const body = await req.json();
      console.log("Creating test lead:", JSON.stringify(body, null, 2));

      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
      );

      const { data: newLead, error: insertError } = await supabase
        .from("leads")
        .insert({
          full_name: body.full_name || "Test Meta Lead",
          phone: body.phone || "+1234567890",
          email: body.email || null,
          source: "meta",
          source_campaign: body.campaign || "Test Campaign",
          status: "New",
          temperature: "Warm",
          lead_notes: `Test lead created manually\n${body.notes || ""}`,
          preferred_area: body.area || null,
        })
        .select()
        .single();

      if (insertError) {
        console.error("Failed to insert test lead:", insertError);
        return new Response(JSON.stringify({ error: insertError.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Create activity for the new lead
      await supabase.from("activities").insert({
        lead_id: newLead.id,
        type: "lead_created",
        title: "Test lead created",
        body: "Manual test lead for Meta integration testing",
        created_by_type: "system",
      });

      console.log("Test lead created successfully:", newLead.id);
      return new Response(JSON.stringify({ success: true, lead: newLead }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error) {
      console.error("Test lead creation error:", error);
      return new Response(JSON.stringify({ error: "Failed to create test lead" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  // Webhook verification (GET request from Meta)
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    console.log("Verification request received:", { mode, token });

    // Use a simple verify token - you can customize this
    const VERIFY_TOKEN = "imperial_crm_meta_webhook_2024";

    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      console.log("Webhook verified successfully");
      return new Response(challenge, {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "text/plain" },
      });
    } else {
      console.error("Webhook verification failed");
      return new Response("Verification failed", {
        status: 403,
        headers: corsHeaders,
      });
    }
  }

  // Handle incoming webhook events (POST request)
  if (req.method === "POST") {
    try {
      const body = await req.text();
      const signature = req.headers.get("x-hub-signature-256") || "";

      console.log("Received webhook event");

      // Verify signature in production
      if (signature && !(await verifySignature(body, signature))) {
        console.error("Invalid signature");
        return new Response("Invalid signature", {
          status: 401,
          headers: corsHeaders,
        });
      }

      const payload = JSON.parse(body);
      console.log("Webhook payload:", JSON.stringify(payload, null, 2));

      // Process leadgen events
      if (payload.object === "page") {
        const supabase = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
        );

        for (const entry of payload.entry || []) {
          for (const change of entry.changes || []) {
            if (change.field === "leadgen") {
              const leadgenId = change.value.leadgen_id;
              const pageId = change.value.page_id;
              const formId = change.value.form_id;
              const adId = change.value.ad_id;

              console.log(`Processing lead: ${leadgenId} from page: ${pageId}`);

              try {
                // Fetch full lead data from Meta
                const leadData = await fetchLeadData(leadgenId);
                console.log("Lead data:", JSON.stringify(leadData, null, 2));

                const fields = parseLeadFields(leadData.field_data || []);
                console.log("Parsed fields:", fields);

                // Extract common field names (Meta forms can have various field names)
                const fullName = fields.full_name || fields.name || 
                  `${fields.first_name || ""} ${fields.last_name || ""}`.trim() || 
                  "Meta Lead";
                
                const phone = fields.phone_number || fields.phone || fields.mobile || "";
                const email = fields.email || "";

                // Create lead in database
                const { data: newLead, error: insertError } = await supabase
                  .from("leads")
                  .insert({
                    full_name: fullName,
                    phone: phone || "+0000000000", // Fallback if no phone
                    email: email || null,
                    source: "meta",
                    source_campaign: `Form: ${formId}${adId ? ` | Ad: ${adId}` : ""}`,
                    status: "New",
                    temperature: "Warm",
                    lead_notes: `Imported from Meta Lead Ads\nPage ID: ${pageId}\nLead ID: ${leadgenId}`,
                    language: fields.locale || null,
                    nationality: fields.country || null,
                    preferred_area: fields.city || fields.location || null,
                  })
                  .select()
                  .single();

                if (insertError) {
                  console.error("Failed to insert lead:", insertError);
                } else {
                  console.log("Lead created successfully:", newLead.id);

                  // Create activity for the new lead
                  await supabase.from("activities").insert({
                    lead_id: newLead.id,
                    type: "lead_created",
                    title: "Lead imported from Meta",
                    body: `New lead captured from Facebook/Instagram ad campaign.\nForm ID: ${formId}`,
                    created_by_type: "system",
                  });
                }
              } catch (fetchError) {
                console.error(`Failed to process lead ${leadgenId}:`, fetchError);
              }
            }
          }
        }
      }

      // Always respond with 200 to acknowledge receipt
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error) {
      console.error("Webhook processing error:", error);
      return new Response(JSON.stringify({ error: "Processing failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  return new Response("Method not allowed", {
    status: 405,
    headers: corsHeaders,
  });
});
