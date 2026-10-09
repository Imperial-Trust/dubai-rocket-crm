// Handles people calling back the Twilio caller number.
// Greets, forwards to the callback mobile, and takes a voicemail if nobody answers.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyTwilioSignature } from "../_shared/ai-calling-openai.ts";

const FORWARD_TO = Deno.env.get("CALLBACK_FORWARD_NUMBER") || "+971585878897";
const BASE = `${Deno.env.get("SUPABASE_URL")}/functions/v1/twilio-inbound-voice`;

const xml = (body: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, {
    headers: { "Content-Type": "text/xml" },
  });

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const step = url.searchParams.get("step") ?? "incoming";
  const params = new URLSearchParams(await req.text());
  const publicUrl = step === "incoming" ? BASE : `${BASE}?step=${step}`;
  if (!(await verifyTwilioSignature(req, publicUrl, params))) return new Response("forbidden", { status: 403 });

  if (step === "incoming") {
    return xml(
      `<Say voice="Polly.Joanna">Thank you for calling Imperial Trust. Connecting you now.</Say>` +
      `<Dial timeout="25" callerId="${Deno.env.get("TWILIO_PHONE_NUMBER")}" action="${BASE}?step=after-dial"><Number url="${BASE}?step=whisper-${(params.get("From") ?? "").replace(/\D/g, "")}">${FORWARD_TO}</Number></Dial>`,
    );
  }

  if (step === "after-dial") {
    if (params.get("DialCallStatus") === "completed") return xml("<Hangup/>");
    return xml(
      `<Say voice="Polly.Joanna">Sorry, we can't take your call right now. Please leave your name and message after the tone, and a Sales Manager from Imperial Trust will call you back.</Say>` +
      `<Record maxLength="120" playBeep="true" action="${BASE}?step=done" recordingStatusCallback="${BASE}?step=voicemail"/>`,
    );
  }

  if (step.startsWith("whisper")) {
    const from = step.slice(8).split("").join(" ");
    return xml(`<Say voice="Polly.Joanna">Imperial Trust callback from ${from || "an unknown number"}.</Say>`);
  }

  if (step === "done") return xml(`<Say voice="Polly.Joanna">Thank you. Goodbye.</Say><Hangup/>`);

  if (step === "voicemail") {
    const from = params.get("From") ?? params.get("Caller") ?? "unknown";
    const recUrl = params.get("RecordingUrl");
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const digits = from.replace(/\D/g, "");
    let leadId: string | null = null;
    let name = "";
    if (digits.length >= 7) {
      const { data: c } = await supabase.from("campaign_contacts").select("full_name, lead_id")
        .eq("phone_normalized", digits).limit(1).maybeSingle();
      if (c) { leadId = c.lead_id; name = c.full_name ?? ""; }
    }
    await supabase.from("activities").insert({
      lead_id: leadId,
      type: "voicemail",
      title: `📞 Voicemail from ${name ? `${name} (${from})` : from}`,
      body: `Callback voicemail (${params.get("RecordingDuration") ?? "?"}s).`,
      created_by_type: "system",
      metadata: { from, recording_url: recUrl ? `${recUrl}.mp3` : null, recording_sid: params.get("RecordingSid") },
    });
    return new Response("ok");
  }

  return new Response("not found", { status: 404 });
});
