import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { Resend } from "https://esm.sh/resend@2.0.0";

// Where reset links may send people back to. Anything else falls back to the app's sign-in page.
const APP_URL = (Deno.env.get("APP_URL") ?? "https://imperialtrust-crm.pages.dev").replace(/\/$/, "");
const ALLOWED_REDIRECT_ORIGINS = new Set([
  new URL(APP_URL).origin,
  "https://imperialtrust-crm.pages.dev",
  "https://crm.imperialtrust.ae",
  "http://localhost:8080",
]);
function safeRedirect(requested: unknown): string {
  if (typeof requested === "string") {
    try {
      const url = new URL(requested);
      if (ALLOWED_REDIRECT_ORIGINS.has(url.origin)) return url.toString();
    } catch { /* fall through */ }
  }
  return `${APP_URL}/auth`;
}

// Per hour: at most 3 requests per login email and 10 per IP address.
const MAX_PER_EMAIL = 3;
const MAX_PER_IP = 10;

// The same answer for every outcome, so the endpoint never reveals whether an account exists.
const ok = () => new Response(JSON.stringify({ success: true }), {
  status: 200,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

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
    const body = await req.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const redirectTo = safeRedirect(body?.redirectTo);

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

    // Rate limit before doing anything that depends on whether the account exists.
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [{ count: emailCount }, { count: ipCount }] = await Promise.all([
      adminClient.from("password_reset_requests").select("id", { count: "exact", head: true })
        .eq("email", email).gte("created_at", hourAgo),
      ip
        ? adminClient.from("password_reset_requests").select("id", { count: "exact", head: true })
          .eq("ip", ip).gte("created_at", hourAgo)
        : Promise.resolve({ count: 0 }),
    ]);
    await adminClient.from("password_reset_requests").insert({ email, ip });
    if ((emailCount ?? 0) >= MAX_PER_EMAIL || (ipCount ?? 0) >= MAX_PER_IP) {
      console.warn("Password reset rate limit reached");
      return ok();
    }

    // Look up the user's profile by their login email
    const { data: profile } = await adminClient
      .from("profiles")
      .select("id, personal_email, full_name, email")
      .eq("email", email)
      .maybeSingle();

    if (!profile) {
      // Don't reveal whether user exists — always return success
      return ok();
    }

    // Generate a password reset link via admin API
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: "recovery",
      email: email,
      options: {
        redirectTo,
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
    const userName = (profile.full_name || "User").replace(/[&<>"']/g, (c: string) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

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
        user_id: profile.id,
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
      user_id: profile.id,
      sender: acceptedFrom,
      provider_message_id: providerMessageId,
    });

    return ok();
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
