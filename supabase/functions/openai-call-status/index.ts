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
  update.metadata = metadata;
  await admin.from("ai_channel_interactions").update(update).eq("id", id);
  return new Response("ok");
});
