import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireCronOrUser } from "../_shared/guards.ts";
import { withJobRun } from "../_shared/job-run.ts";
import {
  allowedSenderAddress,
  findBlockedAddresses,
  findDoNotContactLeads,
  listUnsubscribeHeaders,
  normalizeEmail,
} from "../_shared/email-optout.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const MAX_ATTEMPTS = 3;
// Resend errors worth retrying on a later run; anything else is a permanent failure.
const RETRYABLE_RESEND_ERRORS = new Set(["rate_limit_exceeded", "internal_server_error", "application_error"]);

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Only the scheduler, an internal call or a signed-in user may run this job.
  const denied = await requireCronOrUser(req, corsHeaders, "email_queue_cron");
  if (denied) return denied;

  // Until Resend is set up, leave queued emails pending instead of failing every minute.
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) {
    return new Response(JSON.stringify({ skipped: "RESEND_API_KEY is not set; queued emails stay pending" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return await withJobRun("process-email-queue", async () => {
    try {
      const resend = new Resend(resendKey);
      const supabaseAdmin = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
      );

      // Atomically claim due rows (status -> 'sending'); overlapping runs never get the same
      // row, and rows left in 'sending' by a crashed run are swept back for retry.
      const { data: claimed, error: claimError } = await supabaseAdmin.rpc("claim_email_queue", { _limit: 50 });
      if (claimError) throw claimError;
      // deno-lint-ignore no-explicit-any
      const queueItems: any[] = Array.isArray(claimed) ? claimed : [];
      if (queueItems.length === 0) {
        return new Response(JSON.stringify({ processed: 0 }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      console.log(`Processing ${queueItems.length} queued emails`);
      let sent = 0;
      let failed = 0;
      let skipped = 0;

      // Opt-outs: suppressed addresses and do_not_contact leads are never emailed.
      // If these lookups fail we release the claims and stop rather than risk sending.
      let blockedAddresses: Set<string>;
      let blockedLeads: Set<string>;
      try {
        blockedAddresses = await findBlockedAddresses(supabaseAdmin, queueItems.map((q) => q.to_address));
        blockedLeads = await findDoNotContactLeads(supabaseAdmin, queueItems.map((q) => q.lead_id));
      } catch (lookupErr) {
        await supabaseAdmin
          .from("email_queue")
          .update({ status: "pending", claimed_at: null })
          .in("id", queueItems.map((q) => q.id))
          .eq("status", "sending");
        throw lookupErr;
      }

      // The sender is forced server-side from the creating user's profile; the queue row's
      // from_address/from_name are never trusted.
      const creatorIds = [...new Set(queueItems.map((q) => q.created_by).filter(Boolean))];
      const { data: creatorProfiles } = await supabaseAdmin
        .from("profiles")
        .select("id, sender_email, full_name")
        .in("id", creatorIds);
      const senderByUser = new Map<string, { address: string; name: string }>();
      for (const p of creatorProfiles ?? []) {
        senderByUser.set(p.id, {
          address: allowedSenderAddress(p.sender_email),
          name: p.full_name?.trim() || "Imperial Trust",
        });
      }

      for (const queueItem of queueItems) {
        if (blockedAddresses.has(normalizeEmail(queueItem.to_address)) || (queueItem.lead_id && blockedLeads.has(queueItem.lead_id))) {
          await supabaseAdmin
            .from("email_queue")
            .update({ status: "cancelled", claimed_at: null, error_message: "Recipient has opted out" })
            .eq("id", queueItem.id);
          console.log(`Skipped queue item ${queueItem.id}: recipient opted out`);
          skipped++;
          continue;
        }

        try {
          const sender = senderByUser.get(queueItem.created_by) ?? { address: allowedSenderAddress(null), name: "Imperial Trust" };
          const fromHeader = `${sender.name.replace(/[<>"]/g, "")} <${sender.address}>`;

          // deno-lint-ignore no-explicit-any
          const emailPayload: Record<string, any> = {
            from: fromHeader,
            to: [queueItem.to_address],
            subject: queueItem.subject,
            headers: listUnsubscribeHeaders(sender.address),
          };
          if (sender.address !== allowedSenderAddress(null)) emailPayload.reply_to = sender.address;
          if (queueItem.body_html) emailPayload.html = queueItem.body_html;
          if (queueItem.body_text) emailPayload.text = queueItem.body_text;
          if (!emailPayload.html && !emailPayload.text) emailPayload.text = "No content";

          // The Resend SDK reports failures in `error`; it does not throw.
          // deno-lint-ignore no-explicit-any
          const { data: sendData, error: sendError } = await resend.emails.send(emailPayload as any);
          if (sendError || !sendData?.id) {
            const errName = (sendError as { name?: string } | null)?.name ?? "";
            const message = sendError?.message || "Resend returned no message id";
            const retry = RETRYABLE_RESEND_ERRORS.has(errName) && (queueItem.attempts ?? MAX_ATTEMPTS) < MAX_ATTEMPTS;
            await supabaseAdmin
              .from("email_queue")
              .update({ status: retry ? "pending" : "failed", claimed_at: null, error_message: message })
              .eq("id", queueItem.id);
            console.error(`Queue item ${queueItem.id} ${retry ? "will be retried" : "failed"}:`, errName || "no_id");
            if (!retry) failed++;
            continue;
          }
          const resendId = sendData.id;

          await supabaseAdmin
            .from("email_queue")
            .update({
              status: "sent",
              sent_at: new Date().toISOString(),
              resend_message_id: resendId,
              from_address: sender.address,
              from_name: sender.name,
              error_message: null,
            })
            .eq("id", queueItem.id);

          // Store in emails table if lead_id exists
          if (queueItem.lead_id) {
            await supabaseAdmin.from("emails").insert({
              lead_id: queueItem.lead_id,
              from_address: sender.address,
              from_name: sender.name,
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
        // deno-lint-ignore no-explicit-any
        } catch (err: any) {
          console.error(`Failed to send queue item ${queueItem.id}:`, err?.name ?? "error");
          await supabaseAdmin
            .from("email_queue")
            .update({ status: "failed", claimed_at: null, error_message: err?.message ?? "Unknown error" })
            .eq("id", queueItem.id);
          failed++;
        }
      }

      // Update campaign status if all emails are sent
      const campaignIds = [...new Set(queueItems.filter(e => e.campaign_id).map(e => e.campaign_id))];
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

      console.log(`Queue processing complete: ${sent} sent, ${failed} failed, ${skipped} skipped`);

      return new Response(JSON.stringify({ processed: queueItems.length, sent, failed, skipped }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    // deno-lint-ignore no-explicit-any
    } catch (error: any) {
      console.error("Queue processing error:", error?.message ?? error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  }, corsHeaders);
});
