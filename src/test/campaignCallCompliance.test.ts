import { describe, expect, it } from "vitest";
import {
  callingWindow,
  type CallingPolicy,
  capMessage,
  DEFAULT_CALLING_POLICY,
  effectiveDisclosure,
  internationalDigits,
  needsConsent,
  normalizePolicy,
  parseStaffNumbers,
  timeZoneForPhone,
  windowMessage,
} from "../../supabase/functions/_shared/calling-policy";
import { callDisclosureSection } from "../../supabase/functions/_shared/master-prompt";

// 2026-12-02 is a Wednesday, 2026-12-04 a Friday, 2026-12-06 a Sunday. UAE = UTC+4, no daylight saving.
const utc = (iso: string) => new Date(`${iso}Z`);
const policy = (over: Partial<CallingPolicy> = {}): CallingPolicy => ({ ...DEFAULT_CALLING_POLICY, ...over });
const UAE = "+971501234567";

describe("timeZoneForPhone", () => {
  it("maps country codes to the destination's time zone", () => {
    expect(timeZoneForPhone("+971 50 123 4567")).toBe("Asia/Dubai");
    expect(timeZoneForPhone("00966501234567")).toBe("Asia/Riyadh");
    expect(timeZoneForPhone("+44 7700 900123")).toBe("Europe/London");
    expect(timeZoneForPhone("+91 98765 43210")).toBe("Asia/Kolkata");
    expect(timeZoneForPhone("+92 300 1234567")).toBe("Asia/Karachi");
    expect(timeZoneForPhone("+7 916 123 4567")).toBe("Europe/Moscow");
    expect(timeZoneForPhone("+7 701 123 4567")).toBe("Asia/Almaty");
    expect(timeZoneForPhone("+86 138 0013 8000")).toBe("Asia/Shanghai");
    expect(timeZoneForPhone("+49 151 12345678")).toBe("Europe/Berlin");
  });
  it("treats local UAE formats as UAE and defaults unknown codes to the default zone", () => {
    expect(internationalDigits("050 123 4567")).toBe("971501234567");
    expect(timeZoneForPhone("0501234567")).toBe("Asia/Dubai");
    expect(timeZoneForPhone("+1 212 555 0100")).toBe("Asia/Dubai");
    expect(timeZoneForPhone("+1 212 555 0100", policy({ default_time_zone: "Asia/Riyadh" }))).toBe("Asia/Riyadh");
  });
  it("applies admin overrides over the built-in map, longest prefix first", () => {
    const p = policy({ time_zone_overrides: { "1": "America/New_York", "7": "Asia/Yekaterinburg", "1416": "America/Toronto" } });
    expect(timeZoneForPhone("+1 212 555 0100", p)).toBe("America/New_York");
    expect(timeZoneForPhone("+1 416 555 0100", p)).toBe("America/Toronto");
    expect(timeZoneForPhone("+7 916 123 4567", p)).toBe("Asia/Yekaterinburg");
    expect(timeZoneForPhone("+7 701 123 4567", p)).toBe("Asia/Almaty"); // longer built-in prefix still wins
  });
  it("ignores an invalid override and uses the default zone when destination zones are off", () => {
    expect(timeZoneForPhone("+44 7700 900123", policy({ time_zone_overrides: { "44": "Not/AZone" } }))).toBe("Asia/Dubai");
    expect(timeZoneForPhone("+44 7700 900123", policy({ use_destination_time_zone: false }))).toBe("Asia/Dubai");
  });
});

describe("callingWindow", () => {
  it("allows the configured window, end exclusive", () => {
    expect(callingWindow(UAE, policy(), utc("2026-12-02T05:00:00")).allowed).toBe(true); // 09:00
    expect(callingWindow(UAE, policy(), utc("2026-12-02T13:59:00")).allowed).toBe(true); // 17:59
    expect(callingWindow(UAE, policy(), utc("2026-12-02T04:59:00"))).toMatchObject({ allowed: false, reason: "outside_hours" });
    expect(callingWindow(UAE, policy(), utc("2026-12-02T14:00:00"))).toMatchObject({ allowed: false, reason: "outside_hours" });
    const later = policy({ call_window_start: "10:00:00", call_window_end: "20:30:00" });
    expect(callingWindow(UAE, later, utc("2026-12-02T05:30:00")).allowed).toBe(false); // 09:30
    expect(callingWindow(UAE, later, utc("2026-12-02T16:29:00")).allowed).toBe(true); // 20:29
  });

  it("uses the destination's clock unless destination zones are switched off", () => {
    const t = utc("2026-12-02T06:00:00"); // 10:00 Dubai, 06:00 London
    expect(callingWindow(UAE, policy(), t).allowed).toBe(true);
    expect(callingWindow("+447700900123", policy(), t)).toMatchObject({ allowed: false, reason: "outside_hours", timeZone: "Europe/London" });
    expect(callingWindow("+447700900123", policy({ use_destination_time_zone: false }), t).allowed).toBe(true);
    // Daylight saving: 16:30 UTC is 17:30 in Berlin in winter, 18:30 in summer.
    expect(callingWindow("+4915112345678", policy(), utc("2026-12-02T16:30:00")).allowed).toBe(true);
    expect(callingWindow("+4915112345678", policy(), utc("2026-07-01T16:30:00")).allowed).toBe(false);
  });

  it("only calls on allowed weekdays (local time)", () => {
    const noSunday = policy({ allowed_weekdays: [1, 2, 3, 4, 5, 6] });
    expect(callingWindow(UAE, noSunday, utc("2026-12-06T08:00:00"))).toMatchObject({ allowed: false, reason: "weekday" });
    expect(callingWindow(UAE, noSunday, utc("2026-12-02T08:00:00")).allowed).toBe(true);
  });

  it("applies blocked periods by weekday and country code", () => {
    expect(callingWindow(UAE, policy(), utc("2026-12-04T07:29:00")).allowed).toBe(true); // Fri 11:29
    expect(callingWindow(UAE, policy(), utc("2026-12-04T07:30:00"))).toMatchObject({ allowed: false, reason: "blocked_period", label: "Friday prayer" });
    expect(callingWindow(UAE, policy(), utc("2026-12-04T10:00:00")).allowed).toBe(true); // Fri 14:00
    expect(callingWindow("0501234567", policy(), utc("2026-12-04T08:00:00")).allowed).toBe(false);
    expect(callingWindow("+966501234567", policy(), utc("2026-12-04T09:00:00")).allowed).toBe(true); // KSA not listed
    const lunch = policy({ blocked_periods: [{ label: "Lunch", start: "13:00", end: "14:00" }] }); // every day, all numbers
    expect(callingWindow("+966501234567", lunch, utc("2026-12-02T10:30:00"))).toMatchObject({ allowed: false, label: "Lunch" });
    expect(callingWindow(UAE, policy({ blocked_periods: [] }), utc("2026-12-04T08:00:00")).allowed).toBe(true);
  });

  it("blocks whole dates, read in the default time zone", () => {
    const holiday = policy({ blocked_dates: ["2026-12-02"] });
    expect(callingWindow(UAE, holiday, utc("2026-12-02T08:00:00"))).toMatchObject({ allowed: false, reason: "blocked_date" });
    expect(callingWindow("+8613800138000", holiday, utc("2026-12-02T03:00:00")).allowed).toBe(false); // Dubai date 2 Dec
    expect(callingWindow(UAE, holiday, utc("2026-12-03T08:00:00")).allowed).toBe(true);
  });

  it("explains why a number is blocked", () => {
    const check = callingWindow(UAE, policy(), utc("2026-12-02T14:30:00"));
    expect(windowMessage(check)).toBe("Outside calling hours for this number (Asia/Dubai Wed 18:30)");
    expect(capMessage("cap_day", policy())).toMatch(/last 24 hours/);
    expect(capMessage("cap_week", policy({ cap_period: "calendar" }))).toMatch(/this week/);
  });
});

describe("normalizePolicy", () => {
  it("fills missing fields with defaults and keeps NULL caps as 'no limit'", () => {
    const p = normalizePolicy({ max_attempts_per_day: null, call_window_end: "17:00:00" } as Partial<CallingPolicy>);
    expect(p.max_attempts_per_day).toBeNull();
    expect(p.max_attempts_per_week).toBe(2);
    expect(p.call_window_end).toBe("17:00:00");
    expect(normalizePolicy(null)).toEqual(DEFAULT_CALLING_POLICY);
  });
});

describe("disclosure", () => {
  it("never claims recording when recording is off, and adds it when on", () => {
    expect(effectiveDisclosure(policy())).toBe(DEFAULT_CALLING_POLICY.disclosure_text);
    expect(effectiveDisclosure(policy({ recording_enabled: false }))).toBe("This is Adam, an AI assistant calling from Imperial Trust dot A E.");
    expect(effectiveDisclosure(policy({ disclosure_text: "This is Adam, an AI assistant from Imperial Trust." })))
      .toBe("This is Adam, an AI assistant from Imperial Trust. This call is recorded.");
  });
  it("puts the objection action into the prompt", () => {
    const strict = callDisclosureSection(policy());
    expect(strict).toContain(DEFAULT_CALLING_POLICY.disclosure_text);
    expect(strict).toContain("do_not_contact = true");
    expect(strict).toContain("recording_objection");
    const soft = callDisclosureSection(policy({ objection_action: "end_call_only", recording_enabled: false }));
    expect(soft).toContain("do_not_contact = false");
    expect(soft).toContain("NOT recorded");
    expect(soft).not.toContain("recording_objection");
  });
});

describe("parseStaffNumbers", () => {
  it("parses a comma-separated secret and ignores junk", () => {
    expect(parseStaffNumbers("+971 50 000 0001, 00971500000002,,abc,0500000003")).toEqual([
      "+971500000001", "+971500000002", "+971500000003",
    ]);
    expect(parseStaffNumbers(undefined)).toEqual([]);
  });
});

describe("needsConsent", () => {
  it("follows the policy's consent purposes", () => {
    expect(needsConsent({ purpose: "get_listing", consent_confirmed: false })).toBe(true);
    expect(needsConsent({ purpose: "find_property", consent_confirmed: true })).toBe(false);
    expect(needsConsent({ purpose: "offplan_inquiry" })).toBe(false);
    const p = policy({ consent_required_purposes: ["offplan_inquiry"] });
    expect(needsConsent({ purpose: "offplan_inquiry" }, p)).toBe(true);
    expect(needsConsent({ purpose: "get_listing" }, p)).toBe(false);
  });
});
