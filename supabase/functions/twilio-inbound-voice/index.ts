// Handles people calling back the Twilio caller number.
// Logs every callback to inbound_calls, forwards to the callback mobile, takes a voicemail if missed.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyTwilioSignature } from "../_shared/ai-calling-openai.ts";

// Callbacks ring CALLBACK_FORWARD_NUMBER, else the first number in STAFF_FORWARD_NUMBERS
// (comma-separated secret). With neither set the caller goes straight to voicemail.
const toE164 = (raw: string) => {
  const d = raw.trim().replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^\+/, "").replace(/\D/g, "");
  return d.length >= 7 ? `+${d}` : null;
};
const FORWARD_TO = [Deno.env.get("CALLBACK_FORWARD_NUMBER") ?? "", ...(Deno.env.get("STAFF_FORWARD_NUMBERS") ?? "").split(",")]
  .map(toE164).find((n): n is string => !!n) ?? null;
const BASE = `${Deno.env.get("SUPABASE_URL")}/functions/v1/twilio-inbound-voice`;
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const voicemail = () =>
  `<Say voice="Polly.Joanna">Sorry, we can't take your call right now. Please leave your name and message after the tone, and a Sales Manager from Imperial Trust will call you back.</Say>` +
  `<Record maxLength="120" playBeep="true" action="${BASE}?step=done" recordingStatusCallback="${BASE}?step=voicemail"/>`;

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
  const sid = params.get("CallSid") ?? "";

  try {
    if (step === "incoming") {
      const from = params.get("From") ?? "unknown";
      const digits = from.replace(/\D/g, "");
      let contact: { id: string; campaign_id: string; full_name: string | null } | null = null;
      if (digits.length >= 7) {
        const { data } = await db().from("campaign_contacts").select("id, campaign_id, full_name")
          .eq("phone_normalized", digits).order("last_attempt_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
        contact = data;
      }
      await db().from("inbound_calls").upsert({
        call_sid: sid, from_number: from, from_normalized: digits || null,
        contact_id: contact?.id ?? null, campaign_id: contact?.campaign_id ?? null, contact_name: contact?.full_name ?? null,
      }, { onConflict: "call_sid" });
      if (!FORWARD_TO) {
        console.error("twilio-inbound-voice: no forwarding number set (CALLBACK_FORWARD_NUMBER / STAFF_FORWARD_NUMBERS)");
        return xml(voicemail());
      }
      return xml(
        `<Say voice="Polly.Joanna">Thank you for calling Imperial Trust. Connecting you now.</Say>` +
        `<Dial timeout="25" callerId="${Deno.env.get("TWILIO_PHONE_NUMBER")}" action="${BASE}?step=after-dial">${FORWARD_TO}</Dial>`,
      );
    }

    if (step === "after-dial") {
      const answered = params.get("DialCallStatus") === "completed";
      await db().from("inbound_calls").update({
        status: answered ? "answered" : "missed",
        duration_seconds: answered ? Number(params.get("DialCallDuration") ?? 0) : null,
      }).eq("call_sid", sid);
      if (answered) return xml("<Hangup/>");
      return xml(voicemail());
    }

    if (step === "done") return xml(`<Say voice="Polly.Joanna">Thank you. Goodbye.</Say><Hangup/>`);

    if (step === "voicemail") {
      const rec = params.get("RecordingUrl");
      await db().from("inbound_calls").update({
        status: "voicemail", recording_url: rec ? `${rec}.mp3` : null,
        duration_seconds: Number(params.get("RecordingDuration") ?? 0),
      }).eq("call_sid", sid);
      return new Response("ok");
    }
  } catch (e) {
    console.error("twilio-inbound-voice", step, e instanceof Error ? e.message : "unknown error");
    if (step === "incoming") return xml(!FORWARD_TO ? voicemail() : `<Dial timeout="25" callerId="${Deno.env.get("TWILIO_PHONE_NUMBER")}">${FORWARD_TO}</Dial>`);
  }
  return new Response("ok");
});
