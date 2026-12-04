import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkLeadAccess } from "../_shared/auth.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface OutboundAttachmentMeta {
  name: string;
  url: string;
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
            <p>Your temporary password is: <strong>${data.tempPassword}</strong></p>
            <p>Please log in and change your password immediately.</p>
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
      console.error("Auth error:", authError);
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    const body: EmailRequest = await req.json();
    console.log("Email request:", { to: body.to, subject: body.subject, templateType: body.templateType });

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

    const emailPayload: Record<string, any> = {
      from: fromAddress,
      to: Array.isArray(body.to) ? body.to : [body.to],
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

    const emailResponse = await resend.emails.send(emailPayload as any);
    console.log("Email sent successfully:", emailResponse);

    // Always store email in the emails table
    {
      const toAddress = Array.isArray(body.to) ? body.to[0] : body.to;
      const fromStr = emailPayload.from as string;
      
      // Parse from address
      const fromMatch2 = fromStr.match(/<(.+)>/);
      const parsedFromAddress = fromMatch2 ? fromMatch2[1] : fromStr;
      const parsedFromName = fromStr.replace(/<.+>/, '').trim();

      const resendId = (emailResponse as any)?.data?.id || (emailResponse as any)?.id || null;
      const threadId = body.threadId || resendId;
      const attachmentMeta = Array.isArray(body.attachments)
        ? body.attachments
            .filter((att) => att && typeof att.name === "string" && typeof att.url === "string")
            .map((att) => ({
              name: att.name,
              url: att.url,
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
        status: "sent",
        resend_message_id: resendId,
        in_reply_to: body.inReplyTo || null,
        thread_id: threadId,
        sent_by: user.id,
        attachments: attachmentMeta && attachmentMeta.length > 0 ? attachmentMeta : null,
      });

      // Log activity if lead is associated
      if (body.leadId) {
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

    return new Response(JSON.stringify({ success: true, data: emailResponse }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error sending email:", error);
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
