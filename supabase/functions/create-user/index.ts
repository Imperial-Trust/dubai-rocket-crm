import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { requireUser } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface CreateUserRequest {
  email: string;
  full_name: string;
  phone?: string;
  department_id?: string;
  preferred_language?: string;
  role: 'admin' | 'manager' | 'agent';
  personal_email?: string;
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const max = 256 - (256 % chars.length); // avoid modulo bias
  let password = '';
  while (password.length < 12) {
    const buf = new Uint8Array(24);
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < max && password.length < 12) password += chars[b % chars.length];
    }
  }
  return password;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/**
 * Generates a one-time recovery link for the new account and emails it to the user's
 * personal address. Returns true only if Resend accepted the email.
 */
async function sendPasswordSetLink(
  // deno-lint-ignore no-explicit-any
  adminClient: any,
  opts: { email: string; personalEmail: string; fullName: string; role: CreateUserRequest["role"] },
): Promise<boolean> {
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) {
    console.error("RESEND_API_KEY not configured; cannot send password-set link");
    return false;
  }

  const appUrl = (Deno.env.get("APP_URL") || "https://imperialtrust-crm.pages.dev").replace(/\/+$/, "");
  const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
    type: "recovery",
    email: opts.email,
    options: { redirectTo: `${appUrl}/auth?reset=true` },
  });
  const actionLink: string | undefined = linkData?.properties?.action_link;
  if (linkError || !actionLink) {
    console.error("Failed to generate password-set link:", linkError?.message ?? "no link");
    return false;
  }

  const roleLabel = opts.role === "admin" ? "Administrator" : opts.role === "manager" ? "Sales Manager" : "Sales Agent";
  const resend = new Resend(resendApiKey);
  const { data, error } = await resend.emails.send({
    from: "Imperial Trust <updates@updates.imperialtrust.ae>",
    to: [opts.personalEmail],
    subject: "Welcome to Imperial Trust - Set Your Password",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #1a1a2e; margin: 0;">Imperial Trust</h1>
          <p style="color: #666; margin-top: 5px;">Welcome to the Team!</p>
        </div>

        <p>Dear <strong>${escapeHtml(opts.fullName)}</strong>,</p>

        <p>Your CRM account has been created. You have been assigned the role of <strong>${roleLabel}</strong>.</p>

        <div style="background: #f8f9fa; border: 1px solid #e9ecef; border-radius: 8px; padding: 20px; margin: 20px 0;">
          <p style="margin-top: 0;"><strong>Login Email:</strong> ${escapeHtml(opts.email)}</p>
          <p>Choose your password with the button below. The link can be used once and expires soon.</p>
          <div style="text-align: center; margin: 24px 0 8px;">
            <a href="${actionLink}" style="background: #1a1a2e; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
              Set Your Password
            </a>
          </div>
        </div>

        <p>If the link has expired, use the "Forgot Password" option on the login page; the reset link will be sent to this email address.</p>

        <p style="color: #666; font-size: 13px; margin-top: 30px; border-top: 1px solid #eee; padding-top: 15px;">
          This is an automated message from Imperial Trust. Please do not reply to this email.
        </p>
      </div>
    `,
  });
  if (error || !data?.id) {
    console.error("Failed to send password-set email:", error?.name ?? "no_id");
    return false;
  }
  console.log("Password-set email sent:", { resendId: data.id });
  return true;
}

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
    const auth = await requireUser(req, corsHeaders);
    if (!auth.ok || !auth.userId) {
      return auth.ok
        ? new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } })
        : auth.response;
    }

    const callingUserId = auth.userId;
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Verify calling user exists
    const { data: userCheck, error: userCheckError } = await adminClient.auth.admin.getUserById(callingUserId);
    if (userCheckError || !userCheck?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized - user not found" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check if calling user is admin
    const { data: roleData } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", callingUserId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleData) {
      return new Response(JSON.stringify({ error: "Only admins can create users" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body: CreateUserRequest = await req.json();
    const { email, full_name, phone, department_id, preferred_language, role, personal_email } = body;

    if (!email || !full_name || !role) {
      return new Response(JSON.stringify({ error: "Missing required fields: email, full_name, role" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create the account without a password. The new user chooses one through a
    // one-time password-set link; no password is ever sent by email.
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name },
    });

    if (createError) {
      return new Response(JSON.stringify({ error: createError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Assign role
    await adminClient
      .from("user_roles")
      .insert({ user_id: newUser.user.id, role });

    // Email a password-set link to the personal address, if one was given.
    let invitationSent = false;
    if (personal_email) {
      invitationSent = await sendPasswordSetLink(adminClient, {
        email,
        personalEmail: personal_email,
        fullName: full_name,
        role,
      });
    }

    // If no link could be sent, fall back to a temporary password that is shown to the
    // admin once in the app (never emailed), and must be changed on first login.
    let tempPassword: string | null = null;
    if (!invitationSent) {
      tempPassword = generateTempPassword();
      const { error: pwError } = await adminClient.auth.admin.updateUserById(newUser.user.id, { password: tempPassword });
      if (pwError) {
        console.error("Failed to set fallback temporary password:", { userId: newUser.user.id });
        tempPassword = null;
      }
    }

    // Update profile
    await adminClient
      .from("profiles")
      .update({
        full_name,
        phone: phone || null,
        department_id: department_id || null,
        preferred_language: preferred_language || "English",
        // Only a fallback temporary password must be changed on first login; a user who
        // came in through the password-set link already chose their own.
        temp_password_set: tempPassword !== null,
        sender_email: email,
        personal_email: personal_email || null,
      })
      .eq("id", newUser.user.id);

    console.log("User created successfully:", { userId: newUser.user.id, invitationSent });

    return new Response(JSON.stringify({
      success: true,
      user: { id: newUser.user.id, email: newUser.user.email, full_name },
      // Only revealed to the admin when no password-set link went out
      ...(tempPassword ? { temp_password: tempPassword } : {}),
      invitation_sent: invitationSent,
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Unexpected error:", error instanceof Error ? error.message : "unknown error");
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
