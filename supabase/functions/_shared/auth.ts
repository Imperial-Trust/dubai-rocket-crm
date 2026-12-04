import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export type AuthResult =
  | { ok: true; userId: string | null; isService: boolean }
  | { ok: false; response: Response };

/**
 * Verifies the caller's session against the auth server (signature-checked).
 * If allowService is true, an exact service-role key bearer is accepted for
 * internal server-to-server calls (userId = null).
 */
export async function requireUser(
  req: Request,
  corsHeaders: Record<string, string>,
  opts: { allowService?: boolean } = {},
): Promise<AuthResult> {
  const deny = (msg: string) => ({
    ok: false as const,
    response: new Response(JSON.stringify({ error: msg }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }),
  });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return deny("Unauthorized");
  const token = authHeader.slice(7).trim();
  if (!token) return deny("Unauthorized");

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (opts.allowService && serviceKey && token === serviceKey) {
    return { ok: true, userId: null, isService: true };
  }

  const client = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return deny("Unauthorized");
  return { ok: true, userId: data.user.id, isService: false };
}

type AuthOk = Extract<AuthResult, { ok: true }>;
export type AppRole = "admin" | "manager" | "agent";

function adminClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

function denied(corsHeaders: Record<string, string>, status: number, error: string, code: string) {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** True if the user holds at least one of the given roles. */
export async function hasAnyRole(userId: string, roles: AppRole[]): Promise<boolean> {
  const { data } = await adminClient()
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", roles);
  return (data?.length ?? 0) > 0;
}

/**
 * Returns a 403 response unless the caller holds one of `roles`.
 * Service-role callers (internal jobs) always pass. Returns null when allowed.
 */
export async function checkRole(
  auth: AuthOk,
  roles: AppRole[],
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  if (auth.isService) return null;
  if (auth.userId && await hasAnyRole(auth.userId, roles)) return null;
  return denied(corsHeaders, 403, "You do not have permission to do this.", "FORBIDDEN");
}

/**
 * Returns a 403/404 response unless the caller may work this lead: it is assigned to
 * or created by them, or they are an admin or manager. Service-role callers always pass.
 * Returns null when allowed.
 */
export async function checkLeadAccess(
  auth: AuthOk,
  leadId: unknown,
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  if (typeof leadId !== "string" || !leadId) {
    return denied(corsHeaders, 400, "leadId is required", "LEAD_REQUIRED");
  }
  if (auth.isService) return null;
  const { data: lead } = await adminClient()
    .from("leads")
    .select("assigned_to, created_by")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return denied(corsHeaders, 404, "Lead not found", "LEAD_NOT_FOUND");
  if (lead.assigned_to === auth.userId || lead.created_by === auth.userId) return null;
  if (auth.userId && await hasAnyRole(auth.userId, ["admin", "manager"])) return null;
  return denied(corsHeaders, 403, "You can only work on leads assigned to you.", "FORBIDDEN");
}
