import WsClient from "npm:ws@8.18.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildInstructions, getOpenAIKey, OPENAI_REALTIME_MODEL, OPENAI_REALTIME_VOICE, submitCallResultTool,
} from "../_shared/openai-realtime.ts";
import { OPENAI_REALTIME_VOICES, styleInstruction } from "../_shared/voice-providers.ts";
import { endCallTool, verifyOpenAIWebhook } from "../_shared/ai-calling-openai.ts";
import { deriveFirstName } from "../_shared/first-name.ts";
import { lookupRecentSales, lookupRecentSalesTool } from "../_shared/dld-lookup.ts";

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
  const instructions = buildInstructions({
    owner: { name: m.lead_name ?? null, first_name: deriveFirstName(m.lead_name), phone: m.to_number ?? null },
    extra: {
      campaign_brief: m.campaign_brief ?? null,
      contact_info: m.contact_info ?? null,
      call_guidance: m.call_guidance ?? null,
    },
  }) + `\n\n### SPEAKING STYLE\n${styleInstruction(m.speaking_style)}` + `\n\n### REQUIRED CALL CLOSING
For an engaged seller who is open to an offer, before closing ask: "Just to confirm, would you like us to get back to you with an offer by reaching out on WhatsApp or via a call from one of our managers?"
STOP and wait for their answer. Do not answer on their behalf or end the call while waiting. If they already clearly gave their preference, do not ask again. Record their actual preference in next_action and call_summary when calling submit_call_result. Do not invent an offer or promise WhatsApp delivery if it is not configured; the team must confirm availability.
Then say: "Thank you [first name] for taking the time to answer my call today, have a good day!" Use only owner.first_name from verified context; omit the name if null. Speak the full farewell aloud, then call end_call. Never call end_call before speaking the farewell.
If they decline further contact or clearly ask to end, do not ask the follow-up question; respect their request, then still say the exact farewell sentence above, submit the result and end the call.
MANDATORY: Every call you end must finish with that exact farewell sentence spoken aloud, as your last words, before end_call. Never end silently. The CRM-requested emergency ending overrides this normal closing sequence.`;

  const accept = await fetch(`${OA}/${callId}/accept`, {
    method: "POST", headers: auth,
    body: JSON.stringify({
      type: "realtime",
      model: OPENAI_REALTIME_MODEL,
      instructions,
      audio: {
        input: { transcription: { model: "gpt-4o-transcribe" } },
        output: { voice: OPENAI_REALTIME_VOICES.includes(m.voice) ? m.voice : OPENAI_REALTIME_VOICE },
      },
      tools: [submitCallResultTool, endCallTool, lookupRecentSalesTool],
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

  // Never let a sideband failure crash the webhook (a crash makes OpenAI retry and drop the call).
  EdgeRuntime.waitUntil(Promise.resolve().then(() => runSideband(admin, key, callId, inter))
    .catch((e) => console.error("sideband failed", String(e?.message ?? e))));
  return new Response("accepted", { status: 200 });
});

async function runSideband(admin: any, key: string, callId: string, inter: any) {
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
    // Prefer Deno's native WebSocket (supports an Authorization header in Deno 2);
    // fall back to the `ws` package. Server-side only; the key never reaches a browser.
    const url = `wss://api.openai.com/v1/realtime?call_id=${callId}`;
    let ws: any;
    try {
      ws = new (WebSocket as any)(url, { headers: { Authorization: `Bearer ${key}` } });
    } catch (e) {
      console.error("native sideband ctor failed, using ws", String((e as any)?.message ?? e));
      ws = new WsClient(url, { headers: { Authorization: `Bearer ${key}` } });
    }
    const send = (o: unknown) => ws.readyState === 1 && ws.send(JSON.stringify(o));

    let liveState = "";
    const setLive = (st: string) => {
      if (st === liveState) return;
      liveState = st;
      admin.from("ai_channel_interactions").select("metadata").eq("id", inter.id).maybeSingle().then(({ data }: any) => {
        admin.from("ai_channel_interactions").update({ metadata: { ...(data?.metadata ?? {}), live_state: st, live_state_at: new Date().toISOString() } }).eq("id", inter.id);
      });
    };
    // Watch for an "End Gracefully" request from the CRM.
    let ending = false;
    let goodbyeTimer: number | undefined;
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
    // Mandatory farewell: Adam must always say this line before the line closes
    // (except the CRM emergency "end now" request, which has its own wording).
    const firstName = deriveFirstName(inter.metadata?.lead_name);
    const farewellLine = firstName
      ? `Thank you ${firstName} for taking the time to answer my call today, have a good day!`
      : "Thank you for taking the time to answer my call today, have a good day!";
    const isFarewell = (s: string) => /taking the time to answer my call/i.test(s);
    let farewellSpoken = false;
    let farewellQueued = false;   // waiting for the current response to finish
    let farewellRequested = false;
    let responseActive = false;
    const speakFarewell = () => {
      farewellQueued = false;
      farewellRequested = true;
      pendingHangup = "mandatory farewell";
      send({ type: "response.create", response: {
        instructions: `Say exactly this sentence aloud, warmly, and nothing else: "${farewellLine}"`,
        tool_choice: "none",
      } });
      scheduleHangup(25000, "mandatory farewell safety net");
    };
    const requireFarewellThenHangup = (why: string) => {
      if (ending || farewellSpoken) return finishAfterFarewell(why);
      if (farewellRequested || farewellQueued) return;
      if (goodbyeTimer) clearTimeout(goodbyeTimer);
      pendingHangup = undefined;
      if (responseActive) farewellQueued = true; else speakFarewell();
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

    ws.onopen = () => { console.log("sideband connected"); setLive("connected"); send({ type: "response.create" }); }; // Adam opens the call
    ws.onerror = (e: any) => console.error("sideband error", e?.message ?? e?.error?.message ?? "");
    ws.onclose = (e: any) => { console.log("sideband closed", e?.code ?? "", e?.reason ?? ""); clearInterval(poll); resolve(); };
    ws.onmessage = async (msg: any) => {
      let ev: any; try { ev = JSON.parse(String(msg.data)); } catch { return; }
      if (ev.type === "output_audio_buffer.started") {
        audioPlaying = true;
        if (pendingHangup) scheduleHangup(20000, pendingHangup);
      } else if (ev.type === "output_audio_buffer.stopped") {
        audioPlaying = false;
        if (pendingHangup) scheduleHangup(1000, pendingHangup);
      }
      if (ev.type === "response.created") responseActive = true;
      else if (ev.type === "response.done") {
        responseActive = false;
        if (farewellQueued) speakFarewell();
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
        if (isFarewell(said)) { farewellSpoken = true; finishAfterFarewell("adam completed farewell"); }
        // Backup: if Adam says goodbye without the required farewell, make him say it, then close.
        else if (/\b(good\s?bye|bye|have a good day)\b[\s.!]*$/i.test(said)) requireFarewellThenHangup("adam said goodbye");
      } else if (ev.type === "response.function_call_arguments.done") {
        let output = { ok: true };
        if (ev.name === "submit_call_result") {
          try { await saveResult(admin, callId, inter, JSON.parse(ev.arguments || "{}")); }
          catch (e) { console.error("saveResult failed", e instanceof Error ? e.message : ""); output = { ok: false }; }
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: JSON.stringify(output) } });
          send({ type: "response.create" });
        } else if (ev.name === "lookup_recent_sales") {
          let args = {}; try { args = JSON.parse(ev.arguments || "{}"); } catch { /* ignore */ }
          const res = await lookupRecentSales(args, admin);
          console.log("dld lookup", JSON.stringify({ args, result: res.result, n: (res as any).sample_size ?? (res as any).matches }));
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: JSON.stringify(res) } });
          send({ type: "response.create" });
        } else if (ev.name === "end_call") {
          send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: ev.call_id, output: "{\"ok\":true}" } });
          requireFarewellThenHangup("end_call tool");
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
