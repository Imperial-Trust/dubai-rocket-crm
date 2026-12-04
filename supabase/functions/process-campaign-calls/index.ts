import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { missingAiCallingSecrets } from "../_shared/ai-calling-openai.ts";
import { deleteTwilioRecording, recordingSidFromUrl, summarizeCall } from "../_shared/call-intel.ts";
import {
  callingWindow, type CallingPolicy, type CapResult, effectiveDisclosure, loadCallingPolicy, needsConsent, parseStaffNumbers,
} from "../_shared/calling-policy.ts";
import { withJobRun } from "../_shared/job-run.ts";

// Runs every minute (pg_cron). Starts and finishes calls for Running campaigns.
// Compliance guardrails (calling hours, opt-outs, retries) are enforced HERE,
// not only in Adam's prompt. The rules come from public.calling_policy (admin-editable, loaded once
// per run; _shared/calling-policy.ts holds the defaults used if the row can't be read):
// - calling window, weekdays, blocked periods and dates in the destination's local time
// - per-number caps across ALL campaigns and single lead calls (claim_campaign_contact reads them)
// - campaigns whose purpose is in consent_required_purposes only run with consent_confirmed
// - recording on/off, retention, delete-on-objection, staff-number bypass, disclosure wording
// TODO(compliance): no check against the UAE national Do Not Call Registry yet (no API available
// here). Numbers on the registry must be imported into contact_opt_outs until an API is wired in.
// Never log names, phone numbers or transcripts from this function.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FINAL = new Set(["completed", "failed", "no_answer", "canceled", "busy"]);
const HANGUP_AFTER_MS = 12 * 60 * 1000; // technical failsafe for runaway calls
const GIVE_UP_AFTER_MS = 20 * 60 * 1000; // no status ever arrived
const JOB_LOCK = "process-campaign-calls";
const JOB_LEASE_SECONDS = 600; // longer than an edge function can run, so a killed run can't block for long
// Speech-to-text for the recording fallback; can be changed with a secret, like the models in _shared/openai.ts.
const OPENAI_TRANSCRIBE_MODEL = Deno.env.get("OPENAI_TRANSCRIBE_MODEL") || "gpt-4o-transcribe";
// Adam puts this exact tag in submit_call_result.objections when the person objects to the recording.
const RECORDING_OBJECTION = "recording_objection";

const PURPOSE_LABEL: Record<string, string> = {
  find_property: "Find a Property — Imperial Trust is looking for a specific property for a buyer",
  get_listing: "Get a Listing — see whether the owner is interested in selling/listing with Imperial Trust",
  offplan_inquiry: "Off-Plan Inquiry — follow up on an inquiry the person submitted about an off-plan project",
  other: "Other",
};

const BRIEF_LABELS: Record<string, string> = {
  community: "Community / Project",
  property_type: "Property type",
  bedrooms: "Bedrooms",
  unit_layout: "Unit type / layout",
  requirements: "Specific requirements",
  budget: "Budget / target price",
  objective: "What we are looking for",
  project: "Project",
  developer: "Developer",
  ad_source: "Inquiry source",
  instructions: "Additional instructions",
};

function lines(obj: Record<string, unknown>, labels: Record<string, string> = {}) {
  return Object.entries(obj ?? {})
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => `- ${labels[k] ?? k.replace(/_/g, " ")}: ${v}`)
    .join("\n");
}

function buildContext(campaign: any, contact: any, crm: string | null, policy: CallingPolicy) {
  const wrap = Math.round((campaign.wrapup_seconds ?? 240) / 60);
  const purpose = campaign.purpose === "other"
    ? `Other — ${campaign.purpose_custom ?? ""}`
    : PURPOSE_LABEL[campaign.purpose] ?? campaign.purpose;
  const brief = { ...(campaign.brief ?? {}) };
  const instructions = brief.instructions;
  delete brief.instructions;

  const campaignBrief = [
    `CAMPAIGN: ${campaign.name}`,
    `WHY YOU ARE CALLING: ${purpose}`,
    lines(brief, BRIEF_LABELS),
    instructions ? `CAMPAIGN INSTRUCTIONS: ${instructions}` : "",
  ].filter(Boolean).join("\n");

  const contactInfo = [
    `Name: ${contact.full_name || "unknown"}`,
    lines(contact.property ?? {}),
    lines(contact.extra ?? {}),
    crm ? `Existing CRM information:\n${crm}` : "",
  ].filter(Boolean).join("\n");

  const guidance = [
    "This campaign is your STARTING OBJECTIVE, not a rigid script. Your Master Agent Prompt rules (identity, truthfulness, language, opportunity discovery, objection handling) always apply.",
    "If the original objective is not possible (e.g. the property was sold), keep looking naturally for any genuine real-estate opportunity: reinvesting, other properties, buying, off-plan interest, a future follow-up.",
    `Around ${wrap} minutes, evaluate the conversation. If it is repetitive, casual or going nowhere, politely bring it to a natural close. If it is productive (property details, listing, price discussion, another property, investment needs, arranging a next step), continue.`,
    "Around 9 to 9.5 minutes, strongly consider a graceful close: confirm the next step, capture key information, say a Sales Manager will follow up (e.g. on WhatsApp), and say goodbye naturally. Do not cut off abruptly.",
    "Around 10 minutes is the normal maximum. Only finish the immediate important exchange if ending would damage a real opportunity, then hand over.",
    "If the person asks not to be contacted again, apologise, confirm they will not be called again, and end the call politely.",
    `Your first turn must include this disclosure: "${effectiveDisclosure(policy)}"`,
    policy.objection_action === "end_call_only"
      ? `If the person objects to speaking with an AI${policy.recording_enabled ? " or to the recording" : ""}, apologise, say goodbye and end the call; do not set do_not_contact for that reason alone${policy.recording_enabled ? " (add \"recording_objection\" to objections if it was the recording)" : ""}.`
      : `If the person objects to speaking with an AI${policy.recording_enabled ? " or to the recording" : ""}, apologise, say you will not call again, set do_not_contact to true${policy.recording_enabled ? " (and add \"recording_objection\" to objections if it was the recording)" : ""}, and end the call.`,
  ].join("\n");

  return { campaignBrief, contactInfo, guidance };
}

// Downloads the Twilio recording (server-side) and transcribes it with OpenAI.
async function transcribeRecording(recUrl: string): Promise<string> {
  const acc = Deno.env.get("TWILIO_ACCOUNT_SID")!, tok = Deno.env.get("TWILIO_AUTH_TOKEN")!;
  const url = recUrl.endsWith(".mp3") ? recUrl : `${recUrl}.mp3`;
  const r = await fetch(url, { headers: { Authorization: "Basic " + btoa(`${acc}:${tok}`) } });
  if (!r.ok) throw new Error(`recording download ${r.status}`);
  const fd = new FormData();
  fd.append("file", new Blob([await r.arrayBuffer()], { type: "audio/mpeg" }), "call.mp3");
  fd.append("model", OPENAI_TRANSCRIBE_MODEL);
  const t = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("OPENAI_API_KEY")}` }, body: fd,
  });
  if (!t.ok) throw new Error(`transcribe ${t.status}: ${(await t.text()).slice(0, 200)}`);
  return ((await t.json()).text ?? "").trim();
}

async function twilioHangup(callSid: string) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!sid || !token || !callSid) return false;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls/${callSid}.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${sid}:${token}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: "Status=completed",
  });
  return res.ok;
}

function toE164(raw: string) {
  let d = (raw ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (d.startsWith("+")) return d;
  if (d.startsWith("05") && d.length === 10) return "+971" + d.slice(1);
  if (d.startsWith("5") && d.length === 9) return "+971" + d;
  if (d.startsWith("971")) return "+" + d;
  return "+" + d;
}

const SECONDARY_KEY = "Usable secondary numbers";
const TRIED_KEY = "Numbers tried";

async function moveToFallback(admin: any, campaignId: string, contactId: string, c: any) {
  const extra: Record<string, string> = { ...(c.extra ?? {}) };
  const queue = String(extra[SECONDARY_KEY] ?? "").split(",").map((s) => s.replace(/\D/g, "")).filter(Boolean);
  const tried = String(extra[TRIED_KEY] ?? "").split(",").map((s) => s.replace(/\D/g, "")).filter(Boolean);
  tried.push(c.phone_normalized);
  while (queue.length) {
    const next = queue.shift()!;
    if (tried.includes(next)) continue;
    const { data: opt } = await admin.from("contact_opt_outs").select("id").eq("phone_normalized", next).maybeSingle();
    if (opt) { tried.push(next); continue; }
    const { data: dup } = await admin.from("campaign_contacts").select("id")
      .eq("campaign_id", campaignId).eq("phone_normalized", next).neq("id", contactId).limit(1);
    if (dup?.length) { tried.push(next); continue; } // already its own contact in this campaign
    extra[SECONDARY_KEY] = queue.map((n) => `+${n}`).join(", ");
    extra[TRIED_KEY] = tried.map((n) => `+${n}`).join(", ");
    if (!queue.length) delete extra[SECONDARY_KEY];
    const { error } = await admin.from("campaign_contacts").update({
      phone: `+${next}`, phone_normalized: next, call_priority: 2, attempts: 0,
      status: "pending", last_outcome: "best_phone_unreachable", extra,
      last_attempt_at: new Date().toISOString(),
    }).eq("id", contactId);
    return !error;
  }
  return false;
}

type Summary = {
  finalized: number; hungUp: number; fallback: number; started: number; skipped: number; skippedCountry: number;
  failed: number; completedCampaigns: number; outsideHours: number; capped: number; consentBlocked: number;
  recordingsDeletedOnObjection: number; locked?: boolean; notConfigured?: string[];
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const secret = req.headers.get("x-cron-secret") ?? "";
  const { data: ok } = await admin.rpc("verify_cron_secret", { _name: "campaign_call_cron", _secret: secret });
  if (!ok) return json({ error: "Unauthorized" }, 401);

  return await withJobRun("process-campaign-calls", async (job) => {
    const summary: Summary = {
      finalized: 0, hungUp: 0, fallback: 0, started: 0, skipped: 0, skippedCountry: 0, failed: 0, completedCampaigns: 0,
      outsideHours: 0, capped: 0, consentBlocked: 0, recordingsDeletedOnObjection: 0,
    };

    // The job runs every minute; a slow run must never overlap the next one (double dials,
    // double summaries). Skip this run if the previous one still holds the lock.
    const { data: holder, error: lockErr } = await admin.rpc("acquire_job_lock", { _name: JOB_LOCK, _lease_seconds: JOB_LEASE_SECONDS });
    if (lockErr) {
      console.error("process-campaign-calls lock error", lockErr.message);
      return json({ success: false, error: "lock unavailable" }, 500);
    }
    if (!holder) {
      console.log("process-campaign-calls: previous run still active, skipping");
      return json({ success: true, ...summary, locked: true });
    }
    try {
      await run(admin, SUPABASE_URL, summary);
    } catch (e) {
      console.error("process-campaign-calls failed", e instanceof Error ? e.message : "unknown error");
      job.error = e instanceof Error ? e.message : "unknown error";
      return json({ success: false, ...summary }, 500);
    } finally {
      const { error } = await admin.rpc("release_job_lock", { _name: JOB_LOCK, _holder: holder });
      if (error) console.error("process-campaign-calls lock release failed (lease expires on its own)", error.message);
    }
    console.log("process-campaign-calls", summary);
    return json({ success: !summary.notConfigured, ...summary });
  }, corsHeaders);
});

async function run(admin: any, SUPABASE_URL: string, summary: Summary) {
  // Admin-editable rules, read once per run (defaults if the row is missing or unreadable).
  const { policy, fromDatabase } = await loadCallingPolicy(admin);
  if (!fromDatabase) console.error("calling_policy not readable, using built-in defaults");
  const retentionMs = policy.recording_retention_days * 86400_000;

  // ---------- Phase A: finish calls in progress ----------
  const { data: open } = await admin
    .from("campaign_call_attempts")
    .select("id, campaign_id, contact_id, interaction_id, call_sid, started_at, state")
    .in("state", ["in_progress", "finalizing"])
    .limit(100);

  for (const a of open ?? []) {
    let inter: any = null;
    if (a.interaction_id) {
      const { data } = await admin.from("ai_channel_interactions")
        .select("status, summary, call_duration_seconds, metadata, transcript_segments").eq("id", a.interaction_id).maybeSingle();
      inter = data;
    }
    const age = Date.now() - new Date(a.started_at).getTime();
    const done = inter && FINAL.has(inter.status);

    if (a.state === "in_progress") {
      if (!done && age > HANGUP_AFTER_MS && age <= GIVE_UP_AFTER_MS) {
        if (await twilioHangup(a.call_sid ?? inter?.metadata?.twilio_call_sid)) summary.hungUp++;
        continue; // status webhook will finalise it next minute
      }
      if (!done && age <= GIVE_UP_AFTER_MS) continue;
    }

    // Claim the attempt before summarising so a finished call is summarised once only.
    // A "finalizing" attempt left by a run that died is taken over after 10 minutes.
    const staleClaim = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: claimedAttempt } = await admin.from("campaign_call_attempts")
      .update({ state: "finalizing", ended_at: new Date().toISOString() })
      .eq("id", a.id)
      .or(`state.eq.in_progress,and(state.eq.finalizing,ended_at.lt.${staleClaim})`)
      .select("id");
    if (!claimedAttempt?.length) continue;

    const outcome = done ? inter.status : "unknown";
    const duration = inter?.call_duration_seconds ?? null;
    let recUrl = inter?.metadata?.recording_url ?? null;
    const recSid = inter?.metadata?.recording_sid ?? recordingSidFromUrl(recUrl);
    let recordingDeletedAt: string | null = null;
    let objected = false;

    // The person objected to the recording: delete it from Twilio now instead of keeping it for the
    // retention period (calling_policy.delete_recording_on_objection).
    if (policy.delete_recording_on_objection && recSid && a.interaction_id) {
      const { data: results } = await admin.from("ai_call_results").select("objections").eq("interaction_id", a.interaction_id);
      objected = (results ?? []).some((r: any) =>
        Array.isArray(r.objections) && r.objections.some((o: unknown) => String(o).toLowerCase().includes(RECORDING_OBJECTION)));
      if (objected) {
        try {
          if (await deleteTwilioRecording(recSid)) {
            recordingDeletedAt = new Date().toISOString();
            recUrl = null;
            summary.recordingsDeletedOnObjection++;
          }
        } catch (e) { console.error("recording delete on objection failed", e instanceof Error ? e.message : ""); }
      }
    }

    let aiSummary: any = null;
    if (inter?.transcript_segments?.length) {
      const m = inter.metadata ?? {};
      try { aiSummary = await summarizeCall(inter.transcript_segments, `Contact: ${m.lead_name ?? ""}\nCampaign brief: ${JSON.stringify(m.campaign_brief ?? {}).slice(0, 1500)}`); }
      catch (e) { console.error("summary error", e instanceof Error ? e.message : ""); }
    }
    await admin.from("campaign_call_attempts").update({
      state: "done",
      outcome,
      duration_seconds: duration,
      summary: aiSummary?.summary || inter?.summary || null,
      ai_summary: aiSummary,
      recording_url: recUrl,
      recording_sid: recSid,
      recording_deleted_at: recordingDeletedAt,
      // On an objection whose delete failed, expire now so the sweep below retries every minute.
      recording_expires_at: !recSid || recordingDeletedAt ? null
        : new Date(Date.now() + (objected ? 0 : retentionMs)).toISOString(),
      ended_at: new Date().toISOString(),
    }).eq("id", a.id);

    const { data: c } = await admin.from("campaign_contacts").select("attempts, do_not_contact, phone_normalized, extra").eq("id", a.contact_id).single();
    const { data: camp } = await admin.from("call_campaigns").select("max_attempts").eq("id", a.campaign_id).single();
    const answered = outcome === "completed" && (duration ?? 0) > 0;
    let status = "called";
    if (c?.do_not_contact) status = "do_not_call";
    else if (!answered) status = (c?.attempts ?? 0) >= (camp?.max_attempts ?? 3) ? "unreachable" : "pending";

    // Fallback: Best Phone exhausted -> move to the next secondary number in the fallback queue.
    // attempts reset, but last_attempt_at stays "now" so the normal retry spacing applies
    // (never dialled straight after a missed call). Opt-outs are re-checked at dial time.
    if (status === "unreachable" && c) {
      const switched = await moveToFallback(admin, a.campaign_id, a.contact_id, c);
      if (switched) { summary.fallback++; summary.finalized++; continue; }
    }

    await admin.from("campaign_contacts").update({
      status,
      last_outcome: answered ? "answered" : outcome,
      notes: inter?.summary ?? undefined,
    }).eq("id", a.contact_id);
    if (answered && c?.phone_normalized) {
      await admin.from("answered_numbers").upsert(
        { phone_normalized: c.phone_normalized, campaign_id: a.campaign_id, contact_id: a.contact_id },
        { onConflict: "phone_normalized", ignoreDuplicates: true });
    }
    summary.finalized++;
  }

  // ---------- Phase A2: delete expired, unsaved recordings from Twilio ----------
  const { data: expired } = await admin.from("campaign_call_attempts")
    .select("id, recording_sid").eq("recording_saved", false).is("recording_deleted_at", null)
    .not("recording_sid", "is", null).lt("recording_expires_at", new Date().toISOString()).limit(20);
  for (const r of expired ?? []) {
    try {
      if (await deleteTwilioRecording(r.recording_sid)) {
        await admin.from("campaign_call_attempts").update({ recording_deleted_at: new Date().toISOString(), recording_url: null }).eq("id", r.id);
      }
    } catch (e) { console.error("recording delete failed", e instanceof Error ? e.message : ""); }
  }

  // ---------- Phase A3: transcript from recording when the live text link failed ----------
  {
    const since = new Date(Date.now() - 2 * 86400_000).toISOString();
    const { data: needs } = await admin.from("campaign_call_attempts")
      .select("id, interaction_id, recording_url").eq("state", "done").eq("outcome", "completed")
      .not("recording_url", "is", null).is("summary", null).is("recording_deleted_at", null)
      .gt("ended_at", since).limit(2);
    for (const n of needs ?? []) {
      try {
        const text = await transcribeRecording(n.recording_url!);
        if (!text) continue;
        const { data: inter } = await admin.from("ai_channel_interactions").select("metadata, transcript").eq("id", n.interaction_id).maybeSingle();
        const m: any = inter?.metadata ?? {};
        const segs = [{ t: 0, speaker: "call", text }];
        let ai: any = null;
        try { ai = await summarizeCall(segs, `Contact: ${m.lead_name ?? ""}\nCampaign brief: ${JSON.stringify(m.campaign_brief ?? {}).slice(0, 1500)}\n(Transcript is from the call recording; speakers are not labelled. Adam is the AI agent from Imperial Trust.)`); }
        catch (e) { console.error("summary error", e instanceof Error ? e.message : ""); }
        if (!inter?.transcript) await admin.from("ai_channel_interactions").update({ transcript: text, transcript_segments: segs, summary: ai?.summary ?? null }).eq("id", n.interaction_id);
        await admin.from("campaign_call_attempts").update({ summary: ai?.summary || text.slice(0, 500), ai_summary: ai }).eq("id", n.id);
      } catch (e) { console.error("recording transcribe failed", e instanceof Error ? e.message : ""); }
    }
  }

  // ---------- Phase B: start new calls ----------
  const nowIso = new Date().toISOString();
  // Heartbeat so the UI can tell the scheduler is actually reaching this function.
  await admin.from("call_campaigns").update({ backend_checked_at: nowIso }).eq("status", "running");

  // AI Calling uses OpenAI Realtime (via Twilio -> OpenAI SIP) ONLY. No ElevenLabs fallback.
  // If anything required is missing, no call is started, running campaigns are paused and the
  // reason (setting NAMES only, never values) is shown on the campaign page.
  const missing = missingAiCallingSecrets();
  if (missing.length) {
    console.error("AI Calling not configured, missing:", missing.join(", "));
    await admin.from("call_campaigns").update({
      status: "paused",
      backend_error: `AI Calling is not set up yet. Missing settings: ${missing.join(", ")}. Campaign paused automatically — no calls were made.`,
      backend_error_at: nowIso,
    }).eq("status", "running");
    summary.notConfigured = missing;
    return;
  }

  const TW_SID = Deno.env.get("TWILIO_ACCOUNT_SID")!;
  const TW_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN")!;
  const TW_FROM = Deno.env.get("TWILIO_PHONE_NUMBER")!;

  // Staff mobiles (STAFF_FORWARD_NUMBERS secret, comma-separated) are internal test numbers:
  // they may be dialled outside calling hours and are exempt from the per-number caps.
  // Unset secret = no exemptions; every number follows the normal rules.
  // calling_policy.staff_numbers_bypass = false treats staff numbers like any other number.
  const staffNumbers = new Set(policy.staff_numbers_bypass ? parseStaffNumbers(Deno.env.get("STAFF_FORWARD_NUMBERS")) : []);
  const { data: campaigns } = await admin.from("call_campaigns").select("*").eq("status", "running");

  for (const camp of campaigns ?? []) {
    // Only OpenAI is wired for campaign calls so far. Never silently switch providers.
    if ((camp.ai_provider ?? "openai") !== "openai") {
      await admin.from("call_campaigns").update({
        status: "paused", backend_error: "ElevenLabs is selected for this campaign, but campaign calls with ElevenLabs are not switched on yet. Choose OAI in Edit to call with OpenAI.",
        backend_error_at: new Date().toISOString(),
      }).eq("id", camp.id);
      continue;
    }
    // Cold calls to property owners need confirmed consent (also enforced by a DB trigger on start).
    if (needsConsent(camp, policy)) {
      await admin.from("call_campaigns").update({
        status: "paused",
        backend_error: "This campaign calls property owners. Confirm that the contacts consented to be called before starting it. Campaign paused automatically — no calls were made.",
        backend_error_at: new Date().toISOString(),
      }).eq("id", camp.id);
      summary.consentBlocked++;
      continue;
    }
    const { count: active } = await admin.from("campaign_call_attempts")
      .select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).in("state", ["in_progress", "finalizing"]);

    // Completed when nothing is in progress and nothing is left to try
    const { count: remaining } = await admin.from("campaign_contacts")
      .select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).in("status", ["pending", "calling"]);
    if ((active ?? 0) === 0 && (remaining ?? 0) === 0) {
      await admin.from("call_campaigns").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", camp.id);
      summary.completedCampaigns++;
      continue;
    }
    // Session limit: pause once the chosen number of calls for this session has started
    if (camp.session_call_limit && (camp.session_calls_made ?? 0) >= camp.session_call_limit) {
      if ((active ?? 0) === 0) await admin.from("call_campaigns").update({ status: "paused", session_call_limit: null, session_calls_made: 0 }).eq("id", camp.id);
      continue;
    }
    if ((active ?? 0) >= Math.max(1, camp.concurrency)) continue;

    // Wait between calls: measured from the last call that started or ended
    const { data: last } = await admin.from("campaign_call_attempts")
      .select("started_at, ended_at").eq("campaign_id", camp.id).order("started_at", { ascending: false }).limit(1);
    const lastTs = last?.[0] ? Math.max(new Date(last[0].started_at).getTime(), last[0].ended_at ? new Date(last[0].ended_at).getTime() : 0) : 0;
    if (lastTs && Date.now() - lastTs < camp.wait_seconds * 1000) continue;

    // Stage 1 = contacts with a Best Phone. Stage 2 (secondary-phone-only) starts only
    // once no Stage 1 contact is still waiting or on a call (retries included).
    const { count: primaryLeft } = await admin.from("campaign_contacts")
      .select("id", { count: "exact", head: true }).eq("campaign_id", camp.id)
      .eq("call_priority", 1).in("status", ["pending", "calling"]);
    const stage = (primaryLeft ?? 0) > 0 ? 1 : 2;

    // Retry schedule: gap in hours before each subsequent attempt (day 1, day 2, day 4, then stop).
    // The per-number caps (1 per 24h, 2 per 7 days, all campaigns) are applied on top at claim time.
    const schedule: number[] = Array.isArray(camp.retry_schedule_hours) && camp.retry_schedule_hours.length
      ? camp.retry_schedule_hours : [camp.retry_hours || 24];
    const maxAttempts = Math.max(1, camp.max_attempts);

    // Queue order: everyone never called first (file order). Only once the whole first pass is
    // done do retries start — "second-day campaign" — and each retry still waits its gap
    // (24h after call 1, 48h after call 2 → day 1 / day 2 / day 4).
    // Batches are larger than one call because some numbers may be outside their local
    // calling hours or capped today.
    const BATCH = 25;
    const candidates: any[] = [];
    // Manual "Call again" requests always go first, and only those are dialled for that session.
    const { data: redials } = await admin.from("campaign_contacts")
      .select("*").eq("campaign_id", camp.id).eq("status", "pending").eq("do_not_contact", false)
      .eq("redial_requested", true).order("upload_seq", { ascending: true }).limit(BATCH);
    candidates.push(...(redials ?? []));
    if (candidates.length === 0) {
      const { data: fresh } = await admin.from("campaign_contacts")
        .select("*").eq("campaign_id", camp.id).eq("status", "pending").eq("do_not_contact", false)
        .eq("call_priority", stage).eq("attempts", 0)
        .order("upload_seq", { ascending: true }).limit(BATCH);
      candidates.push(...(fresh ?? []));
    }
    for (let a = 1; candidates.length === 0 && a < maxAttempts; a++) {
      const gap = schedule[Math.min(a - 1, schedule.length - 1)] || 24;
      const cutoff = new Date(Date.now() - gap * 3600 * 1000).toISOString();
      const { data: batch } = await admin.from("campaign_contacts")
        .select("*").eq("campaign_id", camp.id).eq("status", "pending").eq("do_not_contact", false)
        .eq("call_priority", stage).eq("attempts", a)
        .lt("last_attempt_at", cutoff)
        .order("upload_seq", { ascending: true }).limit(BATCH);
      candidates.push(...(batch ?? []));
    }

    for (const contact of candidates ?? []) {
      const to = toE164(contact.phone);
      const isStaff = staffNumbers.has(to);
      // Calling window in the destination's local time (UAE: also not during Friday prayer).
      // Outside it only staff test numbers may be dialled.
      if (!isStaff && !callingWindow(to, policy).allowed) { summary.outsideHours++; continue; }

      // System-level opt-out checks (all campaigns + CRM leads)
      const { data: opt } = await admin.from("contact_opt_outs").select("id").eq("phone_normalized", contact.phone_normalized).maybeSingle();
      // Lead match on the last 9 digits (leads.phone is free text: +971…, 05…, 00971…). This is an
      // unindexed ilike scan; leads.phone_normalized keeps the local format (05… -> +05…), so an exact
      // match on it would miss local-format leads. Switch once leads store a full E.164 number.
      const tail = contact.phone_normalized.slice(-9);
      const { data: dncLead } = await admin.from("leads").select("id")
        .ilike("phone", `%${tail}`).or("do_not_call.eq.true,do_not_contact.eq.true").limit(1);
      if (opt || dncLead?.length) {
        await admin.from("campaign_contacts").update({ status: "do_not_call", do_not_contact: true }).eq("id", contact.id);
        summary.skipped++;
        continue;
      }

      // Never call a number twice once it has answered (any campaign), unless explicitly approved.
      if (!isStaff && !contact.duplicate_approved) {
        const { data: ans } = await admin.from("answered_numbers").select("contact_id")
          .eq("phone_normalized", contact.phone_normalized).maybeSingle();
        if (ans) {
          await admin.from("campaign_contacts").update({ status: "held_duplicate", last_outcome: "already_answered" }).eq("id", contact.id);
          summary.skipped++;
          continue;
        }
      }

      // Claim atomically so the contact is never dialled twice. The same SQL call enforces the
      // per-number caps across ALL campaigns (1 call per 24h, 2 per rolling 7 days) and refuses
      // a number another campaign is dialling right now. Capped contacts stay pending.
      const { data: claim, error: claimErr } = await admin.rpc("claim_campaign_contact", {
        _contact_id: contact.id, _enforce_caps: !isStaff,
      });
      if (claimErr) { console.error("claim failed", claimErr.message); continue; }
      const result = claim as CapResult;
      if (result === "cap_day" || result === "cap_week" || result === "number_busy") { summary.capped++; continue; }
      if (result !== "claimed") continue;

      let crm: string | null = null;
      if (contact.lead_id) {
        const { data: l } = await admin.from("leads").select("status, lead_notes, preferred_area, language").eq("id", contact.lead_id).maybeSingle();
        if (l) crm = lines(l as any);
      }
      const ctx = buildContext(camp, contact, crm, policy);
      const dialled = to.replace(/\D/g, "");

      // Context is stored server-side on the interaction; the OpenAI SIP webhook reads it
      // and combines it with Adam's Master Agent Prompt when accepting the call.
      const baseMeta = {
        to_number: to, lead_name: contact.full_name, campaign_id: camp.id, campaign_contact_id: contact.id,
        provider: "openai-realtime", voice: camp.ai_voice ?? null, speaking_style: camp.speaking_style ?? "energetic",
        campaign_brief: ctx.campaignBrief, contact_info: ctx.contactInfo, call_guidance: ctx.guidance,
      };
      const { data: inter } = await admin.from("ai_channel_interactions").insert({
        lead_id: contact.lead_id, channel: "voice", direction: "outbound", status: "pending", ai_model: "openai-realtime-twilio",
        metadata: baseMeta,
      }).select("id").single();

      let errorMsg: string | null = null;
      let callData: any = null;
      try {
        if (!inter?.id) throw new Error("Could not create call record");
        // The owner joins a private conference; openai-call-status adds Adam (OpenAI SIP)
        // as soon as the owner answers. A conference lets managers listen in muted.
        // Recorded only when calling_policy.recording_enabled; Adam's disclosure follows the same setting.
        const twiml = `<Response><Dial><Conference beep="false" waitUrl="" startConferenceOnEnter="true" endConferenceOnExit="true">ai-${inter.id}</Conference></Dial></Response>`;
        const cb = `${SUPABASE_URL}/functions/v1/openai-call-status?interaction_id=${inter.id}`;
        const form = new URLSearchParams({
          To: to, From: TW_FROM, Twiml: twiml, Timeout: "30",
          StatusCallback: cb, StatusCallbackMethod: "POST",
          Record: policy.recording_enabled ? "true" : "false",
        });
        if (policy.recording_enabled) {
          form.append("RecordingStatusCallback", cb);
          form.append("RecordingStatusCallbackMethod", "POST");
        }
        form.append("StatusCallbackEvent", "initiated");
        form.append("StatusCallbackEvent", "ringing");
        form.append("StatusCallbackEvent", "answered");
        form.append("StatusCallbackEvent", "completed");
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TW_SID}/Calls.json`, {
          method: "POST",
          headers: { Authorization: "Basic " + btoa(`${TW_SID}:${TW_TOKEN}`), "Content-Type": "application/x-www-form-urlencoded" },
          body: form,
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`Twilio error ${res.status}: ${text.slice(0, 300)}`);
        callData = JSON.parse(text);
      } catch (e) {
        errorMsg = e instanceof Error ? e.message : "Unknown error";
      }

      if (errorMsg) {
        // Twilio refuses destinations it has no calling permission for (codes 21215-21219,
        // e.g. 21216 "Account not allowed to call +86…"). One refused country must not
        // pause the whole campaign: mark the contact skipped and move on to the next.
        const geoBlocked = /Twilio error 400.*\b(2121[5-9]|2122[0-4])\b|not allowed to call|not authorized to call/i.test(errorMsg);
        if (geoBlocked) {
          await admin.from("campaign_call_attempts").insert({
            campaign_id: camp.id, contact_id: contact.id, interaction_id: inter?.id ?? null, phone_normalized: dialled,
            state: "done", outcome: "skipped_country", error: errorMsg, ended_at: new Date().toISOString(),
          });
          if (inter?.id) await admin.from("ai_channel_interactions").update({ status: "failed", metadata: { ...baseMeta, error: errorMsg } }).eq("id", inter.id);
          await admin.from("campaign_contacts").update({ status: "skipped_country", last_outcome: "skipped_country" }).eq("id", contact.id);
          await admin.from("call_campaigns").update({ backend_error: null, backend_error_at: null }).eq("id", camp.id);
          summary.skippedCountry++;
          continue;
        }
        // Any other refusal of this specific number (Twilio 400: invalid/unreachable number etc.)
        // → skip this contact and keep dialing. The campaign never pauses on its own.
        const numberProblem = /Twilio error 400/i.test(errorMsg);
        if (numberProblem) {
          await admin.from("campaign_call_attempts").insert({
            campaign_id: camp.id, contact_id: contact.id, interaction_id: inter?.id ?? null, phone_normalized: dialled,
            state: "done", outcome: "could_not_dial", error: errorMsg, ended_at: new Date().toISOString(),
          });
          if (inter?.id) await admin.from("ai_channel_interactions").update({ status: "failed", metadata: { ...baseMeta, error: errorMsg } }).eq("id", inter.id);
          await admin.from("campaign_contacts").update({ status: "skipped", last_outcome: "could_not_dial" }).eq("id", contact.id);
          summary.failed++;
          continue;
        }
        // Account-wide problem (no funds, inactive account, Twilio outage): don't burn the list and
        // don't pause. Leave the contact waiting, show a warning, and retry on the next run.
        await admin.from("campaign_call_attempts").insert({
          campaign_id: camp.id, contact_id: contact.id, interaction_id: inter?.id ?? null, phone_normalized: dialled,
          state: "done", outcome: "failed_to_start", error: errorMsg, ended_at: new Date().toISOString(),
        });
        if (inter?.id) await admin.from("ai_channel_interactions").update({ status: "failed", metadata: { ...baseMeta, error: errorMsg } }).eq("id", inter.id);
        await admin.from("campaign_contacts").update({ status: "pending", last_outcome: "failed_to_start" }).eq("id", contact.id);
        await admin.from("call_campaigns").update({
          backend_error: `Calls can't start right now (still running, will keep retrying). ${errorMsg.slice(0, 300)}`,
          backend_error_at: new Date().toISOString(),
        }).eq("id", camp.id);
        summary.failed++;
        break;
      }

      await admin.from("ai_channel_interactions").update({
        status: "in_progress",
        metadata: { ...baseMeta, twilio_call_sid: callData.sid },
      }).eq("id", inter!.id);
      await admin.from("campaign_call_attempts").insert({
        campaign_id: camp.id, contact_id: contact.id, interaction_id: inter!.id, call_sid: callData.sid ?? null,
        phone_normalized: dialled,
      });
      await admin.from("call_campaigns").update({
        last_call_started_at: new Date().toISOString(), backend_error: null, backend_error_at: null,
        session_calls_made: (camp.session_calls_made ?? 0) + 1,
      }).eq("id", camp.id);
      summary.started++;
      break; // one new call per campaign per run keeps the wait between calls honest
    }
  }
}
