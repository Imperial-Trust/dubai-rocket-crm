// Post-call intelligence + Twilio recording helpers for AI Calling (server-only).

export const RECORDING_RETENTION_DAYS = 4;

const twAuth = () => {
  const acc = Deno.env.get("TWILIO_ACCOUNT_SID")!, tok = Deno.env.get("TWILIO_AUTH_TOKEN")!;
  return { acc, header: "Basic " + btoa(`${acc}:${tok}`) };
};

/** Recording SID from a stored Twilio recording URL (…/Recordings/RExxxx). */
export const recordingSidFromUrl = (url?: string | null) => url?.match(/Recordings\/(RE[0-9a-f]{32})/i)?.[1] ?? null;

/** Deletes the audio from Twilio. Returns true if gone (deleted or already missing). */
export async function deleteTwilioRecording(sid: string): Promise<boolean> {
  const { acc, header } = twAuth();
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Recordings/${sid}.json`, {
    method: "DELETE", headers: { Authorization: header },
  });
  return r.status === 204 || r.status === 404;
}

export async function fetchTwilioRecording(sid: string): Promise<Response> {
  const { acc, header } = twAuth();
  return await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Recordings/${sid}.mp3`, { headers: { Authorization: header } });
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

const FIELDS = {
  call_outcome: "string", interest: "Interested | Not Interested | Unclear", role: "Seller | Buyer | Unknown",
  property: "string", unit_or_plot: "string", current_asking_price: "string", price_expectation: "string",
  motivation: "string", timeline: "string", existing_broker: "string", exclusivity: "Exclusive | Non-exclusive | Unknown",
  objections: "string", whatsapp_requested: "boolean", callback_requested: "boolean", follow_up_date: "string",
  do_not_call_request: "boolean", recommended_next_action: "string", lead_temperature: "Hot | Warm | Cold",
  call_quality: "Good | Fair | Poor", important_notes: "string", summary: "string",
};

/** Structured summary + key-moment timeline from the timed transcript. Uses the Lovable AI gateway. */
export async function summarizeCall(segments: { t: number; speaker: string; text: string }[], context: string) {
  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key || !segments?.length) return null;
  const transcript = segments.map((s) => `[${mmss(s.t)}] ${s.speaker === "ai" ? "AI" : "Customer"}: ${s.text}`).join("\n");
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(FIELDS)) props[k] = v === "boolean" ? { type: "boolean" } : { type: "string", description: v === "string" ? undefined : v };
  props.key_moments = { type: "array", items: { type: "object", properties: { time: { type: "string", description: "mm:ss" }, text: { type: "string" } }, required: ["time", "text"] } };
  const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        { role: "system", content: "You extract structured call intelligence from a real-estate outbound call transcript. Only state facts said in the call; use empty string when unknown. key_moments: 3-8 short chronological one-line notes with their mm:ss timestamps." },
        { role: "user", content: `Context:\n${context}\n\nTranscript:\n${transcript}` },
      ],
      tools: [{ type: "function", function: { name: "call_intel", parameters: { type: "object", properties: props, required: ["summary", "call_outcome", "key_moments"] } } }],
      tool_choice: { type: "function", function: { name: "call_intel" } },
    }),
  });
  if (!r.ok) { console.error("summary failed", r.status, (await r.text()).slice(0, 200)); return null; }
  const d = await r.json();
  try { return JSON.parse(d.choices[0].message.tool_calls[0].function.arguments); } catch { return null; }
}
