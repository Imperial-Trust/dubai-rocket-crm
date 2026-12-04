import { describe, expect, it } from "vitest";
import { changedFields, describeValue, disclosureWarnings, validatePolicy } from "./callingPolicy";

describe("changedFields", () => {
  it("compares times as HH:MM and finds changed fields", () => {
    const a = { call_window_start: "09:00:00", call_window_end: "18:00:00", recording_enabled: true, allowed_weekdays: [0, 1] };
    const b = { call_window_start: "09:00", call_window_end: "17:00", recording_enabled: true, allowed_weekdays: [0, 1, 2] };
    expect(changedFields(a, b)).toEqual(["call_window_end", "allowed_weekdays"]);
  });
});

describe("changedFields with jsonb", () => {
  it("ignores key order and HH:MM:SS inside blocked periods", () => {
    const db = { blocked_periods: [{ end: "14:00", start: "11:30", label: "Friday prayer", weekdays: [5], country_codes: ["971"] }] };
    const form = { blocked_periods: [{ label: "Friday prayer", weekdays: [5], start: "11:30", end: "14:00", country_codes: ["971"] }] };
    expect(changedFields(db, form)).toEqual([]);
  });
});

describe("describeValue", () => {
  it("shortens values for the history list", () => {
    expect(describeValue(true)).toBe("on");
    expect(describeValue("18:00:00")).toBe("18:00");
    expect(describeValue([{ label: "Friday prayer" }])).toBe("Friday prayer");
    expect(describeValue(null)).toBe("—");
    expect(describeValue({ "44": "Europe/London" })).toBe("44→Europe/London");
  });
});

describe("disclosureWarnings", () => {
  it("wants the AI mentioned", () => {
    expect(disclosureWarnings("Hello, this call is recorded.", true)).toEqual(["no_ai"]);
  });
  it("flags recording mentioned while recording is off", () => {
    expect(disclosureWarnings("This is an AI assistant. The call is recorded.", false)).toEqual(["mentions_recording_while_off"]);
  });
  it("flags recording on but not mentioned", () => {
    expect(disclosureWarnings("Hi, I'm an AI assistant.", true)).toEqual(["recording_not_mentioned"]);
  });
  it("accepts Arabic wording", () => {
    expect(disclosureWarnings("مرحباً، أنا مساعد يعمل بالذكاء الاصطناعي وهذه المكالمة قيد التسجيل.", true)).toEqual([]);
  });
});

describe("validatePolicy", () => {
  const ok = {
    call_window_start: "09:00",
    call_window_end: "18:00",
    allowed_weekdays: [1],
    max_attempts_per_day: 1,
    max_attempts_per_week: 2,
    recording_retention_days: 90,
    blocked_periods: [{ start: "11:30", end: "14:00", country_codes: ["971"] }],
    time_zone_overrides: { "44": "Europe/London" },
  };
  it("passes a sensible policy", () => expect(validatePolicy(ok)).toEqual([]));
  it("catches reversed hours, empty days and weekly below daily", () => {
    expect(validatePolicy({ ...ok, call_window_end: "08:00", allowed_weekdays: [], max_attempts_per_week: 0 })).toEqual(["callWindowOrder", "noWeekdays", "perWeek", "weekBelowDay"]);
  });
  it("checks country codes", () => {
    expect(validatePolicy({ ...ok, time_zone_overrides: { "+44": "Europe/London" } })).toEqual(["countryCode"]);
  });
});
