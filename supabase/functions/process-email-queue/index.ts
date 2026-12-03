import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireCronOrUser } from "../_shared/guards.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Only the scheduler, an internal call or a signed-in user may run this job.
  const denied = await requireCronOrUser(req, corsHeaders, "email_queue_cron");
  if (denied) return denied;

  try {
    const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Get pending emails that are due to be sent
    const now = new Date().toISOString();
    const { data: pendingEmails, error: fetchError } = await supabaseAdmin
      .from("email_queue")
      .select("*")
      .eq("status", "pending")
      .lte("scheduled_at", now)
      .order("scheduled_at", { ascending: true })
      .limit(50);

    if (fetchError) throw fetchError;
    if (!pendingEmails || pendingEmails.length === 0) {
      return new Response(JSON.stringify({ processed: 0 }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    console.log(`Processing ${pendingEmails.length} queued emails`);
    let sent = 0;
    let failed = 0;

    for (const queueItem of pendingEmails) {
      try {
        // Mark as sending
        await supabaseAdmin
          .from("email_queue")
          .update({ status: "sending" })
          .eq("id", queueItem.id);

        const fromAddress = queueItem.from_name
          ? `${queueItem.from_name} <${queueItem.from_address}>`
          : queueItem.from_address;

        const emailPayload: Record<string, any> = {
          from: fromAddress,
          to: [queueItem.to_address],
          subject: queueItem.subject,
        };

        if (queueItem.body_html) emailPayload.html = queueItem.body_html;
        if (queueItem.body_text) emailPayload.text = queueItem.body_text;
        if (!emailPayload.html && !emailPayload.text) emailPayload.text = "No content";

        const emailResponse = await resend.emails.send(emailPayload as any);
        const resendId = (emailResponse as any)?.data?.id || (emailResponse as any)?.id || null;

        // Mark as sent
        await supabaseAdmin
          .from("email_queue")
          .update({ status: "sent", sent_at: new Date().toISOString(), resend_message_id: resendId })
          .eq("id", queueItem.id);

        // Store in emails table if lead_id exists
        if (queueItem.lead_id) {
          await supabaseAdmin.from("emails").insert({
            lead_id: queueItem.lead_id,
            from_address: queueItem.from_address,
            from_name: queueItem.from_name,
            to_address: queueItem.to_address,
            to_name: queueItem.to_name,
            subject: queueItem.subject,
            body_html: queueItem.body_html,
            body_text: queueItem.body_text,
            direction: "outbound",
            status: "sent",
            resend_message_id: resendId,
            sent_by: queueItem.created_by,
            campaign_id: queueItem.campaign_id,
          });
        }

        sent++;

        // Update campaign sent_count
        if (queueItem.campaign_id) {
          const { data: campaign } = await supabaseAdmin
            .from("email_campaigns")
            .select("sent_count")
            .eq("id", queueItem.campaign_id)
            .maybeSingle();

          if (campaign) {
            await supabaseAdmin
              .from("email_campaigns")
              .update({ sent_count: (campaign.sent_count || 0) + 1 })
              .eq("id", queueItem.campaign_id);
          }
        }

        // Small delay to avoid rate limiting
        await new Promise(r => setTimeout(r, 200));
      } catch (err: any) {
        console.error(`Failed to send queue item ${queueItem.id}:`, err);
        await supabaseAdmin
          .from("email_queue")
          .update({ status: "failed", error_message: err.message })
          .eq("id", queueItem.id);
        failed++;
      }
    }

    // Update campaign status if all emails are sent
    const campaignIds = [...new Set(pendingEmails.filter(e => e.campaign_id).map(e => e.campaign_id))];
    for (const campaignId of campaignIds) {
      const { data: remaining } = await supabaseAdmin
        .from("email_queue")
        .select("id")
        .eq("campaign_id", campaignId)
        .in("status", ["pending", "sending"]);

      if (!remaining || remaining.length === 0) {
        await supabaseAdmin
          .from("email_campaigns")
          .update({ status: "sent", completed_at: new Date().toISOString() })
          .eq("id", campaignId);
      }
    }

    console.log(`Queue processing complete: ${sent} sent, ${failed} failed`);

    return new Response(JSON.stringify({ processed: pendingEmails.length, sent, failed }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Queue processing error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
