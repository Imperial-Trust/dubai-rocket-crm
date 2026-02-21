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

    const body = await req.json();
    console.log("Inbound email received:", JSON.stringify(body).substring(0, 500));

    // Resend inbound webhook wraps email fields inside body.data
    const payload = body.data || body;
    const { from, to, subject, html, text, message_id, in_reply_to, headers: emailHeaders } = payload;

    const fromAddress = typeof from === 'string' ? from : from?.email || from?.address || '';
    const toAddress = typeof to === 'string' ? to : (Array.isArray(to) ? (to[0]?.email || to[0]?.address || to[0]) : to?.email || to?.address || '');

    // Find the lead by matching the sender's email
    const { data: leads } = await supabaseAdmin
      .from("leads")
      .select("id, full_name")
      .eq("email", fromAddress)
      .limit(1);

    if (!leads || leads.length === 0) {
      console.log("No lead found for email:", fromAddress);
      return new Response(JSON.stringify({ message: "No matching lead" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const lead = leads[0];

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

    // Store the inbound email
    const { error: insertError } = await supabaseAdmin.from("emails").insert({
      lead_id: lead.id,
      from_address: fromAddress,
      from_name: lead.full_name,
      to_address: toAddress,
      subject: subject || "(No Subject)",
      body_html: html || null,
      body_text: text || null,
      direction: "inbound",
      status: "received",
      resend_message_id: message_id || null,
      in_reply_to: in_reply_to || null,
      thread_id: threadId,
    });

    if (insertError) {
      console.error("Error inserting inbound email:", insertError);
      throw insertError;
    }

    // Log activity
    await supabaseAdmin.from("activities").insert({
      lead_id: lead.id,
      type: "email",
      title: `Email received: ${subject || "(No Subject)"}`,
      body: text?.substring(0, 200) || null,
      completed: true,
      created_by_type: "System",
    });

    console.log("Inbound email stored for lead:", lead.id);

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
