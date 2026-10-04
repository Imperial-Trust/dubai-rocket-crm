import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "../_shared/auth.ts";
import { fetchTwilioRecording, recordingSidFromUrl } from "../_shared/call-intel.ts";

// Plays (streams) and saves/unsaves AI Calling recordings so users never need a Twilio login.
// Admins, managers and the campaign owner only. Twilio credentials stay server-side.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const auth = await requireUser(req, cors);
  if (!auth.ok) return auth.response;
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid body" }, 400); }
  const { attempt_id, action } = body ?? {};
  if (typeof attempt_id !== "string" || !/^[0-9a-f-]{36}$/.test(attempt_id) || !["audio", "save", "unsave"].includes(action)) {
    return json({ error: "attempt_id and action (audio|save|unsave) are required" }, 400);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: a } = await admin.from("campaign_call_attempts")
    .select("id, campaign_id, recording_url, recording_sid, recording_deleted_at, recording_saved").eq("id", attempt_id).maybeSingle();
  if (!a) return json({ error: "Call not found" }, 404);
  const { data: allowed } = await admin.rpc("can_manage_campaign", { _campaign_id: a.campaign_id, _user_id: auth.userId });
  if (!allowed) return json({ error: "You don't have permission for this recording" }, 403);
  if (a.recording_deleted_at) return json({ error: "This recording was automatically deleted" }, 410);
  const sid = a.recording_sid ?? recordingSidFromUrl(a.recording_url);
  if (!sid) return json({ error: "No recording for this call" }, 404);

  if (action === "audio") {
    const r = await fetchTwilioRecording(sid);
    if (!r.ok) return json({ error: `Recording not available (Twilio ${r.status})` }, r.status === 404 ? 404 : 502);
    return new Response(r.body, { headers: { ...cors, "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=300" } });
  }

  const save = action === "save";
  await admin.from("campaign_call_attempts").update({
    recording_saved: save, recording_saved_by: save ? auth.userId : null, recording_saved_at: save ? new Date().toISOString() : null,
    recording_sid: sid,
  }).eq("id", a.id);
  return json({ ok: true, saved: save });
});
