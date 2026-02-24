import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const resendApiKey = Deno.env.get("RESEND_API_KEY");

    const body = await req.json();
    console.log("Inbound email received:", JSON.stringify(body).substring(0, 500));

    // Resend inbound webhook wraps email fields inside body.data
    const payload = body.data || body;
    const { from, to, subject, html, text, message_id, in_reply_to, email_id } = payload;

    // Resend webhooks do NOT include html/text body — fetch via API
    let emailHtml = html || null;
    let emailText = text || null;

    if (!emailHtml && !emailText && email_id && resendApiKey) {
      // Resend may not have the email content ready immediately — retry with delay
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (attempt > 0) {
            console.log(`Retry attempt ${attempt + 1} after delay...`);
            await new Promise(r => setTimeout(r, 2000)); // 2s delay between retries
          }
          console.log("Fetching email content from Resend API for email_id:", email_id);
          const res = await fetch(`https://api.resend.com/emails/${email_id}`, {
            headers: { Authorization: `Bearer ${resendApiKey}` },
          });
          if (res.ok) {
            const emailData = await res.json();
            emailHtml = emailData.html || null;
            emailText = emailData.text || null;
            console.log("Fetched email content:", emailHtml ? `HTML (${emailHtml.length} chars)` : "no HTML", emailText ? `Text (${emailText.length} chars)` : "no text");
            break; // Success, stop retrying
          } else if (res.status === 404 && attempt < 2) {
            console.log("Email not ready yet on Resend, will retry...");
            await res.text(); // consume body
            continue;
          } else {
            console.error("Failed to fetch email content from Resend:", res.status, await res.text());
          }
        } catch (fetchErr) {
          console.error("Error fetching email content:", fetchErr);
        }
      }
    }

    const fromAddress = typeof from === 'string' ? from : from?.email || from?.address || '';
    const toAddress = typeof to === 'string' ? to : (Array.isArray(to) ? (to[0]?.email || to[0]?.address || to[0]) : to?.email || to?.address || '');

    // Clean email addresses (strip "Name <email>" format to just email)
    const cleanEmail = (addr: string): string => {
      const match = addr.match(/<([^>]+)>/);
      return (match ? match[1] : addr).trim().toLowerCase();
    };
    const cleanFrom = cleanEmail(fromAddress);
    const cleanTo = cleanEmail(toAddress);

    // Check if the sender is a team member (hybrid routing: Outlook → CRM)
    const { data: senderProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, sender_email, email")
      .or(`sender_email.eq.${cleanFrom},email.eq.${cleanFrom}`)
      .limit(1);

    const isTeamMember = senderProfile && senderProfile.length > 0;
    const teamMember = isTeamMember ? senderProfile[0] : null;

    if (isTeamMember) {
      console.log(`Hybrid routing detected: email from team member ${teamMember!.full_name} (${cleanFrom})`);
    }

    // For team member emails, try to find the lead by the RECIPIENT address
    // For external emails, try to find the lead by the SENDER address
    const leadLookupEmail = isTeamMember ? cleanTo : cleanFrom;

    const { data: leads } = await supabaseAdmin
      .from("leads")
      .select("id, full_name")
      .eq("email", leadLookupEmail)
      .limit(1);

    const lead = leads && leads.length > 0 ? leads[0] : null;
    if (!lead) {
      console.log("No lead found for email:", leadLookupEmail, "- storing as unlinked email");
    }

    // Try to find thread by in_reply_to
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

    // Determine direction and names based on whether sender is a team member
    const direction = isTeamMember ? "outbound" : "inbound";
    const status = isTeamMember ? "sent" : "received";
    const fromName = isTeamMember ? teamMember!.full_name : (lead?.full_name || fromAddress);
    const toName = isTeamMember ? (lead?.full_name || toAddress) : (teamMember?.full_name || toAddress);

    // Store the email
    const { error: insertError } = await supabaseAdmin.from("emails").insert({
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
    });

    if (insertError) {
      console.error("Error inserting email:", insertError);
      throw insertError;
    }

    // Log activity if linked to a lead
    if (lead) {
      const activityTitle = isTeamMember
        ? `Email sent (via Outlook): ${subject || "(No Subject)"}`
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

    console.log(`Email stored as ${direction}`, lead ? `for lead: ${lead.id}` : "as unlinked email");

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error processing inbound email:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
