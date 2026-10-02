import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Runs every minute (pg_cron). Starts and finishes calls for Running campaigns.
// Compliance guardrails (calling hours, opt-outs, retries) are enforced HERE,
// not only in Adam's prompt.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FINAL = new Set(["completed", "failed", "no_answer", "canceled", "busy"]);
const HANGUP_AFTER_MS = 12 * 60 * 1000; // technical failsafe for runaway calls
const GIVE_UP_AFTER_MS = 20 * 60 * 1000; // no status ever arrived
const UAE_START_HOUR = 9;
const UAE_END_HOUR = 18;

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

function uaeHour(d = new Date()) {
  return (d.getUTCHours() + 4) % 24; // UAE is UTC+4, no daylight saving
}

function lines(obj: Record<string, unknown>, labels: Record<string, string> = {}) {
  return Object.entries(obj ?? {})
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => `- ${labels[k] ?? k.replace(/_/g, " ")}: ${v}`)
    .join("\n");
}

function buildContext(campaign: any, contact: any, crm: string | null) {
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
  ].join("\n");

  return { campaignBrief, contactInfo, guidance };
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const secret = req.headers.get("x-cron-secret") ?? "";
  const { data: ok } = await admin.rpc("verify_cron_secret", { _name: "campaign_call_cron", _secret: secret });
  if (!ok) return json({ error: "Unauthorized" }, 401);

  const summary = { finalized: 0, hungUp: 0, fallback: 0, started: 0, skipped: 0, failed: 0, completedCampaigns: 0, outsideHours: false };

  // ---------- Phase A: finish calls in progress ----------
  const { data: open } = await admin
    .from("campaign_call_attempts")
    .select("id, campaign_id, contact_id, interaction_id, call_sid, started_at")
    .eq("state", "in_progress")
    .limit(100);

  for (const a of open ?? []) {
    let inter: any = null;
    if (a.interaction_id) {
      const { data } = await admin.from("ai_channel_interactions")
        .select("status, summary, call_duration_seconds, metadata").eq("id", a.interaction_id).maybeSingle();
      inter = data;
    }
    const age = Date.now() - new Date(a.started_at).getTime();
    const done = inter && FINAL.has(inter.status);

    if (!done && age > HANGUP_AFTER_MS && age <= GIVE_UP_AFTER_MS) {
      if (await twilioHangup(a.call_sid ?? inter?.metadata?.twilio_call_sid)) summary.hungUp++;
      continue; // status webhook will finalise it next minute
    }
    if (!done && age <= GIVE_UP_AFTER_MS) continue;

    const outcome = done ? inter.status : "unknown";
    const duration = inter?.call_duration_seconds ?? null;
    await admin.from("campaign_call_attempts").update({
      state: "done",
      outcome,
      duration_seconds: duration,
      summary: inter?.summary ?? null,
      recording_url: inter?.metadata?.recording_url ?? null,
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
    summary.finalized++;
  }

  // ---------- Phase B: start new calls ----------
  const hour = uaeHour();
  if (hour < UAE_START_HOUR || hour >= UAE_END_HOUR) {
    summary.outsideHours = true;
    return json({ success: true, ...summary });
  }

  const EL_KEY = Deno.env.get("ELEVENLABS_API_KEY");
  const EL_AGENT = Deno.env.get("ELEVENLABS_AGENT_ID");
  const EL_PHONE = Deno.env.get("ELEVENLABS_PHONE_NUMBER_ID");

  const { data: campaigns } = await admin.from("call_campaigns").select("*").eq("status", "running");

  for (const camp of campaigns ?? []) {
    const { count: active } = await admin.from("campaign_call_attempts")
      .select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).eq("state", "in_progress");

    // Completed when nothing is in progress and nothing is left to try
    const { count: remaining } = await admin.from("campaign_contacts")
      .select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).in("status", ["pending", "calling"]);
    if ((active ?? 0) === 0 && (remaining ?? 0) === 0) {
      await admin.from("call_campaigns").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", camp.id);
      summary.completedCampaigns++;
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

    const retryCutoff = new Date(Date.now() - camp.retry_hours * 3600 * 1000).toISOString();
    const { data: candidates } = await admin.from("campaign_contacts")
      .select("*").eq("campaign_id", camp.id).eq("status", "pending").eq("do_not_contact", false)
      .eq("call_priority", stage)
      .lt("attempts", camp.max_attempts)
      .or(`last_attempt_at.is.null,last_attempt_at.lt.${retryCutoff}`)
      .order("attempts", { ascending: true }).order("created_at", { ascending: true }).limit(5);

    for (const contact of candidates ?? []) {
      // System-level opt-out checks (all campaigns + CRM leads)
      const { data: opt } = await admin.from("contact_opt_outs").select("id").eq("phone_normalized", contact.phone_normalized).maybeSingle();
      const tail = contact.phone_normalized.slice(-9);
      const { data: dncLead } = await admin.from("leads").select("id")
        .ilike("phone", `%${tail}`).or("do_not_call.eq.true,do_not_contact.eq.true").limit(1);
      if (opt || dncLead?.length) {
        await admin.from("campaign_contacts").update({ status: "do_not_call", do_not_contact: true }).eq("id", contact.id);
        summary.skipped++;
        continue;
      }

      // Claim atomically so the contact is never dialled twice
      const { data: claimed } = await admin.from("campaign_contacts")
        .update({ status: "calling", attempts: contact.attempts + 1, last_attempt_at: new Date().toISOString() })
        .eq("id", contact.id).eq("status", "pending").select("id");
      if (!claimed?.length) continue;

      let crm: string | null = null;
      if (contact.lead_id) {
        const { data: l } = await admin.from("leads").select("status, lead_notes, preferred_area, language").eq("id", contact.lead_id).maybeSingle();
        if (l) crm = lines(l as any);
      }
      const ctx = buildContext(camp, contact, crm);
      const to = toE164(contact.phone);

      const { data: inter } = await admin.from("ai_channel_interactions").insert({
        lead_id: contact.lead_id, channel: "voice", direction: "outbound", status: "pending", ai_model: "elevenlabs-twilio",
        metadata: { to_number: to, lead_name: contact.full_name, campaign_id: camp.id, campaign_contact_id: contact.id },
      }).select("id").single();

      const dynamic_variables = {
        lead_name: (contact.full_name ?? "").split(" ")[0] || "there",
        lead_full_name: contact.full_name ?? "",
        preferred_area: contact.property?.community ?? camp.brief?.community ?? "Dubai",
        budget: camp.brief?.budget ?? "not specified",
        lead_id: contact.lead_id ?? "",
        interaction_id: inter?.id ?? "",
        campaign_name: camp.name,
        campaign_brief: ctx.campaignBrief,
        contact_info: ctx.contactInfo,
        call_guidance: ctx.guidance,
      };

      const callEL = () => fetch("https://api.elevenlabs.io/v1/convai/twilio/outbound-call", {
        method: "POST",
        headers: { "xi-api-key": EL_KEY ?? "", "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: EL_AGENT, agent_phone_number_id: EL_PHONE, to_number: to,
          conversation_initiation_client_data: { dynamic_variables },
        }),
      });

      let errorMsg: string | null = null;
      let callData: any = null;
      try {
        if (!EL_KEY || !EL_AGENT || !EL_PHONE) throw new Error("Calling service is not configured");
        // Campaign context is sent as dynamic variables; the agent's own prompt (Master Agent Prompt) is left unchanged.
        const res = await callEL();
        const text = await res.text();
        if (!res.ok) throw new Error(`Calling service error ${res.status}: ${text.slice(0, 300)}`);
        callData = JSON.parse(text);
      } catch (e) {
        errorMsg = e instanceof Error ? e.message : "Unknown error";
      }

      if (errorMsg) {
        await admin.from("campaign_call_attempts").insert({
          campaign_id: camp.id, contact_id: contact.id, interaction_id: inter?.id ?? null,
          state: "done", outcome: "failed_to_start", error: errorMsg, ended_at: new Date().toISOString(),
        });
        if (inter?.id) await admin.from("ai_channel_interactions").update({ status: "failed", metadata: { error: errorMsg, campaign_id: camp.id, campaign_contact_id: contact.id } }).eq("id", inter.id);
        await admin.from("campaign_contacts").update({ status: "pending", last_outcome: "failed_to_start" }).eq("id", contact.id);
        // A setup error will fail every call: pause the campaign instead of burning through the list.
        await admin.from("call_campaigns").update({ status: "paused" }).eq("id", camp.id);
        summary.failed++;
        break;
      }

      if (inter?.id) {
        await admin.from("ai_channel_interactions").update({
          status: "in_progress",
          elevenlabs_conversation_id: callData.conversation_id,
          metadata: { to_number: to, lead_name: contact.full_name, campaign_id: camp.id, campaign_contact_id: contact.id,
            elevenlabs_conversation_id: callData.conversation_id, twilio_call_sid: callData.callSid },
        }).eq("id", inter.id);
      }
      await admin.from("campaign_call_attempts").insert({
        campaign_id: camp.id, contact_id: contact.id, interaction_id: inter?.id ?? null, call_sid: callData.callSid ?? null,
      });
      await admin.from("call_campaigns").update({ last_call_started_at: new Date().toISOString() }).eq("id", camp.id);
      summary.started++;
      break; // one new call per campaign per run keeps the wait between calls honest
    }
  }

  console.log("process-campaign-calls", summary);
  return json({ success: true, ...summary });
});
