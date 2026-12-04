export interface ReportLead {
  id: string;
  created_at: string;
  answered_at: string | null;
  assigned_to: string | null;
  status: string;
  source: string;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Seconds from arrival to first answer, for leads that have been answered. */
export function replySeconds(leads: ReportLead[]): number[] {
  return leads
    .filter((l) => l.answered_at)
    .map((l) => Math.max(0, (new Date(l.answered_at!).getTime() - new Date(l.created_at).getTime()) / 1000));
}

export interface Summary {
  leads: number;
  answered: number;
  medianReplySec: number | null;
  withinSlaPct: number | null;
  contactedPct: number | null;
  won: number;
}

/** Headline numbers for a set of leads. Within-SLA counts unanswered leads as missed. */
export function summarize(leads: ReportLead[], slaSec = 180): Summary {
  const secs = replySeconds(leads);
  const within = secs.filter((s) => s <= slaSec).length;
  const contacted = leads.filter((l) => l.status !== "New").length;
  return {
    leads: leads.length,
    answered: secs.length,
    medianReplySec: median(secs),
    withinSlaPct: leads.length ? (within / leads.length) * 100 : null,
    contactedPct: leads.length ? (contacted / leads.length) * 100 : null,
    won: leads.filter((l) => l.status === "Won").length,
  };
}

export function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return m;
}
