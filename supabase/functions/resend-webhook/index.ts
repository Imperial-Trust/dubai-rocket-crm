import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifySvixSignature } from "../_shared/webhook-signatures.ts";
import { addSuppression } from "../_shared/email-optout.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, svix-id, svix-timestamp, svix-signature",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Verify webhook signature
    const webhookSecret = Deno.env.get("RESEND_WEBHOOK_SECRET");
    const rawBody = await req.text();
    
    // Fail closed: without a signing secret or a valid signature the event is rejected.
    const verified = await verifySvixSignature(
      [webhookSecret],
      {
        id: req.headers.get("svix-id"),
        timestamp: req.headers.get("svix-timestamp"),
        signature: req.headers.get("svix-signature"),
      },
      rawBody,
    );
    if (!verified) {
      console.error("Resend webhook signature verification failed");
      return new Response("Invalid signature", { status: 401, headers: corsHeaders });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const body = JSON.parse(rawBody);
    const { type, data } = body;
    console.log("Resend webhook received:", { type, emailId: data?.email_id ?? null });

    // Hard bounces and spam complaints put the recipient on the suppression list, whether
    // or not we stored the original email. Resend sends email.bounced for permanent
    // failures; a bounce explicitly marked transient/soft is not suppressed.
    if (type === "email.bounced" || type === "email.complained") {
      const bounceType = String(data?.bounce?.type ?? data?.bounce_type ?? "").toLowerCase();
      const isSoftBounce = type === "email.bounced" && /transient|soft|temporary/.test(bounceType);
      if (!isSoftBounce) {
        const recipients: unknown[] = Array.isArray(data?.to) ? data.to : data?.to ? [data.to] : [];
        const reason = type === "email.bounced" ? "bounce" : "complaint";
        let stored = 0;
        for (const recipient of recipients) {
          if (await addSuppression(supabaseAdmin, recipient, reason, "resend-webhook")) stored++;
        }
        console.log(`Suppression from ${type}:`, { emailId: data?.email_id ?? null, stored });
      }
    }

    // Map Resend event types to our event types
    const eventTypeMap: Record<string, string> = {
      "email.delivered": "delivered",
      "email.opened": "opened",
      "email.clicked": "clicked",
      "email.bounced": "bounced",
      "email.complained": "complained",
    };

    const eventType = eventTypeMap[type];
    if (!eventType) {
      console.log("Unhandled event type:", type);
      return new Response(JSON.stringify({ received: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const emailId = data?.email_id;
    if (!emailId) {
      console.log("No email_id in webhook data");
      return new Response(JSON.stringify({ received: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Find the email by resend_message_id
    const { data: emailRow } = await supabaseAdmin
      .from("emails")
      .select("id")
      .eq("resend_message_id", emailId)
      .maybeSingle();

    if (!emailRow) {
      console.log("No matching email found for resend ID:", emailId);
      return new Response(JSON.stringify({ received: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Insert event
    await supabaseAdmin.from("email_events").insert({
      email_id: emailRow.id,
      event_type: eventType,
      metadata: data,
    });

    // Update the email record with tracking timestamps
    const updates: Record<string, string> = {};
    const now = new Date().toISOString();
    if (eventType === "delivered") updates.delivered_at = now;
    if (eventType === "opened") updates.opened_at = now;
    if (eventType === "clicked") updates.clicked_at = now;
    if (eventType === "bounced") updates.bounced_at = now;

    if (Object.keys(updates).length > 0) {
      await supabaseAdmin
        .from("emails")
        .update(updates)
        .eq("id", emailRow.id);
    }

    // Update campaign stats if applicable
    if (eventType === "opened" || eventType === "clicked" || eventType === "bounced") {
      const { data: emailWithCampaign } = await supabaseAdmin
        .from("emails")
        .select("campaign_id")
        .eq("id", emailRow.id)
        .maybeSingle();

      if (emailWithCampaign?.campaign_id) {
        const field = eventType === "opened" ? "opened_count" : eventType === "clicked" ? "clicked_count" : "bounced_count";
        // Use raw SQL increment via RPC isn't available, so read+write
        const { data: campaign } = await supabaseAdmin
          .from("email_campaigns")
          .select(field)
          .eq("id", emailWithCampaign.campaign_id)
          .maybeSingle();

        if (campaign) {
          await supabaseAdmin
            .from("email_campaigns")
            .update({ [field]: ((campaign as any)[field] || 0) + 1 })
            .eq("id", emailWithCampaign.campaign_id);
        }
      }
    }

    console.log(`Processed ${eventType} event for email ${emailRow.id}`);

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Webhook error:", error?.message ?? "unknown error");
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
