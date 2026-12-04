/**
 * One source of truth for lead status labels and colours. Every place that shows a
 * status (pills, filters, the board) reads this map, so colours never drift.
 */
export type StatusTone = "new" | "contacted" | "qualified" | "viewing" | "negotiation" | "won" | "lost" | "dnc";

export const LEAD_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Meeting",
  "Negotiation",
  "Won",
  "Lost",
] as const;

const toneByStatus: Record<string, StatusTone> = {
  new: "new",
  "ready to call": "new",
  contacted: "contacted",
  called: "contacted",
  qualified: "qualified",
  meeting: "viewing",
  viewing: "viewing",
  offer: "viewing",
  negotiation: "negotiation",
  reservation: "negotiation",
  won: "won",
  lost: "lost",
  nurture: "lost",
  "do not contact": "dnc",
};

export function statusTone(status: string | null | undefined, opts: { doNotContact?: boolean } = {}): StatusTone {
  if (opts.doNotContact) return "dnc";
  return toneByStatus[(status ?? "").trim().toLowerCase()] ?? "lost";
}

export const toneClasses: Record<StatusTone, string> = {
  new: "text-status-new bg-status-new-bg",
  contacted: "text-status-contacted bg-status-contacted-bg",
  qualified: "text-status-qualified bg-status-qualified-bg",
  viewing: "text-status-viewing bg-status-viewing-bg",
  negotiation: "text-status-negotiation bg-status-negotiation-bg",
  won: "text-status-won bg-status-won-bg",
  lost: "text-status-lost bg-status-lost-bg",
  dnc: "text-status-dnc bg-status-dnc-bg",
};
