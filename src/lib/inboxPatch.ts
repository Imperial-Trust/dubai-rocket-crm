import type { InboxItem, InboxLead, InboxScope, InboxTab } from "@/hooks/useInbox";
import type { RowChange } from "@/lib/realtimeMerge";

/** First reply to a new lead is promised within 3 minutes; replies within 15. */
export const NEW_LEAD_SLA_SEC = 180;
export const REPLY_SLA_SEC = 15 * 60;
const LEAD_KEYS: (keyof InboxLead)[] = ["id", "full_name", "phone", "email", "status", "source", "assigned_to", "do_not_contact", "preferred_area", "budget_max", "language", "created_at"];

type Row = { id: string } & Record<string, unknown>;

export type InboxTable = "leads" | "inbound_calls" | "callbacks" | "activities" | "emails" | "ai_channel_interactions";

export interface InboxChange {
  table: InboxTable;
  change: RowChange<Row>;
}

export interface InboxContext {
  tab: InboxTab;
  scope: InboxScope;
  me: string;
  /** Latest due time the tab shows (ISO): now + 24 h for "calls", end of today for "today". */
  until?: string;
}

export interface InboxPatch {
  items: InboxItem[];
  /** True when a change can't be applied from its row alone (it needs other rows): read the tab again. */
  refetch: boolean;
}

const pickLead = (row: Row): InboxLead => Object.fromEntries(LEAD_KEYS.map((k) => [k, row[k] ?? null])) as unknown as InboxLead;

const inScope = (scope: InboxScope, me: string, l?: Pick<InboxLead, "assigned_to">) =>
  scope === "team" ? true : scope === "unassigned" ? !!l && !l.assigned_to : !!l && (l.assigned_to === me || !l.assigned_to);

export function newLeadItem(l: InboxLead): InboxItem {
  return {
    key: `lead-${l.id}`,
    kind: "lead",
    at: l.created_at,
    lead: l,
    title: l.full_name,
    snippet: [l.preferred_area, l.budget_max ? `AED ${Math.round(l.budget_max).toLocaleString("en-US")}` : null].filter(Boolean).join(" · "),
    sla: { since: l.created_at, targetSec: NEW_LEAD_SLA_SEC },
    refId: l.id,
  };
}

const sortFor = (tab: InboxTab) =>
  tab === "replies" ? (a: InboxItem, b: InboxItem) => b.at.localeCompare(a.at) : (a: InboxItem, b: InboxItem) => a.at.localeCompare(b.at);

/**
 * Applies Realtime changes to the items of one Inbox tab. Rows that only need patching or
 * removing are handled here; rows that would need other rows (a lead to show a new
 * callback, say) set `refetch` so the caller reads just this tab again.
 */
export function patchInbox(items: InboxItem[], changes: InboxChange[], ctx: InboxContext): InboxPatch {
  const { tab, scope, me, until } = ctx;
  let out = items;
  let refetch = false;
  let changed = false;
  const remove = (pred: (i: InboxItem) => boolean) => {
    if (out.some(pred)) {
      out = out.filter((i) => !pred(i));
      changed = true;
    }
  };
  const upsert = (item: InboxItem) => {
    const idx = out.findIndex((i) => i.key === item.key);
    out = idx >= 0 ? out.map((i, n) => (n === idx ? item : i)) : [...out, item];
    changed = true;
  };
  const due = (at: unknown) => typeof at === "string" && (!until || at <= until);

  for (const { table, change } of changes) {
    const id = (change.new?.id ?? change.old?.id) as string | undefined;
    if (!id) continue;
    const row = change.new as Row;
    if (change.type !== "DELETE" && change.incomplete) {
      refetch = true;
      continue;
    }

    if (table === "leads") {
      if (change.type === "DELETE") {
        remove((i) => i.lead?.id === id);
        continue;
      }
      const lead = pickLead(row);
      if (tab === "new") {
        const waiting = row.status === "New" && row.answered_at == null && inScope(scope, me, lead);
        if (waiting) upsert(newLeadItem(lead));
        else remove((i) => i.key === `lead-${id}`);
        continue;
      }
      const mine = out.filter((i) => i.lead?.id === id);
      if (!mine.length) continue;
      // Assignment decides which items a scope shows: let the server decide again.
      if (scope !== "team" && mine.some((i) => i.lead!.assigned_to !== lead.assigned_to)) {
        refetch = true;
        continue;
      }
      out = out.map((i) => (i.lead?.id === id ? { ...i, lead, title: lead.full_name, ...(i.kind === "callback" ? { phone: lead.phone } : {}) } : i));
      changed = true;
      continue;
    }

    if (table === "inbound_calls") {
      if (tab !== "calls") continue;
      if (change.type === "DELETE" || row.handled) {
        remove((i) => i.key === `mc-${id}`);
        continue;
      }
      upsert({
        key: `mc-${id}`,
        kind: "missed",
        at: row.created_at as string,
        title: (row.contact_name as string) || (row.from_number as string),
        snippet: row.status as string,
        refId: id,
        phone: row.from_number as string,
      });
      continue;
    }

    if (table === "callbacks") {
      if (tab !== "calls" && tab !== "today") continue;
      const key = `cb-${id}`;
      if (change.type === "DELETE" || row.completed || !due(row.callback_time)) {
        remove((i) => i.key === key);
        continue;
      }
      const cur = out.find((i) => i.key === key);
      if (cur && cur.lead?.id === row.lead_id) upsert({ ...cur, at: row.callback_time as string, snippet: (row.notes as string) ?? undefined });
      else refetch = true;
      continue;
    }

    if (table === "activities") {
      if (tab !== "today") continue;
      const key = `task-${id}`;
      if (change.type === "DELETE" || row.type !== "task" || row.completed || !due(row.due_date)) {
        remove((i) => i.key === key);
        continue;
      }
      const cur = out.find((i) => i.key === key);
      if (cur && (cur.lead?.id ?? null) === (row.lead_id ?? null)) {
        upsert({ ...cur, at: row.due_date as string, title: cur.lead?.full_name ?? (row.title as string), snippet: (row.body as string) ?? (row.title as string) });
      } else refetch = true;
      continue;
    }

    if (table === "emails") {
      if (tab !== "replies") continue;
      const key = `mail-${id}`;
      if (change.type === "DELETE" || row.direction !== "inbound" || row.read_at != null) {
        remove((i) => i.key === key);
        continue;
      }
      const cur = out.find((i) => i.key === key);
      if (cur) upsert({ ...cur, snippet: (row.subject as string) || ((row.body_text as string) ?? "").slice(0, 120) });
      else refetch = true;
      continue;
    }

    if (table === "ai_channel_interactions") {
      if (tab !== "replies" || change.type !== "INSERT" || row.channel !== "whatsapp" || !row.lead_id) continue;
      const leadId = row.lead_id as string;
      if (row.direction !== "inbound") {
        // We replied: the conversation no longer waits for us.
        remove((i) => i.kind === "whatsapp" && i.lead?.id === leadId);
        continue;
      }
      const cur = out.find((i) => i.kind === "whatsapp" && i.lead?.id === leadId);
      if (!cur) {
        refetch = true;
        continue;
      }
      // Like the full read: one item per conversation, for its newest message.
      out = out.filter((i) => i !== cur);
      const at = row.created_at as string;
      upsert({ ...cur, key: `wa-${id}`, at, snippet: (row.transcript as string) ?? "", refId: id, sla: { since: at, targetSec: REPLY_SLA_SEC } });
    }
  }

  if (!changed) return { items, refetch };
  return { items: [...out].sort(sortFor(tab)), refetch };
}
