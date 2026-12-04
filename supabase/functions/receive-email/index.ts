import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isResendRequest } from "../_shared/guards.ts";
import { addSuppression, isUnsubscribeRequest } from "../_shared/email-optout.ts";
import { appUrl as configuredAppUrl, nextRoundRobinAgent } from "../_shared/leads-routing.ts";
import { sendNewLeadTelegram } from "../_shared/lead-notify.ts";
import { htmlToText, parsePortalLeadEmail } from "../_shared/portals/email-parse.ts";
import { ingestPortalLead } from "../_shared/portals/ingest.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const resendApiKey = Deno.env.get("RESEND_API_KEY");

    // Only Resend may post here: the body must carry a valid Svix signature.
    const rawBody = await req.text();
    if (!(await isResendRequest(req, rawBody, ["RESEND_INBOUND_WEBHOOK_SECRET", "RESEND_WEBHOOK_SECRET"]))) {
      return new Response("Unauthorized", { status: 401, headers: corsHeaders });
    }
    const body = JSON.parse(rawBody);
    const payload = body.data || body;
    const { from, to, subject, html, text, message_id, in_reply_to, email_id, attachments: webhookAttachments } = payload;
    console.log("Inbound email received:", { emailId: email_id ?? null });

    // Fetch email content and enrich attachment metadata from Resend APIs
    let emailHtml = html || null;
    let emailText = text || null;
    let fetchedAttachments: any[] = webhookAttachments || [];

    const extractAttachmentArray = (value: any): any[] => {
      if (Array.isArray(value)) return value;
      if (value && Array.isArray(value.data)) return value.data;
      if (value && Array.isArray(value.attachments)) return value.attachments;
      return [];
    };

    const shouldFetchFromResend = Boolean(email_id && resendApiKey) &&
      ((!emailHtml && !emailText) || fetchedAttachments.length === 0);

    if (shouldFetchFromResend) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (attempt > 0) {
            console.log(`Retry attempt ${attempt + 1} after delay...`);
            await new Promise((r) => setTimeout(r, 2000));
          }

          const res = await fetch(`https://api.resend.com/emails/receiving/${email_id}`, {
            headers: { Authorization: `Bearer ${resendApiKey}` },
          });

          if (res.ok) {
            const emailData = await res.json();
            if (!emailHtml && emailData.html) emailHtml = emailData.html;
            if (!emailText && emailData.text) emailText = emailData.text;

            const apiAttachments = extractAttachmentArray(
              emailData?.attachments ?? emailData?.data?.attachments ?? emailData?.data
            );
            if (apiAttachments.length > 0) {
              fetchedAttachments = apiAttachments;
            }

            console.log(
              "Fetched email payload:",
              emailHtml ? `HTML (${emailHtml.length} chars)` : "no HTML",
              `Attachments: ${fetchedAttachments.length}`
            );
            break;
          } else if (res.status === 404 && attempt < 2) {
            console.log("Email not ready yet on Resend, will retry...");
            await res.text();
            continue;
          } else {
            await res.text();
            console.error("Failed to fetch email content:", res.status);
          }
        } catch (fetchErr) {
          console.error("Error fetching email content:", fetchErr);
        }
      }
    }

    // If webhook/retrieved attachments only include IDs, resolve download URLs first.
    const attachmentDownloadUrlsById = new Map<string, string>();
    const needsAttachmentLookup = Boolean(email_id && resendApiKey) &&
      fetchedAttachments.some((att) => att?.id && !att?.content && !att?.url && !att?.download_url);

    if (needsAttachmentLookup) {
      try {
        const listRes = await fetch(`https://api.resend.com/emails/receiving/${email_id}/attachments`, {
          headers: { Authorization: `Bearer ${resendApiKey}` },
        });

        if (listRes.ok) {
          const listPayload = await listRes.json();
          const listedAttachments = extractAttachmentArray(listPayload);

          listedAttachments.forEach((att: any) => {
            if (typeof att?.id === "string" && typeof att?.download_url === "string") {
              attachmentDownloadUrlsById.set(att.id, att.download_url);
            }
          });

          if (listedAttachments.length > 0) {
            const listedById = new Map<string, any>();
            listedAttachments.forEach((att: any) => {
              if (typeof att?.id === "string") listedById.set(att.id, att);
            });

            fetchedAttachments = fetchedAttachments.map((att: any) => {
              if (!att?.id) return att;
              const listed = listedById.get(att.id);
              return listed ? { ...listed, ...att, download_url: att.download_url || listed.download_url } : att;
            });
          }

          console.log(`Resolved attachment download URLs: ${attachmentDownloadUrlsById.size}`);
        } else {
          await listRes.text();
          console.error("Failed to list received attachments:", listRes.status);
        }
      } catch (listErr) {
        console.error("Error listing received attachments:", listErr);
      }
    }

    // Process attachments - upload to storage
    const attachmentMeta: { name: string; path: string; size: number; content_type: string }[] = [];
    if (fetchedAttachments && fetchedAttachments.length > 0) {
      console.log(`Processing ${fetchedAttachments.length} attachment(s)...`);
      for (const [attIndex, att] of fetchedAttachments.entries()) {
        try {
          const fileName = String(att.filename || att.name || "attachment");
          const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
          const contentType = String(att.content_type || att.type || "application/octet-stream");
          let fileData: Uint8Array | null = null;

          if (att.content) {
            const rawContent = typeof att.content === "string" ? att.content : "";
            const base64 = rawContent.includes(",") ? (rawContent.split(",").pop() || "") : rawContent;
            const normalized = base64.replace(/-/g, "+").replace(/_/g, "/");
            const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
            const binaryStr = atob(padded);
            fileData = new Uint8Array(binaryStr.length);
            for (let i = 0; i < binaryStr.length; i++) {
              fileData[i] = binaryStr.charCodeAt(i);
            }
          } else {
            const downloadUrl = typeof att.download_url === "string"
              ? att.download_url
              : typeof att.url === "string"
                ? att.url
                : typeof att.id === "string"
                  ? attachmentDownloadUrlsById.get(att.id)
                  : undefined;

            if (downloadUrl) {
              const downloadHeaders = downloadUrl.includes("api.resend.com") && resendApiKey
                ? { Authorization: `Bearer ${resendApiKey}` }
                : undefined;

              const dlRes = await fetch(downloadUrl, { headers: downloadHeaders });
              if (dlRes.ok) {
                fileData = new Uint8Array(await dlRes.arrayBuffer());
              } else {
                await dlRes.text();
                console.error(`Failed to download attachment #${attIndex}:`, dlRes.status);
              }
            }
          }

          if (!fileData) {
            console.warn(`No downloadable content for attachment #${attIndex}`);
            continue;
          }

          const storagePath = `inbound/${Date.now()}-${crypto.randomUUID()}-${safeFileName}`;
          const { error: uploadErr } = await supabaseAdmin.storage
            .from("email-attachments")
            .upload(storagePath, fileData, { contentType, upsert: false });

          if (uploadErr) {
            console.error("Attachment upload error:", uploadErr);
            continue;
          }

          // Private bucket: store the path; the app signs a link when someone opens it.
          attachmentMeta.push({
            name: fileName,
            path: storagePath,
            size: fileData.length,
            content_type: contentType,
          });
          console.log(`Uploaded attachment #${attIndex} (${fileData.length} bytes)`);
        } catch (attErr) {
          console.error("Error processing attachment:", attErr);
        }
      }
    }

    const fromAddress = typeof from === 'string' ? from : from?.email || from?.address || '';
    const toAddress = typeof to === 'string' ? to : (Array.isArray(to) ? (to[0]?.email || to[0]?.address || to[0]) : to?.email || to?.address || '');

    const cleanEmail = (addr: string): string => {
      const match = addr.match(/<([^>]+)>/);
      return (match ? match[1] : addr).trim().toLowerCase();
    };
    const cleanFrom = cleanEmail(fromAddress);
    const cleanTo = cleanEmail(toAddress);

    // Check if sender is a team member
    const { data: senderProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, sender_email, email")
      .or(`sender_email.eq.${cleanFrom},email.eq.${cleanFrom}`)
      .limit(1);

    const isTeamMember = senderProfile && senderProfile.length > 0;
    const teamMember = isTeamMember ? senderProfile[0] : null;

    if (isTeamMember) {
      console.log(`Hybrid routing: email from team member ${teamMember!.id}`);
    }

    // Property portal lead notifications (Property Finder, Bayut, dubizzle): the enquiry
    // creates or updates its lead (assigned, alerted and logged by ingestPortalLead). The
    // email itself is still stored below, linked to that lead and already marked read, so it
    // doesn't also wait in Inbox > Replies. If storing the lead fails, this request fails and
    // Resend retries it; the enquiry is never duplicated (portal_lead_events).
    let portalLeadId: string | null = null;
    if (!isTeamMember) {
      const parsed = await parsePortalLeadEmail({
        from: cleanFrom,
        subject: subject ?? null,
        text: emailText,
        html: emailHtml,
        messageId: message_id ?? null,
        emailId: email_id ?? null,
      });
      if (parsed?.kind === "lead") {
        const outcome = await ingestPortalLead(supabaseAdmin, {
          lead: parsed.lead,
          via: "email",
          rawPayload: {
            from: cleanFrom,
            subject: subject ?? null,
            text: (emailText || (emailHtml ? htmlToText(emailHtml) : "")).slice(0, 20000),
          },
        }, {
          assign: (client) => nextRoundRobinAgent(client, "receive-email"),
          notify: (client, alert) => sendNewLeadTelegram(client, alert, "receive-email"),
        });
        portalLeadId = outcome.leadId;
        console.log("Portal lead email", { portal: parsed.lead.portal, outcome: outcome.status, leadId: outcome.leadId });
      } else if (parsed) {
        console.log("Portal email that is not a lead", { reason: parsed.reason });
      }
    }
    const isPortalLead = !!portalLeadId;

    const leadLookupEmail = isTeamMember ? cleanTo : cleanFrom;
    const { data: leads } = portalLeadId
      ? await supabaseAdmin.from("leads").select("id, full_name").eq("id", portalLeadId).limit(1)
      : await supabaseAdmin
        .from("leads")
        .select("id, full_name")
        .eq("email", leadLookupEmail)
        .limit(1);

    const lead = leads && leads.length > 0 ? leads[0] : null;
    if (!lead) console.log("No lead found for inbound email", { emailId: email_id ?? null });

    // A reply whose subject or first line is UNSUBSCRIBE / STOP / إلغاء الاشتراك is an opt-out:
    // the sender goes on the suppression list and is skipped by every outbound path.
    const isOptOut = !isTeamMember && !isPortalLead && isUnsubscribeRequest(subject, emailText);
    if (isOptOut) {
      const stored = await addSuppression(supabaseAdmin, cleanFrom, "unsubscribe", "receive-email");
      console.log("Unsubscribe request received", { leadId: lead?.id ?? null, stored });
    }

    // Thread lookup
    let threadId: string | null = null;
    if (in_reply_to) {
      const { data: parentEmail } = await supabaseAdmin
        .from("emails")
        .select("thread_id, resend_message_id")
        .eq("resend_message_id", in_reply_to)
        .limit(1);
      if (parentEmail && parentEmail.length > 0) {
        threadId = parentEmail[0].thread_id || parentEmail[0].resend_message_id;
      }
    }

    const direction = "inbound";
    const status = "received";
    // A portal notification comes from the portal, not from the lead it is about.
    const fromName = isTeamMember ? teamMember!.full_name : isPortalLead ? fromAddress : (lead?.full_name || fromAddress);
    const toName = isTeamMember ? (lead?.full_name || toAddress) : (teamMember?.full_name || toAddress);

    const { data: insertedEmail, error: insertError } = await supabaseAdmin.from("emails").insert({
      lead_id: lead?.id || null,
      sent_by: isTeamMember ? teamMember!.id : null,
      from_address: fromAddress,
      from_name: fromName,
      to_address: toAddress,
      to_name: toName,
      subject: subject || "(No Subject)",
      body_html: emailHtml,
      body_text: emailText,
      direction,
      status,
      resend_message_id: message_id || null,
      in_reply_to: in_reply_to || null,
      thread_id: threadId,
      attachments: attachmentMeta.length > 0 ? attachmentMeta : null,
      ...(isPortalLead ? { read_at: new Date().toISOString() } : {}),
    }).select("id").single();

    if (insertError) {
      console.error("Error inserting email:", insertError);
      throw insertError;
    }

    const insertedEmailId = insertedEmail?.id;

    // Log activity (a portal lead's enquiry activity was logged by ingestPortalLead)
    if (lead && !isPortalLead) {
      const activityTitle = isTeamMember
        ? `Email sent (via Outlook): ${subject || "(No Subject)"}`
        : isOptOut
          ? "Unsubscribed from email (replied with an opt-out)"
          : `Email received: ${subject || "(No Subject)"}`;

      await supabaseAdmin.from("activities").insert({
        lead_id: lead.id,
        type: "email",
        title: activityTitle,
        body: emailText?.substring(0, 200) || null,
        completed: true,
        created_by: isTeamMember ? teamMember!.id : null,
        created_by_type: isTeamMember ? "Human" : "System",
      });
    }

    console.log(`Email stored as ${direction}`, lead ? `for lead: ${lead.id}` : "unlinked", `attachments: ${attachmentMeta.length}`);

    // Build deep link URL for Telegram
    const appUrl = configuredAppUrl();
    const mailboxLink = `${appUrl}/mailbox`;
    const leadLink = lead ? `${appUrl}/leads/${lead.id}` : null;

    // Telegram notifications for non-team-member emails (portal leads were alerted by ingestPortalLead)
    if (!isTeamMember && !isPortalLead) {
      const telegramBotToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
      if (telegramBotToken) {
        try {
          let notifyUserId: string | null = null;
          if (lead) {
            const { data: leadData } = await supabaseAdmin
              .from("leads")
              .select("assigned_to")
              .eq("id", lead.id)
              .single();
            notifyUserId = leadData?.assigned_to || null;
          }

          const chatIds = new Set<string>();

          if (notifyUserId) {
            const { data: profile } = await supabaseAdmin
              .from("profiles")
              .select("telegram_chat_id")
              .eq("id", notifyUserId)
              .single();
            const cid = profile?.telegram_chat_id?.trim();
            if (cid && /^-?\d+$/.test(cid)) chatIds.add(cid);
            else if (cid) console.warn("Skipping non-numeric telegram_chat_id for assigned user");
          }

          const { data: adminRoles } = await supabaseAdmin
            .from("user_roles")
            .select("user_id")
            .eq("role", "admin");

          if (adminRoles) {
            const adminIds = adminRoles.map((r) => r.user_id).filter((id) => id !== notifyUserId);
            if (adminIds.length > 0) {
              const { data: adminProfiles } = await supabaseAdmin
                .from("profiles")
                .select("telegram_chat_id")
                .in("id", adminIds);

              adminProfiles?.forEach((profile) => {
                const cid = profile.telegram_chat_id?.trim();
                if (cid && /^-?\d+$/.test(cid)) chatIds.add(cid);
                else if (cid) console.warn("Skipping non-numeric telegram_chat_id for an admin");
              });
            }
          }

          if (chatIds.size === 0) {
            console.log("No valid numeric Telegram chat IDs found — skipping notifications");
          } else {
            const senderName = lead?.full_name || cleanFrom;
            const emailSubject = subject || "(No Subject)";
            const preview = emailText?.substring(0, 100) || "No preview available";
            
            let message = `📧 *New Email Received*\n\n*From:* ${escapeMarkdown(senderName)}\n*Subject:* ${escapeMarkdown(emailSubject)}\n\n${escapeMarkdown(preview)}${emailText && emailText.length > 100 ? "\\.\\.\\." : ""}`;
            message += `\n\n[📬 Open Mailbox](${mailboxLink})`;
            if (leadLink) {
              message += ` \\| [👤 View Lead](${leadLink})`;
            }

            for (const chatId of chatIds) {
              try {
                const response = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: "MarkdownV2", disable_web_page_preview: true }),
                });
                const result = await response.json().catch(() => null);
                if (!response.ok || !result?.ok) {
                  console.error("Telegram send failed", { chatId, status: response.status, error: result?.description });
                  // Fallback to plain text if markdown fails
                  const plainMessage = `📧 New Email Received\n\nFrom: ${senderName}\nSubject: ${emailSubject}\n\n${preview}${emailText && emailText.length > 100 ? "..." : ""}\n\n📬 Open Mailbox: ${mailboxLink}${leadLink ? `\n👤 View Lead: ${leadLink}` : ""}`;
                  await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ chat_id: chatId, text: plainMessage }),
                  });
                } else {
                  console.log(`Telegram notification sent to ${chatId}`);
                }
              } catch (tgErr) {
                console.error("Telegram error for chatId", chatId, tgErr);
              }
            }
          }
        } catch (tgErr) {
          console.error("Error in Telegram notification block:", tgErr);
        }
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error processing inbound email:", error?.message ?? "unknown error");
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// Escape special characters for Telegram MarkdownV2
function escapeMarkdown(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}