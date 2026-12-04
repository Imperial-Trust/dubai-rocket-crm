import { describe, expect, it } from "vitest";
import { planTotal, schedule } from "./paymentPlan";

describe("payment plan", () => {
  it("adds up the parts", () => {
    expect(planTotal({ booking: 10, construction: 50, handover: 40 })).toBe(100);
  });
  it("schedules a 60/40 plan with the DLD fee", () => {
    const s = schedule(1_750_000, { booking: 10, construction: 50, handover: 40, post_handover: 0 });
    expect(s.booking).toBe(175_000);
    expect(s.dld).toBe(70_000);
    expect(s.construction).toBe(875_000);
    expect(s.handover).toBe(700_000);
    expect(s.beforeKeys).toBe(1_120_000);
    expect(s.total).toBe(1_820_000);
  });
});
