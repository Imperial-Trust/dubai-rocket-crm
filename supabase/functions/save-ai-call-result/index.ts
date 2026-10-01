import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Server-to-server endpoint: saves the agent's submit_call_result payload into the CRM.
// Callers must send the service role key (only the future call bridge will do this).
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (req.headers.get("Authorization") !== `Bearer ${serviceKey}`) return json({ error: "Unauthorized" }, 401);

  try {
    const { leadId, interactionId, sessionId, result } = await req.json();
    if (!leadId || !result) return json({ error: "leadId and result are required" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
    const row = {
      lead_id: leadId,
      interaction_id: interactionId ?? null,
      openai_session_id: sessionId ?? null,
      lead_temperature: result.lead_temperature ?? null,
      urgency: result.urgency ?? null,
      sentiment: result.sentiment ?? null,
      asking_price: typeof result.asking_price === "number" ? result.asking_price : null,
      seller_motivation: result.seller_motivation ?? null,
      existing_offers: result.existing_offers ?? null,
      objections: Array.isArray(result.objections) ? result.objections : [],
      next_action: result.next_action ?? null,
      next_action_at: result.next_action_at ?? null,
      human_handoff_required: !!result.human_handoff_required,
      human_handoff_reason: result.human_handoff_reason ?? null,
      call_summary: result.call_summary ?? null,
      do_not_contact: !!result.do_not_contact,
      raw_result: result,
    };
    const { data, error } = await supabase.from("ai_call_results").insert(row).select("id").single();
    if (error) throw error;

    if (row.do_not_contact) {
      await supabase.from("leads").update({ do_not_contact: true }).eq("id", leadId);
    }
    await supabase.from("leads").update({ last_ai_contact_at: new Date().toISOString() }).eq("id", leadId);
    await supabase.from("activities").insert({
      lead_id: leadId, type: "call", title: "🤖 AI Call Result",
      body: row.call_summary || "AI call completed", created_by_type: "AI",
    });

    return json({ success: true, id: data.id });
  } catch (e) {
    console.error("save-ai-call-result error:", e instanceof Error ? e.message : "unknown");
    return json({ error: "Internal error" }, 500);
  }
});
