import { describe, expect, it } from "vitest";
import { dubaiDayStart, dubaiMonthStart, pipeline, stageCounts } from "./dashboardMath";

describe("Dubai day and month edges", () => {
  it("starts the day at 00:00 Dubai (20:00 UTC the day before)", () => {
    expect(dubaiDayStart(new Date("2026-12-04T10:00:00Z")).toISOString()).toBe("2026-12-03T20:00:00.000Z");
    // 21:00 UTC is already the next day in Dubai.
    expect(dubaiDayStart(new Date("2026-12-04T21:00:00Z")).toISOString()).toBe("2026-12-04T20:00:00.000Z");
  });
  it("starts the month on the 1st in Dubai", () => {
    expect(dubaiMonthStart(new Date("2026-12-04T10:00:00Z")).toISOString()).toBe("2026-11-30T20:00:00.000Z");
    // 31 Dec 21:00 UTC is 1 Jan in Dubai.
    expect(dubaiMonthStart(new Date("2026-12-31T21:00:00Z")).toISOString()).toBe("2026-12-31T20:00:00.000Z");
  });
});

describe("pipeline", () => {
  const since = new Date("2026-12-01T00:00:00Z");
  it("sums open deals and deals won since the date", () => {
    const s = pipeline(
      [
        { stage: "viewing", value_aed: 1_000_000, stage_changed_at: "2026-11-01T00:00:00Z", owner_id: null },
        { stage: "offer", value_aed: null, stage_changed_at: "2026-11-01T00:00:00Z", owner_id: null },
        { stage: "won", value_aed: 2_000_000, stage_changed_at: "2026-12-02T00:00:00Z", owner_id: null },
        { stage: "won", value_aed: 9_000_000, stage_changed_at: "2026-11-20T00:00:00Z", owner_id: null },
        { stage: "lost", value_aed: 5_000_000, stage_changed_at: "2026-12-02T00:00:00Z", owner_id: null },
      ],
      since,
    );
    expect(s).toEqual({ openCount: 2, openValue: 1_000_000, wonCount: 1, wonValue: 2_000_000 });
  });
});

describe("stageCounts", () => {
  it("keeps the standard order and groups unknown statuses", () => {
    const rows = stageCounts([{ status: "New" }, { status: "New" }, { status: "Won" }, { status: "Nurture" }]);
    expect(rows[0]).toEqual({ status: "New", n: 2 });
    expect(rows.find((r) => r.status === "Won")?.n).toBe(1);
    expect(rows.at(-1)).toEqual({ status: "Other", n: 1 });
  });
});
