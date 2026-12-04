import { describe, expect, it } from "vitest";
import { median, summarize, type ReportLead } from "./reportMath";

const lead = (createdSec: number, answeredSec: number | null, status = "Contacted"): ReportLead => ({
  id: String(createdSec),
  created_at: new Date(createdSec * 1000).toISOString(),
  answered_at: answeredSec == null ? null : new Date(answeredSec * 1000).toISOString(),
  assigned_to: null,
  status,
  source: "Meta",
});

describe("median", () => {
  it("handles odd, even and empty lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("summarize", () => {
  it("counts unanswered leads as outside the SLA", () => {
    const s = summarize([lead(0, 60), lead(0, 600), lead(0, null, "New"), lead(0, 120, "Won")]);
    expect(s.leads).toBe(4);
    expect(s.answered).toBe(3);
    expect(s.medianReplySec).toBe(120);
    expect(s.withinSlaPct).toBe(50);
    expect(s.contactedPct).toBe(75);
    expect(s.won).toBe(1);
  });
});
