import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkLeadAccess } from "../_shared/auth.ts";
import { findBlockedAddresses, findDoNotContactLeads, normalizeEmail } from "../_shared/email-optout.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface OutboundAttachmentMeta {
  name: string;
  /** Path in the private email-attachments bucket; must be in the sender's own folder. */
  path?: string;
  /** Legacy public URL (old emails only). */
  url?: string;
  size?: number;
  content_type?: string;
}

interface EmailRequest {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  leadId?: string;
  templateType?: "callback_reminder" | "follow_up" | "welcome" | "custom";
  inReplyTo?: string;
  threadId?: string;
  attachments?: OutboundAttachmentMeta[];
}

const getEmailTemplate = (templateType: string, data: Record<string, any>) => {
  switch (templateType) {
    case "callback_reminder":
      return {
        subject: `Callback Reminder: ${data.leadName}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #1a1a2e;">📞 Callback Reminder</h2>
            <p>You have a scheduled callback with <strong>${data.leadName}</strong>.</p>
            <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin: 16px 0;">
              <p><strong>Time:</strong> ${data.callbackTime}</p>
              <p><strong>Phone:</strong> ${data.phone}</p>
              ${data.notes ? `<p><strong>Notes:</strong> ${data.notes}</p>` : ""}
            </div>
            <p style="color: #666;">Don't miss this opportunity!</p>
          </div>
        `,
      };
    case "follow_up":
      return {
        subject: `Follow-up: ${data.leadName}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #1a1a2e;">📧 Follow-up Required</h2>
            <p>It's time to follow up with <strong>${data.leadName}</strong>.</p>
            <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin: 16px 0;">
              <p><strong>Last Contact:</strong> ${data.lastContact}</p>
              <p><strong>Status:</strong> ${data.status}</p>
            </div>
          </div>
        `,
      };
    case "welcome":
      return {
        subject: "Welcome to Our CRM",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #1a1a2e;">👋 Welcome!</h2>
            <p>Your account has been created successfully.</p>
            <p>Use the password-set link you received separately to choose your password.</p>
          </div>
        `,
      };
    default:
      return null;
  }
};

const handler = async (req: Request): Promise<Response> => {
  console.log("Send email function called");

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      {
        global: {
          headers: { Authorization: req.headers.get("Authorization")! },
        },
      }
    );

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const {
      data: { user },
      error: authError,
    } = await supabaseClient.auth.getUser();

    if (authError || !user) {
      console.error("Auth error:", authError?.message ?? "no user");
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    const body: EmailRequest = await req.json();
    console.log("Email request:", { userId: user.id, leadId: body.leadId ?? null, templateType: body.templateType ?? null });

    let emailContent = {
      subject: body.subject,
      html: body.html,
      text: body.text,
    };

    if (body.templateType && body.templateType !== "custom") {
      const template = getEmailTemplate(body.templateType, body as any);
      if (template) {
        emailContent = { ...emailContent, ...template };
      }
    }

    // Emails about a lead may only be sent by someone who can work that lead.
    if (body.leadId) {
      const denied = await checkLeadAccess({ ok: true, userId: user.id, isService: false }, body.leadId, corsHeaders);
      if (denied) return denied;
    }

    // The sender always comes from the caller's own profile, never from the request,
    // so nobody can send as another member of staff. body.from is ignored.
    const { data: senderProfile } = await supabaseAdmin
      .from("profiles")
      .select("sender_email, full_name")
      .eq("id", user.id)
      .maybeSingle();
    const senderName = senderProfile?.full_name?.trim() || "Imperial Trust";
    const senderEmail = senderProfile?.sender_email?.trim().toLowerCase() || undefined;

    // Send from the user's own @imperialtrust.ae address, otherwise from noreply.
    const fromAddress = senderEmail && senderEmail.endsWith("@imperialtrust.ae")
      ? `${senderName} <${senderEmail}>`
      : `${senderName} <noreply@imperialtrust.ae>`;

    // Never email suppressed addresses (unsubscribe, bounce, complaint) or opted-out leads.
    const requested = (Array.isArray(body.to) ? body.to : [body.to]).filter(
      (addr): addr is string => typeof addr === "string" && addr.trim().length > 0,
    );
    if (requested.length === 0) {
      return new Response(JSON.stringify({ error: "No recipient", code: "NO_RECIPIENT" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    if (body.leadId && (await findDoNotContactLeads(supabaseAdmin, [body.leadId])).has(body.leadId)) {
      return new Response(JSON.stringify({ error: "This lead has opted out of contact.", code: "RECIPIENT_OPTED_OUT" }), {
        status: 422,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    const blocked = await findBlockedAddresses(supabaseAdmin, requested);
    const recipients = requested.filter((addr) => !blocked.has(normalizeEmail(addr)));
    if (recipients.length === 0) {
      return new Response(JSON.stringify({ error: "The recipient has unsubscribed or cannot receive email.", code: "RECIPIENT_OPTED_OUT" }), {
        status: 422,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const emailPayload: Record<string, any> = {
      from: fromAddress,
      to: recipients,
      subject: emailContent.subject || "No Subject",
      reply_to: senderEmail || undefined,
    };

    if (emailContent.html) {
      emailPayload.html = emailContent.html;
    }
    if (emailContent.text) {
      emailPayload.text = emailContent.text;
    }
    
    if (!emailPayload.html && !emailPayload.text) {
      emailPayload.text = "No content provided";
    }

    // Add reply-to headers if replying
    if (body.inReplyTo) {
      emailPayload.headers = {
        "In-Reply-To": body.inReplyTo,
        "References": body.inReplyTo,
      };
    }

    // The Resend SDK returns { data, error } and does not throw on API errors.
    // Attach uploaded files to the email itself. The bucket is private, so Resend fetches each
    // file from a short-lived signed URL. Only files in the sender's own folder may be attached.
    const attachmentsIn = Array.isArray(body.attachments) ? body.attachments : [];
    const ownAttachments = attachmentsIn.filter((att) =>
      att && typeof att.name === "string" && typeof att.path === "string" &&
      att.path.startsWith(`${user.id}/`) && !att.path.includes("..")
    );
    if (ownAttachments.length !== attachmentsIn.filter((a) => a?.path).length) {
      return new Response(JSON.stringify({ error: "You can only attach files you uploaded.", code: "ATTACHMENT_FORBIDDEN" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    if (ownAttachments.length > 0) {
      const files = [];
      for (const att of ownAttachments) {
        const { data: signed, error: signErr } = await supabaseAdmin.storage
          .from("email-attachments")
          .createSignedUrl(att.path!, 15 * 60);
        if (signErr || !signed?.signedUrl) {
          return new Response(JSON.stringify({ error: `Attachment ${att.name} could not be read.`, code: "ATTACHMENT_MISSING" }), {
            status: 400,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }
        files.push({ filename: att.name, path: signed.signedUrl });
      }
      emailPayload.attachments = files;
    }

    // Created here, after the access checks: the Resend SDK throws on a missing key, which
    // used to crash the function on load for every caller.
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) {
      return new Response(JSON.stringify({ error: "Email sending is not set up yet.", code: "EMAIL_NOT_CONFIGURED" }), {
        status: 503,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    const resend = new Resend(resendKey);
    const { data: sendData, error: sendError } = await resend.emails.send(emailPayload as any);
    const sendFailed = Boolean(sendError) || !sendData?.id;
    const sendErrorMessage = sendFailed ? (sendError?.message || "Email provider returned no message id") : null;
    if (sendFailed) {
      console.error("Email send failed:", { userId: user.id, leadId: body.leadId ?? null, error: sendError?.name ?? "no_id" });
    } else {
      console.log("Email sent:", { resendId: sendData!.id, leadId: body.leadId ?? null });
    }

    // Always store email in the emails table
    {
      const toAddress = recipients[0];
      const fromStr = emailPayload.from as string;
      
      // Parse from address
      const fromMatch2 = fromStr.match(/<(.+)>/);
      const parsedFromAddress = fromMatch2 ? fromMatch2[1] : fromStr;
      const parsedFromName = fromStr.replace(/<.+>/, '').trim();

      const resendId = sendData?.id ?? null;
      const threadId = body.threadId || resendId;
      const attachmentMeta = Array.isArray(body.attachments)
        ? body.attachments
            .filter((att) => att && typeof att.name === "string" && typeof att.path === "string")
            .map((att) => ({
              name: att.name,
              path: att.path,
              size: typeof att.size === "number" ? att.size : undefined,
              content_type: typeof att.content_type === "string" ? att.content_type : undefined,
            }))
        : null;

      await supabaseAdmin.from("emails").insert({
        lead_id: body.leadId || null,
        from_address: parsedFromAddress,
        from_name: parsedFromName || null,
        to_address: toAddress,
        subject: emailContent.subject || "No Subject",
        body_html: emailContent.html || null,
        body_text: emailContent.text || null,
        direction: "outbound",
        status: sendFailed ? "failed" : "sent",
        error_message: sendErrorMessage,
        resend_message_id: resendId,
        in_reply_to: body.inReplyTo || null,
        thread_id: threadId,
        sent_by: user.id,
        attachments: attachmentMeta && attachmentMeta.length > 0 ? attachmentMeta : null,
      });

      // Log activity if lead is associated
      if (body.leadId && !sendFailed) {
        await supabaseAdmin.from("activities").insert({
          lead_id: body.leadId,
          type: "email",
          title: `Email sent: ${emailContent.subject}`,
          completed: true,
          created_by: user.id,
          created_by_type: "Human",
        });
      }
    }

    if (sendFailed) {
      return new Response(JSON.stringify({ error: sendErrorMessage, code: "SEND_FAILED" }), {
        status: 502,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      data: { id: sendData!.id },
      skipped_recipients: requested.length - recipients.length,
    }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error sending email:", error?.message ?? "unknown error");
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  }
};

serve(handler);
