import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";

// End Gracefully / End Now for live AI Calling calls. Admins, managers and the
// campaign owner only. Credentials stay server-side.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const GRACE_TIMEOUT_MS = 30_000;

async function twilioHangup(sid: string) {
  const acc = Deno.env.get("TWILIO_ACCOUNT_SID")!, tok = Deno.env.get("TWILIO_AUTH_TOKEN")!;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Calls/${sid}.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${acc}:${tok}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ Status: "completed" }),
  });
  return r.ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const auth = await requireUser(req, cors);
  if (!auth.ok) return auth.response;
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid body" }, 400); }
  const { interaction_id, action } = body ?? {};
  if (typeof interaction_id !== "string" || !/^[0-9a-f-]{36}$/.test(interaction_id) || !["graceful", "now"].includes(action)) {
    return json({ error: "interaction_id and action (graceful|now) are required" }, 400);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: inter } = await admin.from("ai_channel_interactions").select("id, lead_id, status, metadata").eq("id", interaction_id).maybeSingle();
  if (!inter?.metadata?.campaign_id) return json({ error: "Call not found" }, 404);
  const { data: allowed } = await admin.rpc("can_manage_campaign", { _campaign_id: inter.metadata.campaign_id, _user_id: auth.userId });
  if (!allowed) return json({ error: "You don't have permission to end this call" }, 403);
  if (!["pending", "in_progress"].includes(inter.status)) return json({ error: "This call has already ended" }, 409);
  const sid = inter.metadata.twilio_call_sid as string | undefined;
  if (!sid) return json({ error: "Call is not connected yet" }, 409);

  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", auth.userId).maybeSingle();
  const who = prof?.full_name ?? "A CRM user";
  const now = new Date().toISOString();
  const log = [...(inter.metadata.control_log ?? []), { action, by: auth.userId, by_name: who, at: now }];
  const meta = { ...inter.metadata, control_log: log, ...(action === "graceful" ? { end_request: now } : { ended_by_user: now }) };
  await admin.from("ai_channel_interactions").update({ metadata: meta }).eq("id", inter.id);

  const title = action === "graceful" ? "🛑 AI call: End Gracefully requested" : "⛔ AI call ended immediately";
  if (inter.lead_id) {
    await admin.from("activities").insert({ lead_id: inter.lead_id, type: "call", title, body: `By ${who}`, created_by: auth.userId, created_by_type: "user" });
  }

  if (action === "now") {
    const ok = await twilioHangup(sid);
    return ok ? json({ ok: true }) : json({ error: "Twilio could not end the call" }, 502);
  }

  // Safety net: if Adam hasn't hung up within the timeout, end the call.
  EdgeRuntime.waitUntil((async () => {
    await new Promise((r) => setTimeout(r, GRACE_TIMEOUT_MS));
    const { data: still } = await admin.from("ai_channel_interactions").select("status").eq("id", inter.id).maybeSingle();
    if (still && ["pending", "in_progress"].includes(still.status)) await twilioHangup(sid);
  })());
  return json({ ok: true, timeout_seconds: GRACE_TIMEOUT_MS / 1000 });
});
