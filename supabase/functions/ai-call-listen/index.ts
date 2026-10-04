import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";

// Listen in on a live AI Calling call: Twilio rings the listener's phone and joins
// them to the call's conference muted. Admins, managers and the campaign owner only.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

function toE164(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (!d.startsWith("+")) d = d.startsWith("0") ? "+971" + d.slice(1) : d.startsWith("971") ? "+" + d : "+971" + d;
  return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const auth = await requireUser(req, cors);
  if (!auth.ok) return auth.response;
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid body" }, 400); }
  const { interaction_id, phone } = body ?? {};
  if (typeof interaction_id !== "string" || !/^[0-9a-f-]{36}$/.test(interaction_id)) return json({ error: "interaction_id is required" }, 400);
  if (phone != null && (typeof phone !== "string" || phone.length > 30)) return json({ error: "Invalid phone" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: inter } = await admin.from("ai_channel_interactions").select("id, lead_id, status, metadata").eq("id", interaction_id).maybeSingle();
  if (!inter?.metadata?.campaign_id) return json({ error: "Call not found" }, 404);
  const { data: allowed } = await admin.rpc("can_manage_campaign", { _campaign_id: inter.metadata.campaign_id, _user_id: auth.userId });
  if (!allowed) return json({ error: "You don't have permission to listen to this call" }, 403);
  if (inter.status !== "in_progress" || !inter.metadata.ai_leg_requested) return json({ error: "You can listen once the owner has answered" }, 409);

  const { data: prof } = await admin.from("profiles").select("full_name, phone").eq("id", auth.userId).maybeSingle();
  const to = toE164((phone as string) || prof?.phone || "");
  if (!to) return json({ error: "Enter the mobile number to ring" }, 400);

  const acc = Deno.env.get("TWILIO_ACCOUNT_SID")!, tok = Deno.env.get("TWILIO_AUTH_TOKEN")!;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Conferences/ai-${inter.id}/Participants.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${acc}:${tok}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      From: Deno.env.get("TWILIO_PHONE_NUMBER") ?? "", To: to,
      Muted: "true", Beep: "false", EndConferenceOnExit: "false", StartConferenceOnEnter: "false", Timeout: "25",
    }),
  });
  if (!r.ok) {
    const t = (await r.text()).slice(0, 300);
    console.error("listen failed", r.status, t);
    return json({ error: r.status === 404 ? "This call can't be listened to (it ended or started before listening was available)" : `Twilio could not ring your phone (${r.status})` }, 502);
  }
  if (phone && !prof?.phone) await admin.from("profiles").update({ phone: to }).eq("id", auth.userId);

  const now = new Date().toISOString();
  const who = prof?.full_name ?? "A CRM user";
  const log = [...(inter.metadata.control_log ?? []), { action: "listen", by: auth.userId, by_name: who, at: now }];
  await admin.from("ai_channel_interactions").update({ metadata: { ...inter.metadata, control_log: log } }).eq("id", inter.id);
  return json({ ok: true, ringing: to.slice(0, -4).replace(/\d/g, "•") + to.slice(-4) });
});
