import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { Resend } from "https://esm.sh/resend@2.0.0";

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
  let password = '';
  for (let i = 0; i < 12; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

function decodeJwt(token: string): { sub?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1]));
    return payload;
  } catch {
    return null;
  }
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
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const decoded = decodeJwt(token);
    if (!decoded?.sub) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const callingUserId = decoded.sub;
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

    const tempPassword = generateTempPassword();

    // Create user with service role
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name },
    });

    if (createError) {
      return new Response(JSON.stringify({ error: createError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Update profile
    await adminClient
      .from("profiles")
      .update({
        full_name,
        phone: phone || null,
        department_id: department_id || null,
        preferred_language: preferred_language || "English",
        temp_password_set: true,
        sender_email: email,
        personal_email: personal_email || null,
      })
      .eq("id", newUser.user.id);

    // Assign role
    await adminClient
      .from("user_roles")
      .insert({ user_id: newUser.user.id, role });

    // Send invitation email to personal email if provided
    if (personal_email) {
      try {
        const resendApiKey = Deno.env.get("RESEND_API_KEY");
        if (resendApiKey) {
          const resend = new Resend(resendApiKey);
          const roleLabel = role === 'admin' ? 'Administrator' : role === 'manager' ? 'Sales Manager' : 'Sales Agent';
          
          await resend.emails.send({
            from: "Imperial Trust CRM <updates@updates.imperialtrust.ae>",
            to: [personal_email],
            subject: "Welcome to Imperial Trust CRM - Your Account Details",
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <div style="text-align: center; margin-bottom: 30px;">
                  <h1 style="color: #1a1a2e; margin: 0;">Imperial Trust CRM</h1>
                  <p style="color: #666; margin-top: 5px;">Welcome to the Team!</p>
                </div>
                
                <p>Dear <strong>${full_name}</strong>,</p>
                
                <p>Your CRM account has been created. You have been assigned the role of <strong>${roleLabel}</strong>.</p>
                
                <div style="background: #f8f9fa; border: 1px solid #e9ecef; border-radius: 8px; padding: 20px; margin: 20px 0;">
                  <h3 style="margin-top: 0; color: #1a1a2e;">Your Login Credentials</h3>
                  <p><strong>Login Email:</strong> ${email}</p>
                  <p><strong>Temporary Password:</strong> <code style="background: #e9ecef; padding: 2px 8px; border-radius: 4px; font-size: 16px;">${tempPassword}</code></p>
                </div>
                
                <p style="color: #dc3545; font-weight: bold;">⚠️ You will be asked to change your password on first login.</p>
                
                <p>If you ever forget your password, use the "Forgot Password" option on the login page — the reset link will be sent to this email address.</p>
                
                <p style="color: #666; font-size: 13px; margin-top: 30px; border-top: 1px solid #eee; padding-top: 15px;">
                  This is an automated message from Imperial Trust CRM. Please do not reply to this email.
                </p>
              </div>
            `,
          });
          console.log("Invitation email sent to:", personal_email);
        }
      } catch (emailError) {
        console.error("Failed to send invitation email:", emailError);
        // Don't fail the whole request if email fails
      }
    }

    console.log("User created successfully:", newUser.user.id);

    return new Response(JSON.stringify({
      success: true,
      user: { id: newUser.user.id, email: newUser.user.email, full_name },
      temp_password: tempPassword,
      invitation_sent: !!personal_email,
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
