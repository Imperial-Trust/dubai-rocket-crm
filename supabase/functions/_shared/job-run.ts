// Records every run of a scheduled job in public.job_runs and raises an alert when it fails.
// Wrap a function's work (after its auth guard) in withJobRun; the response is passed through
// unchanged, except that an uncaught error becomes a 500 with { error } instead of crashing.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { raiseAlert } from "./alert.ts";
import { failureSeverity, runOutcome } from "./job-run-result.ts";

export interface JobRunContext {
  /** Set this when the handler handles a failure itself, to store the reason with the run. */
  error?: string;
}

export async function withJobRun(
  jobName: string,
  handler: (ctx: JobRunContext) => Promise<Response>,
  corsHeaders: Record<string, string> = {},
): Promise<Response> {
  const started = new Date();
  const ctx: JobRunContext = {};
  let response: Response;
  let thrown: string | null = null;
  try {
    response = await handler(ctx);
  } catch (e) {
    thrown = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
    console.error(`${jobName} failed`, thrown);
    response = new Response(JSON.stringify({ error: thrown }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    await recordRun(jobName, started, response, thrown, ctx.error ?? null);
  } catch (e) {
    console.error(`${jobName}: could not record job run`, e instanceof Error ? e.message : "unknown error");
  }
  return response;
}

async function recordRun(
  jobName: string,
  started: Date,
  response: Response,
  thrown: string | null,
  reported: string | null,
): Promise<void> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return;
  const admin = createClient(url, key);

  let body: unknown = null;
  if ((response.headers.get("Content-Type") ?? "").includes("application/json")) {
    body = await response.clone().json().catch(() => null);
  }
  const outcome = runOutcome(response.status, body, thrown, reported);
  const finished = new Date();
  const { error } = await admin.from("job_runs").insert({
    job: jobName,
    started_at: started.toISOString(),
    finished_at: finished.toISOString(),
    status: outcome.status,
    duration_ms: finished.getTime() - started.getTime(),
    summary: outcome.summary,
    error: outcome.error,
  });
  if (error) console.error(`${jobName}: could not record job run`, error.message);
  if (outcome.status === "ok") return;

  const { data: recent } = await admin
    .from("job_runs")
    .select("status")
    .eq("job", jobName)
    .order("started_at", { ascending: false })
    .limit(3);
  await raiseAlert(admin, {
    source: jobName,
    severity: failureSeverity((recent ?? []).map((r: { status: string }) => r.status)),
    title: "Job run failed",
    detail: outcome.error,
  });
}
