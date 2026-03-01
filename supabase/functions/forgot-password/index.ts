import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const { email, redirectTo } = await req.json();

    if (!email) {
      return new Response(JSON.stringify({ error: "Email is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Look up the user's profile by their login email
    const { data: profile } = await adminClient
      .from("profiles")
      .select("id, personal_email, full_name, email")
      .eq("email", email)
      .maybeSingle();

    if (!profile) {
      // Don't reveal whether user exists — always return success
      console.log("No profile found for email:", email);
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Generate a password reset link via admin API
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: "recovery",
      email: email,
      options: {
        redirectTo: redirectTo || `${supabaseUrl.replace('.supabase.co', '.supabase.co')}/auth/v1/verify`,
      },
    });

    if (linkError) {
      console.error("Error generating reset link:", linkError);
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // The generated link contains the token. We need to construct the redirect URL
    const actionLink = linkData?.properties?.action_link;
    if (!actionLink) {
      console.error("No action link generated");
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Determine where to send the email
    const targetEmail = profile.personal_email || email;
    const userName = profile.full_name || "User";

    if (!resendApiKey) {
      console.error("RESEND_API_KEY not configured");
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const resend = new Resend(resendApiKey);
    const senderCandidates = [
      "Imperial Trust <updates@updates.imperialtrust.ae>",
      "Imperial Trust <noreply@imperialtrust.ae>",
      "Imperial Trust <onboarding@resend.dev>",
    ];

    let acceptedSend: any = null;
    let acceptedFrom: string | null = null;
    let lastSendError: any = null;

    for (const fromAddress of senderCandidates) {
      const sendResult = await resend.emails.send({
        from: fromAddress,
        to: [targetEmail],
        subject: "Reset Your Password - Imperial Trust",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #1a1a2e; margin: 0;">Imperial Trust</h1>
              <p style="color: #666; margin-top: 5px;">Password Reset</p>
            </div>
            
            <p>Dear <strong>${userName}</strong>,</p>
            
            <p>We received a request to reset your password for your CRM account (<strong>${email}</strong>).</p>
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${actionLink}" style="background: #1a1a2e; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
                Reset Password
              </a>
            </div>
            
            <p style="color: #666; font-size: 13px;">If you didn't request this, you can safely ignore this email. The link will expire in 24 hours.</p>
            
            <p style="color: #666; font-size: 13px; margin-top: 30px; border-top: 1px solid #eee; padding-top: 15px;">
              This is an automated message from Imperial Trust. Please do not reply to this email.
            </p>
          </div>
        `,
      });

      if (!(sendResult as any)?.error) {
        acceptedSend = sendResult;
        acceptedFrom = fromAddress;
        break;
      }

      lastSendError = (sendResult as any).error;
      console.error(`Password reset email failed from ${fromAddress}:`, lastSendError);
    }

    if (!acceptedSend) {
      console.error("Password reset email failed from all sender addresses", {
        target_email: targetEmail,
        login_email: email,
        last_error: lastSendError,
      });

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const providerMessageId =
      (acceptedSend as any)?.data?.id ?? (acceptedSend as any)?.id ?? null;

    console.log("Password reset email accepted by provider:", {
      target_email: targetEmail,
      login_email: email,
      sender: acceptedFrom,
      provider_message_id: providerMessageId,
    });

    return new Response(JSON.stringify({ success: true, sent_to: targetEmail }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
