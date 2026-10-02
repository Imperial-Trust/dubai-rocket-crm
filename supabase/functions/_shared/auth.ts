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
