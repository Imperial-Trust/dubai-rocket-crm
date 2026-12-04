import WsClient from "npm:ws@8.18.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildInstructions, callingPolicyForCall, getOpenAIKey, OPENAI_REALTIME_MODEL, OPENAI_REALTIME_VOICE, submitCallResultTool,
} from "../_shared/openai-realtime.ts";
import { OPENAI_REALTIME_VOICES, styleInstruction } from "../_shared/voice-providers.ts";
import { endCallTool, verifyOpenAIWebhook } from "../_shared/ai-calling-openai.ts";
import { deriveFirstName } from "../_shared/first-name.ts";

// OpenAI calls this when a Twilio-dialled AI Calling call reaches sip.api.openai.com
// (event: realtime.call.incoming). We accept it with Adam's Master Agent Prompt + the
// campaign/contact context, then hold a server-side "sideband" connection to start the
// greeting, capture the transcript and handle submit_call_result / end_call.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
const OA = "https://api.openai.com/v1/realtime/calls";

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
  // campaign_brief may be an object or the formatted text brief.
  const brief = m.campaign_brief;
  let priceGuidance: string | null = null;
  if (brief && typeof brief === "object" && brief.price_guidance) priceGuidance = String(brief.price_guidance);
  else if (typeof brief === "string") {
    const match = brief.match(/price guidance[^:\n]*:\s*([\s\S]*?)(?=\n[A-Z][A-Z /]+:|$)/i);
    if (match?.[1]?.trim()) priceGuidance = match[1].trim();
  }
  // Disclosure wording, recording notice and objection rule come from the admin-editable calling policy.
  const policy = await callingPolicyForCall(admin);
  const instructions = buildInstructions({
    owner: { name: m.lead_name ?? null, first_name: deriveFirstName(m.lead_name), phone: m.to_number ?? null },
    extra: {
      campaign_brief: m.campaign_brief ?? null,
      contact_info: m.contact_info ?? null,
      call_guidance: m.call_guidance ?? null,
    },
  }, policy) + `\n\n### SPEAKING STYLE\n${styleInstruction(m.speaking_style)}` + `\n\n### ASKING THE OWNER'S PRICE (mandatory)
Ask the owner for their asking price or a ballpark figure ONLY ONCE in the whole call. If they say they don't know, aren't sure, or ask you for the price instead, NEVER ask for their price again in any wording (no "ballpark", "what number", "what would make it worthwhile"). Accept it and move on. Likewise ask the follow-up channel question (WhatsApp or manager call) only once; if the answer is unclear, pick WhatsApp and close. Do not repeat any question the owner has already answered.` + `\n\n### NEVER RESTART THE GREETING (mandatory)
Greet and introduce yourself ONLY ONCE per call. If the owner says "hi", "hello" or their name again after your greeting, they probably could not hear you well: do NOT repeat the greeting or the introduction. Instead say briefly "Hi, can you hear me okay?" and wait. If they confirm, continue from where you were in one short sentence. If they keep saying hello with no sign of hearing you after two tries, say "Sorry, the line seems bad, we'll try you again later. Goodbye." and end the call.` + `\n\n### VOICEMAIL / ANSWERING MACHINE (mandatory)
If what answers is a recorded greeting or voicemail — signs include "leave a message", "not available", "please record", "after the beep/tone", a long beep, or a clearly pre-recorded announcement — do NOT greet, do NOT introduce yourself, and do NOT leave any message. Say nothing, then immediately call submit_call_result (call_summary: "Reached voicemail/answering machine", next_action: "retry later", human_handoff_required: false, do_not_contact: false, all other fields null or empty) and then call end_call. If you are unsure whether it is a person or a recording, wait silently for up to 3 seconds; if the speech continues without responding to you, treat it as voicemail.` + `\n\n### PRICE GUIDANCE
${priceGuidance ? `Team-approved price guidance for this campaign: "${priceGuidance.slice(0, 600)}". If the owner asks what the offer is, what properties sell for, or says they don't know the price, share this guidance right away, in your own words, as recent sales in the community (not a valuation and not a firm offer). Do not say "a manager will get back with the numbers" when you have this guidance. After sharing it, ask once whether that range would work for them.` : `No price guidance is available. Never give any price figure or range. If asked, say a Sales Manager will send recent sales.`}` + `\n\n### REQUIRED CALL CLOSING
For an engaged seller who is open to an offer, before closing ask: "Just to confirm, would you like us to get back to you with an offer by reaching out on WhatsApp or via a call from one of our managers?"
STOP and wait for their answer. Do not answer on their behalf or end the call while waiting. If they already clearly gave their preference, do not ask again. Record their actual preference in next_action and call_summary when calling submit_call_result. Do not invent an offer or promise WhatsApp delivery if it is not configured; the team must confirm availability.
Then say: "Thank you [first name] for taking the time to answer my call today, have a good day!" Use only owner.first_name from verified context; omit the name if null. Speak the full farewell aloud, then call end_call. Never call end_call before speaking the farewell.
If they decline further contact or clearly ask to end, do not ask the follow-up question; respect their request, briefly thank them and say goodbye, submit the result and end the call. The CRM-requested emergency ending overrides this normal closing sequence.`;

  // OpenAI sometimes answers "call_id_not_found" (404) for a call that is still ringing in;
  // retry briefly instead of leaving the caller in silence.
  const t0 = Date.now();
  const doAccept = () => fetch(`${OA}/${callId}/accept`, {
    method: "POST", headers: auth,
    body: JSON.stringify({
      type: "realtime",
      model: OPENAI_REALTIME_MODEL,
      instructions,
      audio: {
        input: {
          transcription: { model: "gpt-4o-transcribe" },
          // Filter background noise before voice detection so it doesn't cut Adam off.
          noise_reduction: { type: "near_field" },
          // Less jumpy turn-taking so a quick "hi" doesn't cut Adam off and restart him.
          turn_detection: { type: "semantic_vad", eagerness: "low", create_response: true, interrupt_response: true },
        },
        output: { voice: OPENAI_REALTIME_VOICES.includes(m.voice) ? m.voice : OPENAI_REALTIME_VOICE },
      },
      tools: [submitCallResultTool, endCallTool],
      tool_choice: "auto",
    }),
  });
  let accept = await doAccept();
  for (let i = 0; i < 4 && accept.status === 404; i++) {
    await accept.text().catch(() => "");
    await new Promise((r) => setTimeout(r, 300));
    accept = await doAccept();
  }
  console.log("openai accept", accept.status, `${Date.now() - t0}ms`, "webhook delay", event.created_at ? `${Math.round(Date.now() / 1000 - event.created_at)}s` : "?");
  if (!accept.ok) {
    const t = await accept.text();
    console.error("openai accept failed", accept.status, t.slice(0, 300));
    await admin.from("ai_channel_interactions").update({ metadata: { ...m, openai_error: `accept ${accept.status}` } }).eq("id", inter.id);
    return new Response("accept failed", { status: 200 });
  }

  // Open Adam's line right away; the CRM status write runs in parallel so it never delays the greeting.
  // Never let a sideband failure crash the webhook (a crash makes OpenAI retry and drop the call).
  const statusWrite = Promise.resolve(admin.from("ai_channel_interactions").update({
    status: "in_progress", metadata: { ...m, openai_call_id: callId },
  }).eq("id", inter.id).then(() => {}, (e: any) => console.error("status update failed", String(e?.message ?? e))));
  EdgeRuntime.waitUntil(statusWrite);
  EdgeRuntime.waitUntil(Promise.resolve().then(() => runSideband(admin, key, callId, inter, statusWrite))
    .catch((e) => console.error("sideband failed", String(e?.message ?? e))));
  return new Response("accepted", { status: 200 });
});

async function runSideband(admin: any, key: string, callId: string, inter: any, statusWrite: Promise<void> = Promise.resolve()) {
  // Transcript is accumulated in memory and written once when the call ends —
  // no per-line writes during the call.
  const transcript: string[] = [];
  const segments: { t: number; speaker: "ai" | "customer"; text: string }[] = [];
  const t0 = Date.now();
  const push = (speaker: "ai" | "customer", text: string) => {
    transcript.push(`${speaker === "ai" ? "Adam" : "Owner"}: ${text}`);
    segments.push({ t: Math.round((Date.now() - t0) / 1000), speaker, text });
  };
  const save = async () => {
    await admin.from("ai_channel_interactions").update({ transcript: transcript.join("\n"), transcript_segments: segments }).eq("id", inter.id);
  };

  // Hang up on both sides: OpenAI (SIP leg) and Twilio (the phone leg), so the line always closes.
  let hungUp = false;
  const hangupAll = async (why: string) => {
    if (hungUp) return;
    hungUp = true;
    console.log("hanging up call", why);
    await fetch(`https://api.openai.com/v1/realtime/calls/${callId}/hangup`, {
      method: "POST", headers: { Authorization: `Bearer ${key}` },
    }).catch(() => {});
    const sid = inter.metadata?.twilio_call_sid;
    const acc = Deno.env.get("TWILIO_ACCOUNT_SID"), tok = Deno.env.get("TWILIO_AUTH_TOKEN");
    if (sid && acc && tok) {
      await fetch(`https://api.twilio.com/2010-04-01/Accounts/${acc}/Calls/${sid}.json`, {
        method: "POST",
        headers: { Authorization: `Basic ${btoa(`${acc}:${tok}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: "Status=completed",
      }).catch(() => {});
    }
  };
  // twilio_call_sid may be written after this webhook starts; refresh it once.
  const { data: fresh } = await admin.from("ai_channel_interactions").select("metadata").eq("id", inter.id).maybeSingle();
  if (fresh?.metadata) inter = { ...inter, metadata: { ...inter.metadata, ...fresh.metadata } };

  await new Promise<void>((resolve) => {
    // Deno's WebSocketStream sends a real Authorization header (server-side only).
    // Wrapped to the same onopen/onmessage/send interface; falls back to the `ws` package.
    const url = `wss://api.openai.com/v1/realtime?call_id=${callId}`;
    let ws: any;
    const WSS = (globalThis as any).WebSocketStream;
    if (WSS) {
      const a: any = { readyState: 0 };
      let writer: any;
      const stream = new WSS(url, { headers: { Authorization: `Bearer ${key}` } });
      a.send = (s: string) => writer?.write(s).catch(() => {});
      a.close = () => { try { stream.close(); } catch { /* ignore */ } };
      stream.opened.then(async ({ readable, writable }: any) => {
        writer = writable.getWriter(); a.readyState = 1; a.onopen?.();
        const reader = readable.getReader();
        for (;;) { const { value, done } = await reader.read(); if (done) break; a.onmessage?.({ data: value }); }
      }).catch((e: any) => a.onerror?.(e)).finally(() => { a.readyState = 3; a.onclose?.({ code: "stream" }); });
      ws = a;
    } else {
      console.error("WebSocketStream unavailable, using ws");
      ws = new WsClient(url, { headers: { Authorization: `Bearer ${key}` } });
    }
    const send = (o: unknown) => ws.readyState === 1 && ws.send(JSON.stringify(o));

    let liveState = "";
    const setLive = (st: string) => {
      if (st === liveState) return;
      liveState = st;
      statusWrite.then(() => admin.from("ai_channel_interactions").select("metadata").eq("id", inter.id).maybeSingle().then(({ data }: any) => {
        admin.from("ai_channel_interactions").update({ metadata: { ...(data?.metadata ?? {}), live_state: st, live_state_at: new Date().toISOString() } }).eq("id", inter.id);
      }));
    };
    // Watch for an "End Gracefully" request from the CRM.
    let ending = false;
    let goodbyeTimer: ReturnType<typeof setTimeout> | undefined;
    let audioPlaying = false;
    let pendingHangup: string | undefined;
    const scheduleHangup = (ms: number, why: string) => {
      if (goodbyeTimer) clearTimeout(goodbyeTimer);
      goodbyeTimer = setTimeout(() => hangupAll(why), ms);
    };
    const finishAfterFarewell = (why: string) => {
      pendingHangup = why;
      // Audio generation finishes before telephone playback. Wait for the playback
      // buffer to drain; keep a bounded fallback if its stopped event is missing.
      scheduleHangup(audioPlaying ? 20000 : 5000, why);
    };
    const poll = setInterval(async () => {
      if (ending) return;
      const { data } = await admin.from("ai_channel_interactions").select("metadata").eq("id", inter.id).maybeSingle();
      if (!data?.metadata?.end_request) return;
      ending = true;
      setLive("ending");
      send({ type: "conversation.item.create", item: { type: "message", role: "system", content: [{ type: "input_text",
        text: "The CRM team has asked you to end this call now. Say exactly this, and nothing else: \"I'm sorry, I need to hang up now. One of our team members will be in touch with you. Goodbye.\" Then call submit_call_result and end_call." }] } });
      send({ type: "response.create" });
      scheduleHangup(20000, "end_request safety net");
    }, 2000);

    // Adam always opens 1 second after pickup, whether or not the owner speaks.
    // The timer only counts once the sideband is open; a greeting sent before that is lost.
    let greeted = false;
    let openTimer: number | undefined;
    const greetNow = (why: string) => {
      if (greeted || ending || ws.readyState !== 1) return;
      greeted = true; console.log("greeting", why);
      send({ type: "response.cancel" });
      send({ type: "response.create" });
    };
    const startedAt = Date.now();
    ws.onopen = () => {
      console.log("sideband connected", Date.now() - startedAt, "ms"); setLive("connected");
      // Greet the moment Adam's line opens — no extra wait.
      greetNow("on open");
      // Safety net: if no audio has started 4s in, ask again.
      setTimeout(() => { if (!audioPlaying && !spoke) { greeted = false; greetNow("retry 4s"); } }, 4000);
    };
    let spoke = false;
    const markGreeted = () => { greeted = true; clearTimeout(openTimer); };
    ws.onerror = (e: any) => console.error("sideband error", e?.message ?? e?.error?.message ?? "");
    ws.onclose = (e: any) => { console.log("sideband closed", e?.code ?? "", e?.reason ?? ""); clearInterval(poll); clearTimeout(openTimer); resolve(); };
    ws.onmessage = async (msg: any) => {
      let ev: any; try { ev = JSON.parse(String(msg.data)); } catch { return; }
      if (ev.type === "response.created") markGreeted();
      if (ev.type === "output_audio_buffer.started") {
        audioPlaying = true; spoke = true;
        if (pendingHangup) scheduleHangup(20000, pendingHangup);
      } else if (ev.type === "output_audio_buffer.stopped") {
        audioPlaying = false;
        if (pendingHangup) scheduleHangup(1000, pendingHangup);
      }
      if (!ending) {
        if (ev.type === "input_audio_buffer.speech_started") setLive("customer_speaking");
        else if (ev.type === "response.created") setLive("ai_speaking");
        else if (ev.type === "response.done") setLive("listening");
      }
      if (ev.type === "conversation.item.input_audio_transcription.completed" && ev.transcript) {
        push("customer", ev.transcript.trim());
      } else if (ev.type === "response.output_audio_transcript.done" && ev.transcript) {
        const said = ev.transcript.trim();
        push("ai", said);
        // Backup: if Adam's turn ends with a goodbye, close the line even if he forgets end_call.
        if (/\b(good\s?bye|bye|have a good day)\b[\s.!]*$/i.test(said)) finishAfterFarewell("adam completed farewell");
      } else if (ev.type === "response.function_call_arguments.done") {
        let output = { ok: true };
        if (ev.name === "submit_call_result") {
          try { await saveResult(admin, callId, inter, JSON.parse(ev.arguments || "{}")); }
          catch (e) { console.error("saveResult failed", e instanceof Error ? e.message : ""); output = { ok: false }; }
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: JSON.stringify(output) } });
          send({ type: "response.create" });
        } else if (ev.name === "end_call") {
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: "{\"ok\":true}" } });
          finishAfterFarewell("end_call tool");
        }
      }
    };
  });
  await save();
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
    call_summary: r.call_summary ?? null,
    do_not_contact: !!r.do_not_contact,
    raw_result: r,
  });
  await admin.from("ai_channel_interactions").update({
    summary: r.call_summary ?? null, sentiment: r.sentiment ?? null,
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
      body: r.call_summary || "AI call completed", created_by_type: "AI",
    });
  }
}
