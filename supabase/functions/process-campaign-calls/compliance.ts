// Pure compliance helpers for AI Calling campaigns (no Deno or Supabase APIs, so Vitest can test them).
//
// Calling window: 09:00-18:00 in the DESTINATION's local time, worked out from the number's
// country code. UAE numbers also skip Friday 11:30-14:00 (Friday prayer).
//
// TODO(compliance): the UAE national Do Not Call Registry (TDRA DNCR) has no API wired in here.
// Before dialling UAE numbers, check them against the registry (or a regularly imported copy of it)
// and add matches to contact_opt_outs. Until then only the CRM's own opt-out lists are checked.

export const CALL_START_HOUR = 9;
export const CALL_END_HOUR = 18; // exclusive: the last call may start at 17:59 local time
export const DEFAULT_TIME_ZONE = "Asia/Dubai";

/** Most calls per phone number, across all campaigns. Enforced by claim_campaign_contact() in SQL. */
export const MAX_ATTEMPTS_PER_DAY = 1; // rolling 24 hours
export const MAX_ATTEMPTS_PER_WEEK = 2; // rolling 7 days

/** Purposes that cold-call property owners: a campaign needs consent_confirmed before it can run. */
export const CONSENT_REQUIRED_PURPOSES = new Set(["find_property", "get_listing"]);

// Country calling code -> IANA time zone, for the markets this brokerage calls most.
// Countries with several zones use the capital's (Russia -> Moscow). Unknown codes fall back to UAE time.
const PREFIX_TIME_ZONES: Record<string, string> = {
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

/** Digits of an international number ("+971 50…", "00971…", "97150…"); local UAE formats become 971…. */
export function internationalDigits(raw: string): string {
  let d = (raw ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d.slice(1).replace(/\D/g, "");
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("05") && d.length === 10) return "971" + d.slice(1);
  if (d.startsWith("5") && d.length === 9) return "971" + d;
  d = d.replace(/\D/g, "");
  return d;
}

/** IANA time zone for a phone number, from its country code (longest prefix wins). Defaults to UAE. */
export function timeZoneForPhone(raw: string): string {
  const digits = internationalDigits(raw);
  for (let len = 3; len >= 1; len--) {
    const tz = PREFIX_TIME_ZONES[digits.slice(0, len)];
    if (tz) return tz;
  }
  return DEFAULT_TIME_ZONE;
}

export function isUaeNumber(raw: string): boolean {
  return internationalDigits(raw).startsWith("971");
}

/** Weekday (0 = Sunday) and minutes since midnight in the given time zone. */
export function localClock(now: Date, timeZone: string): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { weekday, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

export type WindowCheck =
  | { allowed: true; timeZone: string }
  | { allowed: false; timeZone: string; reason: "outside_hours" | "friday_prayer" };

/** May this number be called now? 09:00-18:00 destination time; UAE numbers also not Friday 11:30-14:00. */
export function callingWindow(raw: string, now: Date = new Date()): WindowCheck {
  const timeZone = timeZoneForPhone(raw);
  const { weekday, minutes } = localClock(now, timeZone);
  if (minutes < CALL_START_HOUR * 60 || minutes >= CALL_END_HOUR * 60) {
    return { allowed: false, timeZone, reason: "outside_hours" };
  }
  if (isUaeNumber(raw) && weekday === 5 && minutes >= 11 * 60 + 30 && minutes < 14 * 60) {
    return { allowed: false, timeZone, reason: "friday_prayer" };
  }
  return { allowed: true, timeZone };
}

/** Staff numbers from a comma-separated secret (e.g. STAFF_FORWARD_NUMBERS), as E.164 strings. */
export function parseStaffNumbers(value: string | undefined | null): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => internationalDigits(s.trim()))
    .filter((d) => d.length >= 7)
    .map((d) => `+${d}`);
}

/** True when a campaign may not run because its purpose cold-calls owners and consent is not confirmed. */
export function needsConsent(campaign: { purpose?: string | null; consent_confirmed?: boolean | null }): boolean {
  return CONSENT_REQUIRED_PURPOSES.has(campaign.purpose ?? "") && campaign.consent_confirmed !== true;
}

/** Outcome of claim_campaign_contact() in SQL. */
export type ClaimResult = "claimed" | "not_pending" | "cap_day" | "cap_week" | "number_busy";
