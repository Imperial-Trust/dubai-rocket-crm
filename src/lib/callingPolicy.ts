/** Pure helpers for Settings > Calling policy (tested in callingPolicy.test.ts). */

export const POLICY_FIELDS = [
  "call_window_start",
  "call_window_end",
  "use_destination_time_zone",
  "default_time_zone",
  "time_zone_overrides",
  "allowed_weekdays",
  "blocked_periods",
  "blocked_dates",
  "max_attempts_per_day",
  "max_attempts_per_week",
  "cap_period",
  "consent_required_purposes",
  "recording_enabled",
  "disclosure_text",
  "objection_action",
  "delete_recording_on_objection",
  "recording_retention_days",
  "staff_numbers_bypass",
] as const;
export type PolicyField = (typeof POLICY_FIELDS)[number];

/** Comparable form of a value: times as HH:MM, object keys sorted (jsonb reorders them), empty values dropped. */
function canonical(v: unknown): unknown {
  if (typeof v === "string" && /^\d{2}:\d{2}(:\d{2})?$/.test(v)) return v.slice(0, 5);
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => [k, canonical((v as Record<string, unknown>)[k])]),
    );
  }
  return v ?? null;
}
const norm = (v: unknown): string => JSON.stringify(canonical(v));

/** Fields whose value differs between two policy rows (times compared as HH:MM). */
export function changedFields(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined): PolicyField[] {
  if (!before || !after) return [];
  return POLICY_FIELDS.filter((f) => norm(before[f]) !== norm(after[f]));
}

/** Short text for a value in the change history. */
export function describeValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "on" : "off";
  if (typeof v === "string") return /^\d{2}:\d{2}:\d{2}$/.test(v) ? v.slice(0, 5) : v.length > 60 ? `${v.slice(0, 57)}…` : v;
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === "object" ? (x as { label?: string }).label ?? "…" : String(x))).join(", ") : "none";
  if (typeof v === "object") {
    const entries = Object.entries(v as Record<string, unknown>);
    return entries.length ? entries.map(([k, x]) => `${k}→${String(x)}`).join(", ") : "none";
  }
  return String(v);
}

const AI_WORDS = /\b(ai|a\.i\.|artificial intelligence|virtual assistant|automated|bot)\b|الذكاء الاصطناعي|ذكاء اصطناعي|مساعد افتراضي|آلي/i;
const RECORDING_WORDS = /\brecord(ed|ing|s)?\b|تسجيل|مسجل/i;

export type DisclosureWarning = "no_ai" | "mentions_recording_while_off" | "recording_not_mentioned";

/** Problems with the disclosure the AI reads at the start of a call. */
export function disclosureWarnings(text: string, recordingEnabled: boolean): DisclosureWarning[] {
  const w: DisclosureWarning[] = [];
  if (!AI_WORDS.test(text)) w.push("no_ai");
  if (!recordingEnabled && RECORDING_WORDS.test(text)) w.push("mentions_recording_while_off");
  if (recordingEnabled && !RECORDING_WORDS.test(text)) w.push("recording_not_mentioned");
  return w;
}

export const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Quick checks before saving; the database has the final say. */
export function validatePolicy(p: {
  call_window_start: string;
  call_window_end: string;
  allowed_weekdays: number[];
  max_attempts_per_day: number | null;
  max_attempts_per_week: number | null;
  recording_retention_days: number;
  blocked_periods: { start: string; end: string; country_codes?: string[] }[];
  time_zone_overrides: Record<string, string>;
}): string[] {
  const e: string[] = [];
  const s = p.call_window_start.slice(0, 5);
  const en = p.call_window_end.slice(0, 5);
  if (!isTime(s) || !isTime(en)) e.push("callWindowFormat");
  else if (en <= s) e.push("callWindowOrder");
  if (!p.allowed_weekdays.length) e.push("noWeekdays");
  if (p.max_attempts_per_day != null && (p.max_attempts_per_day < 1 || p.max_attempts_per_day > 50)) e.push("perDay");
  if (p.max_attempts_per_week != null && (p.max_attempts_per_week < 1 || p.max_attempts_per_week > 50)) e.push("perWeek");
  if (p.max_attempts_per_day != null && p.max_attempts_per_week != null && p.max_attempts_per_week < p.max_attempts_per_day) e.push("weekBelowDay");
  if (!Number.isInteger(p.recording_retention_days) || p.recording_retention_days < 0 || p.recording_retention_days > 365) e.push("retention");
  if (p.blocked_periods.some((b) => !isTime(b.start) || !isTime(b.end) || b.end <= b.start)) e.push("blockedPeriod");
  if (p.blocked_periods.some((b) => (b.country_codes ?? []).some((c) => !/^\d{1,4}$/.test(c)))) e.push("countryCode");
  if (Object.keys(p.time_zone_overrides).some((c) => !/^\d{1,4}$/.test(c))) e.push("countryCode");
  return [...new Set(e)];
}
