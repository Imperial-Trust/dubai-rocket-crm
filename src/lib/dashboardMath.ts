import { LEAD_STATUSES } from "@/lib/status";

/** Dubai is UTC+4 all year (no daylight saving), so day and month edges are fixed offsets. */
const DUBAI_OFFSET_MS = 4 * 3600_000;
const DAY_MS = 86400_000;

/** Midnight today in Dubai, as a UTC instant. */
export function dubaiDayStart(now = new Date()): Date {
  const local = now.getTime() + DUBAI_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - DUBAI_OFFSET_MS);
}

/** Midnight on the 1st of this month in Dubai, as a UTC instant. */
export function dubaiMonthStart(now = new Date()): Date {
  const local = new Date(now.getTime() + DUBAI_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - DUBAI_OFFSET_MS);
}

export interface DashboardDeal {
  stage: string;
  value_aed: number | null;
  stage_changed_at: string;
  owner_id: string | null;
}

export interface PipelineSummary {
  openCount: number;
  openValue: number;
  wonCount: number;
  wonValue: number;
}

/** Open pipeline (every stage but won and lost) and deals won since `since`. */
export function pipeline(deals: DashboardDeal[], since: Date): PipelineSummary {
  const out: PipelineSummary = { openCount: 0, openValue: 0, wonCount: 0, wonValue: 0 };
  for (const d of deals) {
    if (d.stage === "won") {
      if (new Date(d.stage_changed_at) >= since) {
        out.wonCount += 1;
        out.wonValue += d.value_aed ?? 0;
      }
    } else if (d.stage !== "lost") {
      out.openCount += 1;
      out.openValue += d.value_aed ?? 0;
    }
  }
  return out;
}

/** Leads per status in the standard order; statuses outside the list are counted as "Other". */
export function stageCounts(leads: Array<{ status: string }>): Array<{ status: string; n: number }> {
  const known = new Map<string, number>(LEAD_STATUSES.map((s) => [s, 0]));
  let other = 0;
  for (const l of leads) {
    if (known.has(l.status)) known.set(l.status, known.get(l.status)! + 1);
    else other += 1;
  }
  const rows = [...known].map(([status, n]) => ({ status, n }));
  return other ? [...rows, { status: "Other", n: other }] : rows;
}
