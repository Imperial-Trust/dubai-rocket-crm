import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildInstructions, getOpenAIKey, OPENAI_REALTIME_MODEL, OPENAI_REALTIME_VOICE, submitCallResultTool,
} from "../_shared/openai-realtime.ts";
import { endCallTool, verifyOpenAIWebhook } from "../_shared/ai-calling-openai.ts";

// OpenAI calls this when a Twilio-dialled AI Calling call reaches sip.api.openai.com
// (event: realtime.call.incoming). We accept it with Adam's Master Agent Prompt + the
// campaign/contact context, then hold a server-side "sideband" connection to start the
// greeting, capture the transcript and handle submit_call_result / end_call.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
const OA = "https://api.openai.com/v1/realtime/calls";

// AI Calling-only session rules layered on top of Master Agent Prompt V1 (which is unchanged).
const AI_CALLING_ADDENDUM = `

### PHONE CONVERSATION STYLE (AI Calling)
- Sound like a real person on the phone, not a script. Keep each turn short: usually one or two sentences.
- Use natural acknowledgements ("got it", "okay, makes sense", "right") and vary them; never repeat the same phrase twice in a row.
- Ask one meaningful question at a time, then stop and listen. Never monologue or stack questions.
- Don't repeat information already said. Don't restate your name or the company after the opening.
- Avoid stiff transitions like "Moving on" or "Great question". Let the owner's answer lead the next line.
- If the owner talks over you, stop immediately and respond to what they said.
- Vary pace: slower for numbers and key points, relaxed elsewhere. Brief pauses are fine.
- If asked whether you are an AI or a real person, answer truthfully that you are an AI assistant calling for Imperial Trust.

### CONTINUOUS OPPORTUNITY DISCOVERY
- The campaign objective is the starting point, not the only goal.
- If the owner won't sell this unit, already sold it, or isn't interested in selling it, naturally explore — when the mood allows — ONE relevant adjacent opportunity at a time, e.g.:
  a) another property they might sell or list with us,
  b) whether they own other units or properties,
  c) if they sold, whether they plan to reinvest, buy, or invest,
  d) when they might consider selling in future.
- Make it conversational (e.g. "Fair enough — do you have anything else in Dubai you'd consider selling down the line?"), never a checklist. Stop if they show no interest.
- Never pivot after hostility, a do-not-contact request, a clear wish to end the call, or when it would feel inappropriate.
- Internal rule: before any normal, non-DNC close, ask yourself silently whether one relevant adjacent opportunity is still unexplored. If yes and appropriate, ask about it once.
- Seller-price-first and buyer-budget confidentiality rules still apply in full.
- Record any additional opportunity in submit_call_result.additional_opportunities and mention it in call_summary.

### ENDING THE CALL (mandatory)
- When the conversation has clearly reached a mutual close (both sides have wrapped up and said goodbye, or the owner asks to end the call, or a DNC request is confirmed):
  1. Call submit_call_result (if not already called).
  2. Say ONE brief final goodbye (a few words).
  3. Immediately call end_call. Do not wait for the owner to hang up. Do not keep talking.
- A "bye" mid-sentence or in another context is not a close; only end when the conversation is actually finished.`;

const callResultTool = {
  ...submitCallResultTool,
  parameters: {
    ...submitCallResultTool.parameters,
    properties: {
      ...submitCallResultTool.parameters.properties,
      additional_opportunities: {
        type: ["string", "null"],
        description: "Other opportunities found beyond this campaign: other property to sell/list, other units owned, buying/reinvestment plans, future selling timing. Null if none.",
      },
    },
    required: [...submitCallResultTool.parameters.required, "additional_opportunities"],
  },
};

async function twilioHangup(callSid?: string | null) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!sid || !token || !callSid) return false;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls/${callSid}.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${sid}:${token}`), "Content-Type": "application/x-www-form-urlencoded" },
      body: "Status=completed",
    });
    if (!res.ok) console.error("twilio hangup failed", res.status);
    return res.ok;
  } catch (e) {
    console.error("twilio hangup error", e instanceof Error ? e.message : "");
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const body = await req.text();
  if (!(await verifyOpenAIWebhook(req, body))) return new Response("Unauthorized", { status: 401 });

  const event = JSON.parse(body);
  if (event?.type !== "realtime.call.incoming") return new Response("ignored", { status: 200 });

  const callId: string = event.data?.call_id;
  const headers: { name: string; value: string }[] = event.data?.sip_headers ?? [];
  const interactionId = headers.find((h) => h.name?.toLowerCase() === "x-interaction-id")?.value;
  const key = getOpenAIKey();
  const auth = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: inter } = interactionId
    ? await admin.from("ai_channel_interactions").select("id, lead_id, status, metadata").eq("id", interactionId).maybeSingle()
    : { data: null };

  // Only accept calls this CRM placed for an AI Calling campaign.
  if (!inter || !inter.metadata?.campaign_contact_id || !["pending", "in_progress"].includes(inter.status)) {
    await fetch(`${OA}/${callId}/reject`, { method: "POST", headers: auth, body: JSON.stringify({ status_code: 603 }) });
    return new Response("rejected", { status: 200 });
  }

  const m = inter.metadata;
  const instructions = buildInstructions({
    owner: { name: m.lead_name ?? null, phone: m.to_number ?? null },
    extra: {
      campaign_brief: m.campaign_brief ?? null,
      contact_info: m.contact_info ?? null,
      call_guidance: m.call_guidance ?? null,
    },
  }) + AI_CALLING_ADDENDUM;

  const accept = await fetch(`${OA}/${callId}/accept`, {
    method: "POST", headers: auth,
    body: JSON.stringify({
      type: "realtime",
      model: OPENAI_REALTIME_MODEL,
      instructions,
      audio: {
        input: {
          transcription: { model: "gpt-4o-transcribe" },
          // Patient, interruption-friendly turn taking on a phone line.
          turn_detection: { type: "semantic_vad", eagerness: "low", interrupt_response: true, create_response: true },
        },
        output: { voice: OPENAI_REALTIME_VOICE },
      },
      tools: [callResultTool, endCallTool],
      tool_choice: "auto",
    }),
  });
  if (!accept.ok) {
    const t = await accept.text();
    console.error("openai accept failed", accept.status, t.slice(0, 300));
    await admin.from("ai_channel_interactions").update({ metadata: { ...m, openai_error: `accept ${accept.status}` } }).eq("id", inter.id);
    return new Response("accept failed", { status: 200 });
  }

  await admin.from("ai_channel_interactions").update({
    status: "in_progress", metadata: { ...m, openai_call_id: callId },
  }).eq("id", inter.id);

  EdgeRuntime.waitUntil(runSideband(admin, key, callId, inter));
  return new Response("accepted", { status: 200 });
});

async function runSideband(admin: any, key: string, callId: string, inter: any) {
  const transcript: string[] = [];
  const twilioSid: string | null = inter.metadata?.twilio_call_sid ?? null;
  let meta = { ...(inter.metadata ?? {}), openai_call_id: callId };
  let ended = false;
  let closeTimer: number | undefined;

  const save = () =>
    admin.from("ai_channel_interactions").update({ transcript: transcript.join("\n") }).eq("id", inter.id);
  const mark = async (patch: Record<string, unknown>) => {
    meta = { ...meta, ...patch };
    await admin.from("ai_channel_interactions").update({ metadata: meta }).eq("id", inter.id);
  };
  // Hang up both legs: Twilio PSTN leg (authoritative) + OpenAI SIP leg.
  const hangup = async (reason: string) => {
    if (ended) return;
    ended = true;
    if (closeTimer) clearTimeout(closeTimer);
    const ok = await twilioHangup(twilioSid);
    await fetch(`${OA}/${callId}/hangup`, { method: "POST", headers: { Authorization: `Bearer ${key}` } }).catch(() => {});
    await mark({ hangup_reason: reason, hangup_at: new Date().toISOString(), twilio_hangup_ok: ok });
  };

  await new Promise<void>((resolve) => {
    const ws = new (WebSocket as any)(`wss://api.openai.com/v1/realtime?call_id=${callId}`,
      { headers: { Authorization: `Bearer ${key}` } }) as WebSocket;
    const send = (o: unknown) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o));

    ws.onopen = () => send({ type: "response.create" }); // Adam opens the call
    ws.onerror = (e) => console.error("sideband error", (e as ErrorEvent).message ?? "");
    ws.onclose = () => resolve();
    ws.onmessage = async (msg) => {
      let ev: any; try { ev = JSON.parse(String(msg.data)); } catch { return; }
      if (ev.type === "error") console.error("realtime error", JSON.stringify(ev.error ?? {}).slice(0, 300));
      if (ev.type === "conversation.item.input_audio_transcription.completed" && ev.transcript) {
        transcript.push(`Owner: ${ev.transcript.trim()}`);
        save(); // save every turn so nothing is lost if this worker is recycled
      } else if (ev.type === "response.output_audio_transcript.done" && ev.transcript) {
        transcript.push(`Adam: ${ev.transcript.trim()}`);
        save();
      } else if (ev.type === "response.function_call_arguments.done") {
        if (ev.name === "submit_call_result") {
          let output = { ok: true };
          try { await saveResult(admin, callId, inter, JSON.parse(ev.arguments || "{}")); }
          catch (e) { console.error("saveResult failed", e instanceof Error ? e.message : ""); output = { ok: false }; }
          await mark({ result_submitted_at: new Date().toISOString() });
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: JSON.stringify(output) } });
          send({ type: "response.create" });
          // Structured closure failsafe: result submitted means Adam is wrapping up.
          // If end_call never arrives, close the line after 45s (cron also enforces 60s).
          closeTimer = setTimeout(() => hangup("closure_failsafe"), 45_000);
        } else if (ev.name === "end_call") {
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: "{\"ok\":true}" } });
          await mark({ end_requested_at: new Date().toISOString() });
          // Let the final goodbye audio finish playing, then terminate via Twilio REST.
          setTimeout(() => hangup("end_call"), 3000);
        }
      }
    };
  });
  await save();
  if (closeTimer && !ended) clearTimeout(closeTimer);
}

async function saveResult(admin: any, callId: string, inter: any, r: any) {
  const m = inter.metadata ?? {};
  await admin.from("ai_call_results").insert({
    lead_id: inter.lead_id ?? null,
    interaction_id: inter.id,
    openai_session_id: callId,
    lead_temperature: r.lead_temperature ?? null,
    urgency: r.urgency ?? null,
    sentiment: r.sentiment ?? null,
    asking_price: typeof r.asking_price === "number" ? r.asking_price : null,
    seller_motivation: r.seller_motivation ?? null,
    existing_offers: r.existing_offers ?? null,
    objections: Array.isArray(r.objections) ? r.objections : [],
    next_action: r.next_action ?? null,
    next_action_at: r.next_action_at ?? null,
    human_handoff_required: !!r.human_handoff_required,
    human_handoff_reason: r.human_handoff_reason ?? null,
    call_summary: summaryWithOpp(r),
    do_not_contact: !!r.do_not_contact,
    raw_result: r,
  });
  await admin.from("ai_channel_interactions").update({
    summary: summaryWithOpp(r), sentiment: r.sentiment ?? null,
  }).eq("id", inter.id);

  if (r.do_not_contact) {
    const { data: c } = await admin.from("campaign_contacts").select("phone_normalized").eq("id", m.campaign_contact_id).maybeSingle();
    await admin.from("campaign_contacts").update({ do_not_contact: true }).eq("id", m.campaign_contact_id);
    if (c?.phone_normalized) {
      await admin.from("contact_opt_outs").upsert(
        { phone_normalized: c.phone_normalized, reason: "Asked not to be contacted (AI call)", source: "ai_calling" },
        { onConflict: "phone_normalized", ignoreDuplicates: true },
      );
    }
    if (inter.lead_id) await admin.from("leads").update({ do_not_contact: true }).eq("id", inter.lead_id);
  }
  if (inter.lead_id) {
    await admin.from("leads").update({ last_ai_contact_at: new Date().toISOString() }).eq("id", inter.lead_id);
    await admin.from("activities").insert({
      lead_id: inter.lead_id, type: "call", title: "🤖 AI Call Result",
      body: summaryWithOpp(r) || "AI call completed", created_by_type: "AI",
    });
  }
}

function summaryWithOpp(r: any): string | null {
  const base = r.call_summary ?? null;
  const opp = typeof r.additional_opportunities === "string" ? r.additional_opportunities.trim() : "";
  if (!opp) return base;
  return `${base ?? ""}${base ? "\n\n" : ""}Additional opportunity: ${opp}`;
}
