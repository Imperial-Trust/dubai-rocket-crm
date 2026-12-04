// Pure helpers for _shared/job-run.ts and _shared/alert.ts (no imports, so Vitest can test them).

export type AlertSeverity = "info" | "warning" | "critical";

export interface RunOutcome {
  status: "ok" | "error";
  summary: Record<string, unknown> | null;
  error: string | null;
}

const MAX_ERROR = 2000;

/**
 * Decides how a job run is recorded. A run failed if the handler threw or answered 5xx.
 * `body` is the parsed JSON response (or null). The error text comes from, in order: the thrown
 * error, the one the handler reported on its context, the response's `error` field, the status.
 */
export function runOutcome(
  httpStatus: number,
  body: unknown,
  thrown: string | null,
  reported: string | null,
): RunOutcome {
  const summary = thrown === null && body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
  const failed = thrown !== null || httpStatus >= 500;
  if (!failed) return { status: "ok", summary, error: null };
  const fromBody = typeof summary?.error === "string" && summary.error ? summary.error : null;
  const error = (thrown ?? reported ?? fromBody ?? `HTTP ${httpStatus}`).slice(0, MAX_ERROR);
  return { status: "error", summary, error };
}

/** A failing job is critical once its last `streak` runs (this one included) all failed. */
export function failureSeverity(recentStatuses: string[], streak = 3): AlertSeverity {
  return recentStatuses.length >= streak && recentStatuses.slice(0, streak).every((s) => s === "error")
    ? "critical"
    : "warning";
}

/** Numeric Telegram chat ids only (user ids or negative group ids), de-duplicated. */
export function validChatIds(values: (string | null | undefined)[]): string[] {
  const ids = new Set<string>();
  for (const v of values) {
    const id = v?.trim();
    if (id && /^-?\d+$/.test(id)) ids.add(id);
  }
  return [...ids];
}

/** Plain-text Telegram message for an alert (no parse mode, so nothing needs escaping). */
export function alertMessage(
  a: { source: string; severity: AlertSeverity; title: string; detail?: string | null; occurrences?: number },
  link: string,
): string {
  const lines = [`[${a.severity.toUpperCase()}] ${a.source}: ${a.title}`];
  if (a.detail) lines.push(a.detail.slice(0, 500));
  if (a.occurrences && a.occurrences > 1) lines.push(`Seen ${a.occurrences} times.`);
  lines.push(`System health: ${link}`);
  return lines.join("\n");
}
