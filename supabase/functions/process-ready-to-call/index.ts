import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { withJobRun } from "../_shared/job-run.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const TIMEOUT_MS = 2 * 60 * 1000;
const FINAL_STATUSES = new Set(["completed", "failed", "no_answer", "canceled", "busy"]);
const BATCH = 20;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // Only the scheduler (holder of the vault secret) may run this job.
  const secret = req.headers.get("x-cron-secret") ?? "";
  const { data: ok } = await admin.rpc("verify_cron_secret", { _name: "ready_call_cron", _secret: secret });
  if (!ok) return json({ error: "Unauthorized" }, 401);

  return await withJobRun("process-ready-to-call", async () => {
    const summary = { finalized: 0, started: 0, failed: 0, skipped: 0 };

    // ---- Phase A: finalize earlier attempts (completed or older than 2 minutes)
    const { data: pending } = await admin
      .from("activities")
      .select("id, lead_id, created_at, metadata")
      .eq("type", "ai_call")
      .eq("metadata->>automation", "ready_to_call")
      .eq("metadata->>state", "pending")
      .limit(100);

    for (const act of pending ?? []) {
      const meta = (act.metadata ?? {}) as Record<string, any>;
      let interaction: any = null;
      if (meta.interaction_id) {
        const { data } = await admin
          .from("ai_channel_interactions")
          .select("id, status, summary, sentiment, call_duration_seconds, metadata")
          .eq("id", meta.interaction_id)
          .maybeSingle();
        interaction = data;
      }
      const done = interaction && FINAL_STATUSES.has(interaction.status);
      const timedOut = Date.now() - new Date(act.created_at).getTime() > TIMEOUT_MS;
      if (!done && !timedOut) continue;

      const im = (interaction?.metadata ?? {}) as Record<string, any>;
      const outcome = done ? interaction.status : "timed_out";
      const recordingUrl = im.recording_url ?? null;
      const duration = interaction?.call_duration_seconds ?? null;

      await admin.from("activities").insert({
        lead_id: act.lead_id,
        type: "ai_call",
        title: `Automated AI call finished: ${outcome.replace("_", " ")}`,
        body: [
          duration != null ? `Duration: ${duration}s` : null,
          interaction?.summary ? `Summary: ${interaction.summary}` : null,
          recordingUrl ? `Recording: ${recordingUrl}` : null,
          !done ? "No final status within 2 minutes; marked as called (timed out)." : null,
        ].filter(Boolean).join("\n") || null,
        created_by_type: "AI",
        completed: true,
        metadata: {
          automation: "ready_to_call",
          state: "result",
          outcome,
          interaction_id: meta.interaction_id ?? null,
          call_sid: meta.call_sid ?? im.twilio_call_sid ?? null,
          recording_url: recordingUrl,
          duration_seconds: duration,
          sentiment: interaction?.sentiment ?? null,
          start_activity_id: act.id,
        },
      });
      await admin.from("activities").update({ metadata: { ...meta, state: "done", outcome } }).eq("id", act.id);
      await admin
        .from("leads")
        .update({ status: "Called", ai_state: "Idle", last_activity_at: new Date().toISOString() })
        .eq("id", act.lead_id)
        .eq("status", "Ready to call");
      summary.finalized++;
    }

    // ---- Phase B: start calls for leads that are Ready to call and assigned
    const { data: leads } = await admin
      .from("leads")
      .select("id, full_name, phone, assigned_to, ai_state, do_not_call, do_not_contact")
      .eq("status", "Ready to call")
      .not("assigned_to", "is", null)
      .or("ai_state.is.null,ai_state.neq.AIEngaging")
      .limit(BATCH);

    for (const lead of leads ?? []) {
      if (lead.do_not_call || lead.do_not_contact) {
        summary.skipped++;
        continue;
      }
      // Claim the lead so it is never dialled twice
      const { data: claimed } = await admin
        .from("leads")
        .update({ ai_state: "AIEngaging" })
        .eq("id", lead.id)
        .eq("status", "Ready to call")
        .or("ai_state.is.null,ai_state.neq.AIEngaging")
        .select("id");
      if (!claimed?.length) continue;

      const { data: agent } = await admin
        .from("profiles")
        .select("id, full_name, email, phone")
        .eq("id", lead.assigned_to)
        .maybeSingle();
      const agentInfo = agent
        ? { id: agent.id, name: agent.full_name, email: agent.email, phone: agent.phone }
        : { id: lead.assigned_to };

      let result: any = null;
      let errorMsg: string | null = null;
      let blockedByPolicy = false;
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/twilio-ai-call`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify({ leadId: lead.id, to: lead.phone, name: lead.full_name, agent: agentInfo }),
        });
        result = await res.json().catch(() => ({}));
        blockedByPolicy = res.status === 409;
        if (!res.ok || !result?.success) errorMsg = result?.error ?? `HTTP ${res.status}`;
      } catch (e) {
        errorMsg = e instanceof Error ? e.message : "Unknown error";
      }

      // Calling policy said not now (outside calling hours, blocked day, per-number cap): release the
      // claim and leave the lead Ready to call so a later run dials it when allowed.
      if (blockedByPolicy) {
        await admin.from("leads").update({ ai_state: "Idle" }).eq("id", lead.id).eq("ai_state", "AIEngaging");
        summary.skipped++;
        continue;
      }

      if (errorMsg) {
        // Don't retry every 5 minutes: mark as Called with the failure logged.
        await admin.from("activities").insert({
          lead_id: lead.id,
          type: "ai_call",
          title: "Automated AI call failed to start",
          body: errorMsg,
          created_by_type: "System",
          completed: true,
          metadata: { automation: "ready_to_call", state: "result", outcome: "failed_to_start", error: errorMsg, agent: agentInfo },
        });
        await admin.from("leads").update({ status: "Called", ai_state: "Idle" }).eq("id", lead.id);
        summary.failed++;
        continue;
      }

      await admin.from("activities").insert({
        lead_id: lead.id,
        type: "ai_call",
        title: "Automated AI call started",
        body: `Calling ${lead.full_name} at ${lead.phone} for ${agentInfo.name ?? "assigned Sales Manager"}`,
        created_by_type: "System",
        completed: false,
        metadata: {
          automation: "ready_to_call",
          state: "pending",
          interaction_id: result.interactionId ?? null,
          conversation_id: result.conversationId ?? null,
          call_sid: result.callSid ?? null,
          agent: agentInfo,
        },
      });
      summary.started++;
    }

    console.log("process-ready-to-call", summary);
    return json({ success: true, ...summary });
  }, corsHeaders);
});
