// Calling policy for outbound AI calls (campaigns and single lead calls).
//
// The rules live in the single-row table public.calling_policy, which admins edit in the app.
// Everything here is pure (no Deno APIs) so Vitest can test it; loadCallingPolicy() only uses the
// Supabase client it is given. DEFAULT_CALLING_POLICY mirrors the table defaults and is used when
// the row cannot be read.
//
// TODO(compliance): the UAE national Do Not Call Registry (TDRA DNCR) has no API wired in here.
// Before dialling UAE numbers, check them against the registry (or a regularly imported copy of it)
// and add matches to contact_opt_outs. Until then only the CRM's own opt-out lists are checked.

export interface BlockedPeriod {
  label?: string;
  /** 0 = Sunday … 6 = Saturday, in the number's local time. Empty or missing = every day. */
  weekdays?: number[];
  /** "HH:MM", local time; end exclusive. */
  start: string;
  end: string;
  /** Country calling codes ("971"). Empty or missing = all numbers. */
  country_codes?: string[];
}

export type CapPeriod = "rolling" | "calendar";
export type ObjectionAction = "end_and_do_not_contact" | "end_call_only";

export interface CallingPolicy {
  call_window_start: string; // "HH:MM" or "HH:MM:SS"
  call_window_end: string; // exclusive
  use_destination_time_zone: boolean;
  default_time_zone: string;
  time_zone_overrides: Record<string, string>;
  allowed_weekdays: number[];
  blocked_periods: BlockedPeriod[];
  blocked_dates: string[]; // "YYYY-MM-DD", read in default_time_zone
  max_attempts_per_day: number | null;
  max_attempts_per_week: number | null;
  cap_period: CapPeriod;
  consent_required_purposes: string[];
  recording_enabled: boolean;
  disclosure_text: string;
  objection_action: ObjectionAction;
  delete_recording_on_objection: boolean;
  recording_retention_days: number;
  staff_numbers_bypass: boolean;
}

export const DEFAULT_CALLING_POLICY: CallingPolicy = {
  call_window_start: "09:00",
  call_window_end: "18:00",
  use_destination_time_zone: true,
  default_time_zone: "Asia/Dubai",
  time_zone_overrides: {},
  allowed_weekdays: [0, 1, 2, 3, 4, 5, 6],
  blocked_periods: [{ label: "Friday prayer", weekdays: [5], start: "11:30", end: "14:00", country_codes: ["971"] }],
  blocked_dates: [],
  max_attempts_per_day: 1,
  max_attempts_per_week: 2,
  cap_period: "rolling",
  consent_required_purposes: ["find_property", "get_listing"],
  recording_enabled: true,
  disclosure_text: "This is Adam, an AI assistant calling from Imperial Trust dot A E. This call is recorded.",
  objection_action: "end_and_do_not_contact",
  delete_recording_on_objection: true,
  recording_retention_days: 4,
  staff_numbers_bypass: true,
};

// Country calling code -> IANA time zone for the markets called most. Countries with several zones
// use the capital's (Russia -> Moscow). calling_policy.time_zone_overrides is merged over this map.
export const BUILT_IN_TIME_ZONES: Record<string, string> = {
  // UAE and GCC
  "971": "Asia/Dubai",
  "966": "Asia/Riyadh",
  "965": "Asia/Kuwait",
  "974": "Asia/Qatar",
  "973": "Asia/Bahrain",
  "968": "Asia/Muscat",
  // UK, South Asia, Russia / Kazakhstan, China
  "44": "Europe/London",
  "91": "Asia/Kolkata",
  "92": "Asia/Karachi",
  "76": "Asia/Almaty", // Kazakhstan shares +7 with Russia
  "77": "Asia/Almaty",
  "7": "Europe/Moscow",
  "86": "Asia/Shanghai",
  // EU (plus Switzerland)
  "30": "Europe/Athens",
  "31": "Europe/Amsterdam",
  "32": "Europe/Brussels",
  "33": "Europe/Paris",
  "34": "Europe/Madrid",
  "36": "Europe/Budapest",
  "39": "Europe/Rome",
  "40": "Europe/Bucharest",
  "41": "Europe/Zurich",
  "43": "Europe/Vienna",
  "45": "Europe/Copenhagen",
  "46": "Europe/Stockholm",
  "48": "Europe/Warsaw",
  "49": "Europe/Berlin",
  "351": "Europe/Lisbon",
  "352": "Europe/Luxembourg",
  "353": "Europe/Dublin",
  "356": "Europe/Malta",
  "357": "Asia/Nicosia",
  "358": "Europe/Helsinki",
  "359": "Europe/Sofia",
  "370": "Europe/Vilnius",
  "371": "Europe/Riga",
  "372": "Europe/Tallinn",
  "385": "Europe/Zagreb",
  "386": "Europe/Ljubljana",
  "420": "Europe/Prague",
  "421": "Europe/Bratislava",
};

/** Normalises a calling_policy row (or a partial one) into a complete policy. */
export function normalizePolicy(row: Partial<CallingPolicy> | null | undefined): CallingPolicy {
  const p = { ...DEFAULT_CALLING_POLICY };
  if (!row) return p;
  for (const k of Object.keys(DEFAULT_CALLING_POLICY) as (keyof CallingPolicy)[]) {
    const v = row[k];
    if (v !== undefined && (v !== null || k === "max_attempts_per_day" || k === "max_attempts_per_week")) {
      (p as Record<string, unknown>)[k] = v;
    }
  }
  if (!p.time_zone_overrides || typeof p.time_zone_overrides !== "object") p.time_zone_overrides = {};
  if (!Array.isArray(p.blocked_periods)) p.blocked_periods = [];
  if (!Array.isArray(p.blocked_dates)) p.blocked_dates = [];
  if (!Array.isArray(p.allowed_weekdays)) p.allowed_weekdays = [...DEFAULT_CALLING_POLICY.allowed_weekdays];
  if (!Array.isArray(p.consent_required_purposes)) p.consent_required_purposes = [];
  return p;
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

/** Reads the policy row with a service-role client. Falls back to the defaults if it can't be read. */
export async function loadCallingPolicy(db: Db): Promise<{ policy: CallingPolicy; fromDatabase: boolean }> {
  try {
    const { data, error } = await db.from("calling_policy").select("*").eq("id", 1).maybeSingle();
    if (error || !data) return { policy: { ...DEFAULT_CALLING_POLICY }, fromDatabase: false };
    return { policy: normalizePolicy(data), fromDatabase: true };
  } catch {
    return { policy: { ...DEFAULT_CALLING_POLICY }, fromDatabase: false };
  }
}

/** Digits of an international number ("+971 50…", "00971…", "97150…"); local UAE formats become 971…. */
export function internationalDigits(raw: string): string {
  const d = (raw ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d.slice(1).replace(/\D/g, "");
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("05") && d.length === 10) return "971" + d.slice(1);
  if (d.startsWith("5") && d.length === 9) return "971" + d;
  return d.replace(/\D/g, "");
}

function validTimeZone(tz: string | undefined): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Time zone used for a number: its country's zone (overrides first), or the default zone. */
export function timeZoneForPhone(raw: string, policy: CallingPolicy = DEFAULT_CALLING_POLICY): string {
  const fallback = validTimeZone(policy.default_time_zone) ? policy.default_time_zone : "Asia/Dubai";
  if (!policy.use_destination_time_zone) return fallback;
  const digits = internationalDigits(raw);
  const map = { ...BUILT_IN_TIME_ZONES, ...(policy.time_zone_overrides ?? {}) };
  for (let len = 4; len >= 1; len--) {
    const tz = map[digits.slice(0, len)];
    if (tz && validTimeZone(tz)) return tz;
  }
  return fallback;
}

/** Weekday (0 = Sunday), minutes since midnight and the date ("YYYY-MM-DD") in a time zone. */
export function localClock(now: Date, timeZone: string): { weekday: number; minutes: number; date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const time = `${get("hour")}:${get("minute")}`;
  return {
    weekday,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time,
  };
}

/** "09:00" / "09:00:00" -> minutes since midnight. */
export function toMinutes(hhmm: string): number {
  const [h, m] = String(hhmm ?? "").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type WindowCheck =
  | { allowed: true; timeZone: string; localTime: string }
  | {
    allowed: false; timeZone: string; localTime: string;
    reason: "outside_hours" | "weekday" | "blocked_period" | "blocked_date"; label?: string;
  };

/** May this number be called now under the policy? */
export function callingWindow(raw: string, policy: CallingPolicy = DEFAULT_CALLING_POLICY, now: Date = new Date()): WindowCheck {
  const timeZone = timeZoneForPhone(raw, policy);
  const local = localClock(now, timeZone);
  const localTime = `${WEEKDAY_NAMES[local.weekday]} ${local.time}`;

  // Public holidays are read in the default (business) time zone.
  const defaultTz = validTimeZone(policy.default_time_zone) ? policy.default_time_zone : "Asia/Dubai";
  const businessDate = localClock(now, defaultTz).date;
  if ((policy.blocked_dates ?? []).some((d) => String(d).slice(0, 10) === businessDate)) {
    return { allowed: false, timeZone, localTime, reason: "blocked_date", label: businessDate };
  }
  if (!(policy.allowed_weekdays ?? []).map(Number).includes(local.weekday)) {
    return { allowed: false, timeZone, localTime, reason: "weekday" };
  }
  if (local.minutes < toMinutes(policy.call_window_start) || local.minutes >= toMinutes(policy.call_window_end)) {
    return { allowed: false, timeZone, localTime, reason: "outside_hours" };
  }
  const digits = internationalDigits(raw);
  for (const b of policy.blocked_periods ?? []) {
    const days = Array.isArray(b.weekdays) && b.weekdays.length ? b.weekdays.map(Number) : null;
    if (days && !days.includes(local.weekday)) continue;
    const codes = Array.isArray(b.country_codes) && b.country_codes.length ? b.country_codes.map(String) : null;
    if (codes && !codes.some((c) => digits.startsWith(c.replace(/\D/g, "")))) continue;
    if (local.minutes >= toMinutes(b.start) && local.minutes < toMinutes(b.end)) {
      return { allowed: false, timeZone, localTime, reason: "blocked_period", label: b.label || "Blocked period" };
    }
  }
  return { allowed: true, timeZone, localTime };
}

/** Human-readable reason, e.g. "Outside calling hours for this number (Asia/Dubai Thu 18:30)". */
export function windowMessage(check: WindowCheck): string {
  if (check.allowed) return "Within calling hours";
  const c = check as Extract<WindowCheck, { allowed: false }>;
  const where = `(${c.timeZone} ${c.localTime})`;
  switch (c.reason) {
    case "outside_hours": return `Outside calling hours for this number ${where}`;
    case "weekday": return `Calls are not allowed on this day for this number ${where}`;
    case "blocked_period": return `No calls during ${c.label} for this number ${where}`;
    case "blocked_date": return `No calls today: ${c.label} is a blocked date`;
    default: return `Not allowed to call this number now ${where}`;
  }
}

/** Result of the SQL caps check (claim_campaign_contact / claim_manual_call). */
export type CapResult = "claimed" | "not_pending" | "cap_day" | "cap_week" | "number_busy" | "invalid_number";

export function capMessage(result: CapResult, policy: CallingPolicy = DEFAULT_CALLING_POLICY): string {
  const period = policy.cap_period === "calendar";
  switch (result) {
    case "cap_day": return `This number was already called ${period ? "today" : "in the last 24 hours"} (limit ${policy.max_attempts_per_day} per day)`;
    case "cap_week": return `This number reached its limit of ${policy.max_attempts_per_week} calls ${period ? "this week" : "in the last 7 days"}`;
    case "number_busy": return "This number is already being called";
    case "not_pending": return "This contact is no longer waiting to be called";
    case "invalid_number": return "This phone number is not valid";
    case "claimed": return "OK";
    default: return "This number can't be called right now";
  }
}

/** Staff numbers from a comma-separated secret (e.g. STAFF_FORWARD_NUMBERS), as E.164 strings. */
export function parseStaffNumbers(value: string | undefined | null): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => internationalDigits(s.trim()))
    .filter((d) => d.length >= 7)
    .map((d) => `+${d}`);
}

/** True when a campaign may not run: its purpose needs confirmed consent and consent is not confirmed. */
export function needsConsent(
  campaign: { purpose?: string | null; consent_confirmed?: boolean | null },
  policy: CallingPolicy = DEFAULT_CALLING_POLICY,
): boolean {
  return (policy.consent_required_purposes ?? []).includes(campaign.purpose ?? "") && campaign.consent_confirmed !== true;
}

/**
 * The disclosure Adam must say in his first turn. With recording off, sentences about recording are
 * removed so the call is never described as recorded; with recording on, a recording notice is added
 * if the admin's text leaves it out.
 */
export function effectiveDisclosure(policy: CallingPolicy = DEFAULT_CALLING_POLICY): string {
  const text = (policy.disclosure_text || DEFAULT_CALLING_POLICY.disclosure_text).trim();
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (!policy.recording_enabled) {
    const kept = sentences.filter((s) => !/\brecord/i.test(s));
    return kept.join(" ") || "This is Adam, an AI assistant calling from Imperial Trust dot A E.";
  }
  return /\brecord/i.test(text) ? text : `${text}${/[.!?]$/.test(text) ? "" : "."} This call is recorded.`;
}
