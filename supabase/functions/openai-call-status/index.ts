import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyTwilioSignature } from "../_shared/ai-calling-openai.ts";

// Twilio status + recording callback for AI Calling (OpenAI Realtime) calls only.
// Writes the final call status onto ai_channel_interactions; process-campaign-calls
// then finalises the attempt with the existing retry / fallback / opt-out rules.

const STATUS: Record<string, string> = {
  completed: "completed", busy: "busy", "no-answer": "no_answer", failed: "failed", canceled: "canceled",
  "in-progress": "in_progress", answered: "in_progress", initiated: "in_progress", queued: "in_progress", ringing: "in_progress",
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const url = new URL(req.url);
  const publicUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/openai-call-status${url.search}`;
  const params = new URLSearchParams(await req.text());
  if (!(await verifyTwilioSignature(req, publicUrl, params))) return new Response("Unauthorized", { status: 401 });

  const id = url.searchParams.get("interaction_id");
  if (!id) return new Response("ok");
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: inter } = await admin.from("ai_channel_interactions").select("metadata").eq("id", id).maybeSingle();
  if (!inter) return new Response("ok");

  const metadata = { ...(inter.metadata ?? {}) };
  const update: Record<string, unknown> = {};
  const rec = params.get("RecordingUrl");
  if (rec) metadata.recording_url = rec;
  const recSid = params.get("RecordingSid");
  if (recSid) metadata.recording_sid = recSid;

  const cs = params.get("CallStatus");
  if (cs && STATUS[cs]) {
    update.status = STATUS[cs];
    metadata.twilio_status = cs;
    if (STATUS[cs] !== "in_progress") {
      update.call_duration_seconds = Number(params.get("CallDuration") ?? 0);
      update.completed_at = new Date().toISOString();
    }
  }
  // Owner answered: bring Adam (OpenAI Realtime over SIP) into the call's conference.
  const addAdam = cs === "in-progress" && !metadata.ai_leg_requested && !params.get("RecordingUrl");
  if (addAdam) metadata.ai_leg_requested = new Date().toISOString();
  update.metadata = metadata;
  await admin.from("ai_channel_interactions").update(update).eq("id", id);

  if (addAdam) {
    const acc = Deno.env.get("TWILIO_ACCOUNT_SID")!, tok = Deno.env.get("TWILIO_AUTH_TOKEN")!;
    const sip = `sip:${Deno.env.get("OPENAI_PROJECT_ID")}@sip.api.openai.com;transport=tls?X-Interaction-Id=${id}`;
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Conferences/ai-${id}/Participants.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${acc}:${tok}`), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        From: Deno.env.get("TWILIO_PHONE_NUMBER") ?? "", To: sip,
        Beep: "false", EarlyMedia: "false", EndConferenceOnExit: "true", StartConferenceOnEnter: "true",
      }),
    });
    if (!r.ok) {
      const t = (await r.text()).slice(0, 300);
      console.error("add AI participant failed", r.status, t);
      await admin.from("ai_channel_interactions").update({ metadata: { ...metadata, ai_leg_error: `Twilio ${r.status}: ${t}` } }).eq("id", id);
      const sid = params.get("CallSid");
      if (sid) await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Calls/${sid}.json`, {
        method: "POST",
        headers: { Authorization: "Basic " + btoa(`${acc}:${tok}`), "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ Status: "completed" }),
      });
    }
  }
  return new Response("ok");
});
