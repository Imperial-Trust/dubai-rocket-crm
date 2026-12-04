import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { callingPolicyForCall, createRealtimeClientSecret, CallContext } from "../_shared/openai-realtime.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Creates an OpenAI Realtime session pre-loaded with verified CRM context for one lead.
// Returns only a short-lived client secret — never the OPENAI_API_KEY.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);

    const { leadId, property, buyerRequirement, extra } = await req.json();
    if (!leadId) return json({ error: "leadId is required" }, 400);

    // RLS ensures the caller can only load leads they're allowed to see.
    const { data: lead } = await userClient.from("leads").select("*").eq("id", leadId).maybeSingle();
    if (!lead) return json({ error: "Lead not found" }, 404);
    if (lead.do_not_contact || lead.do_not_call) return json({ error: "Lead is marked Do Not Contact" }, 400);

    const [{ data: activities }, { data: priorResults }] = await Promise.all([
      userClient.from("activities").select("type,title,body,created_at").eq("lead_id", leadId)
        .order("created_at", { ascending: false }).limit(15),
      userClient.from("ai_call_results").select("call_summary,lead_temperature,next_action,created_at")
        .eq("lead_id", leadId).order("created_at", { ascending: false }).limit(5),
    ]);

    const ctx: CallContext = {
      owner: {
        full_name: lead.full_name, preferred_area: lead.preferred_area,
        budget_min: lead.budget_min, budget_max: lead.budget_max, status: lead.status, source: lead.source,
      },
      property: property ?? null,
      buyerRequirement: buyerRequirement ?? null,
      previousInteractions: [...(priorResults ?? []), ...(activities ?? [])],
      extra: extra ?? null,
    };

    // The calling policy is admin-only under RLS, so it is read with the service role.
    const policy = await callingPolicyForCall(createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!));
    const result = await createRealtimeClientSecret(ctx, policy);
    if (!result.ok) return json({ error: result.message }, result.status);

    return json({
      clientSecret: result.data.value,
      expiresAt: result.data.expires_at,
      sessionId: result.data.session?.id ?? null,
    });
  } catch (e) {
    console.error("openai-realtime-session error:", e instanceof Error ? e.message : "unknown");
    return json({ error: "Internal error" }, 500);
  }
});
