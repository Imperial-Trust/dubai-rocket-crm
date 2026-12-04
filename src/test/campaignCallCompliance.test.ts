import { describe, expect, it } from "vitest";
import {
  callingWindow,
  internationalDigits,
  needsConsent,
  parseStaffNumbers,
  timeZoneForPhone,
} from "../../supabase/functions/process-campaign-calls/compliance";

// 2026-12-02 is a Wednesday, 2026-12-04 a Friday. UAE = UTC+4, no daylight saving.
const utc = (iso: string) => new Date(`${iso}Z`);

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
    expect(timeZoneForPhone("+353 85 123 4567")).toBe("Europe/Dublin");
  });
  it("treats local UAE formats as UAE and defaults unknown codes to UAE", () => {
    expect(internationalDigits("050 123 4567")).toBe("971501234567");
    expect(timeZoneForPhone("0501234567")).toBe("Asia/Dubai");
    expect(timeZoneForPhone("+1 212 555 0100")).toBe("Asia/Dubai");
    expect(timeZoneForPhone("")).toBe("Asia/Dubai");
  });
});

describe("callingWindow", () => {
  it("allows 09:00-17:59 local time for UAE numbers", () => {
    expect(callingWindow("+971501234567", utc("2026-12-02T05:00:00")).allowed).toBe(true); // 09:00
    expect(callingWindow("+971501234567", utc("2026-12-02T13:59:00")).allowed).toBe(true); // 17:59
    expect(callingWindow("+971501234567", utc("2026-12-02T04:59:00"))).toMatchObject({ allowed: false, reason: "outside_hours" });
    expect(callingWindow("+971501234567", utc("2026-12-02T14:00:00"))).toMatchObject({ allowed: false, reason: "outside_hours" });
  });

  it("uses the destination's clock, not UAE time", () => {
    // 10:00 UAE = 06:00 London: too early in the UK, fine in Dubai.
    const t = utc("2026-12-02T06:00:00");
    expect(callingWindow("+971501234567", t).allowed).toBe(true);
    expect(callingWindow("+447700900123", t)).toMatchObject({ allowed: false, reason: "outside_hours" });
    // 17:30 UAE = 19:00 India: too late in India.
    expect(callingWindow("+919876543210", utc("2026-12-02T13:30:00")).allowed).toBe(false);
    // 08:00 UAE = 12:00 China: fine in China, not yet in the UAE.
    const morning = utc("2026-12-02T04:00:00");
    expect(callingWindow("+8613800138000", morning).allowed).toBe(true);
    expect(callingWindow("+971501234567", morning).allowed).toBe(false);
  });

  it("follows daylight saving in Europe", () => {
    // 08:30 UTC is 09:30 in Berlin in winter (UTC+1) and 10:30 in summer (UTC+2).
    expect(callingWindow("+4915112345678", utc("2026-12-02T08:30:00")).allowed).toBe(true);
    // 16:30 UTC is 17:30 in winter (ok) but 18:30 in summer (too late).
    expect(callingWindow("+4915112345678", utc("2026-12-02T16:30:00")).allowed).toBe(true);
    expect(callingWindow("+4915112345678", utc("2026-07-01T16:30:00")).allowed).toBe(false);
  });

  it("skips Friday 11:30-14:00 for UAE numbers only", () => {
    expect(callingWindow("+971501234567", utc("2026-12-04T07:29:00")).allowed).toBe(true); // Fri 11:29
    expect(callingWindow("+971501234567", utc("2026-12-04T07:30:00"))).toMatchObject({ allowed: false, reason: "friday_prayer" });
    expect(callingWindow("+971501234567", utc("2026-12-04T09:59:00"))).toMatchObject({ allowed: false, reason: "friday_prayer" });
    expect(callingWindow("+971501234567", utc("2026-12-04T10:00:00")).allowed).toBe(true); // Fri 14:00
    expect(callingWindow("0501234567", utc("2026-12-04T08:00:00")).allowed).toBe(false); // local format, Fri 12:00
    expect(callingWindow("+971501234567", utc("2026-12-02T08:00:00")).allowed).toBe(true); // Wed 12:00
    expect(callingWindow("+966501234567", utc("2026-12-04T09:00:00")).allowed).toBe(true); // KSA Fri 12:00
  });
});

describe("parseStaffNumbers", () => {
  it("parses a comma-separated secret and ignores junk", () => {
    expect(parseStaffNumbers("+971 50 000 0001, 00971500000002,,abc,0500000003")).toEqual([
      "+971500000001", "+971500000002", "+971500000003",
    ]);
  });
  it("returns no numbers when the secret is unset", () => {
    expect(parseStaffNumbers(undefined)).toEqual([]);
    expect(parseStaffNumbers("")).toEqual([]);
  });
});

describe("needsConsent", () => {
  it("gates owner cold-call purposes until consent is confirmed", () => {
    expect(needsConsent({ purpose: "get_listing", consent_confirmed: false })).toBe(true);
    expect(needsConsent({ purpose: "find_property" })).toBe(true);
    expect(needsConsent({ purpose: "find_property", consent_confirmed: true })).toBe(false);
    expect(needsConsent({ purpose: "offplan_inquiry", consent_confirmed: false })).toBe(false);
    expect(needsConsent({ purpose: "other" })).toBe(false);
  });
});
