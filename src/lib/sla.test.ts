import { describe, expect, it } from "vitest";
import { formatElapsed, slaState } from "@/components/crm/SlaTimer";

describe("slaState", () => {
  const since = "2026-12-04T10:00:00Z";
  const at = (s: number) => new Date(since).getTime() + s * 1000;
  it("is ok under two thirds of the target", () => expect(slaState(since, 180, at(60)).tone).toBe("ok"));
  it("warns from two thirds", () => expect(slaState(since, 180, at(130)).tone).toBe("warn"));
  it("breaches at the target", () => expect(slaState(since, 180, at(180)).tone).toBe("breach"));
});

describe("formatElapsed", () => {
  it("formats minutes, hours and days", () => {
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(3720)).toBe("1h 2m");
    expect(formatElapsed(200000)).toBe("2d");
  });
});
