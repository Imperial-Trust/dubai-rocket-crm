import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useVisibleInterval } from "@/hooks/useVisibleInterval";
import { useRealtimeTable } from "@/hooks/useRealtimeTable";
import { NEW_LEAD_SLA_SEC, REPLY_SLA_SEC, newLeadItem, patchInbox, type InboxTable } from "@/lib/inboxPatch";
import type { RowChange } from "@/lib/realtimeMerge";

export type InboxTab = "new" | "replies" | "calls" | "today";
export type InboxScope = "mine" | "unassigned" | "team";
/** "portal": a new enquiry from a property portal on a lead we already have. */
export type InboxKind = "lead" | "whatsapp" | "email" | "portal" | "missed" | "callback" | "task";

export interface InboxLead {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: string;
  source: string;
  assigned_to: string | null;
  do_not_contact: boolean | null;
  preferred_area: string | null;
  budget_max: number | null;
  language: string | null;
  created_at: string;
}

export interface InboxItem {
  key: string;
  kind: InboxKind;
  at: string;
  lead?: InboxLead;
  title: string;
  snippet?: string;
  /** Start time and target in seconds for the response clock. */
  sla?: { since: string; targetSec: number };
  /** Row id in its own table, for "mark done". */
  refId: string;
  phone?: string;
}

/** Same columns as LEAD_KEYS in inboxPatch. */
const LEAD_COLS = "id, full_name, phone, email, status, source, assigned_to, do_not_contact, preferred_area, budget_max, language, created_at";
export { NEW_LEAD_SLA_SEC, REPLY_SLA_SEC };

function endOfTodayDubai() {
  const now = new Date();
  const dubai = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Dubai" }));
  const offset = dubai.getTime() - now.getTime();
  const end = new Date(dubai);
  end.setHours(23, 59, 59, 999);
  return new Date(end.getTime() - offset).toISOString();
}

async function leadsById(ids: string[]) {
  if (!ids.length) return new Map<string, InboxLead>();
  const { data, error } = await supabase.from("leads").select(LEAD_COLS).in("id", ids);
  if (error) throw error;
  return new Map((data as InboxLead[]).map((l) => [l.id, l]));
}

async function load(tab: InboxTab, scope: InboxScope, me: string): Promise<InboxItem[]> {
  const inScope = (l?: InboxLead) =>
    scope === "team" ? true : scope === "unassigned" ? !!l && !l.assigned_to : !!l && (l.assigned_to === me || !l.assigned_to);

  if (tab === "new") {
    let q = supabase.from("leads").select(LEAD_COLS).eq("status", "New").is("answered_at", null).order("created_at", { ascending: true }).limit(200);
    if (scope === "mine") q = q.or(`assigned_to.is.null,assigned_to.eq.${me}`);
    if (scope === "unassigned") q = q.is("assigned_to", null);
    const { data, error } = await q;
    if (error) throw error;
    return (data as InboxLead[]).map(newLeadItem);
  }

  if (tab === "replies") {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const [wa, mail, portal] = await Promise.all([
      supabase
        .from("ai_channel_interactions")
        .select("id, lead_id, direction, transcript, created_at")
        .eq("channel", "whatsapp")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("emails")
        .select("id, lead_id, subject, body_text, from_name, from_address, created_at")
        .eq("direction", "inbound")
        .is("read_at", null)
        .order("created_at", { ascending: false })
        .limit(100),
      // Re-enquiries from portals (ingest.ts logs them as open portal_enquiry activities).
      supabase
        .from("activities")
        .select("id, lead_id, title, body, created_at")
        .eq("type", "portal_enquiry")
        .eq("completed", false)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (wa.error) throw wa.error;
    if (mail.error) throw mail.error;
    if (portal.error) throw portal.error;
    // A WhatsApp conversation waits for us when its newest message came from the lead.
    const newest = new Map<string, (typeof wa.data)[number]>();
    for (const m of wa.data ?? []) if (m.lead_id && !newest.has(m.lead_id)) newest.set(m.lead_id, m);
    const waiting = [...newest.values()].filter((m) => m.direction === "inbound");
    const leadIds = [
      ...new Set([
        ...waiting.map((m) => m.lead_id!),
        ...((mail.data ?? []).map((m) => m.lead_id).filter(Boolean) as string[]),
        ...((portal.data ?? []).map((a) => a.lead_id).filter(Boolean) as string[]),
      ]),
    ];
    const leads = await leadsById(leadIds);
    const items: InboxItem[] = [];
    for (const m of waiting) {
      const lead = leads.get(m.lead_id!);
      if (!lead || !inScope(lead)) continue;
      items.push({ key: `wa-${m.id}`, kind: "whatsapp", at: m.created_at, lead, title: lead.full_name, snippet: m.transcript ?? "", sla: { since: m.created_at, targetSec: REPLY_SLA_SEC }, refId: m.id });
    }
    for (const a of portal.data ?? []) {
      const lead = a.lead_id ? leads.get(a.lead_id) : undefined;
      if (!lead || !inScope(lead)) continue;
      // A portal enquiry is a fresh buying signal: same 3-minute promise as a new lead.
      items.push({ key: `portal-${a.id}`, kind: "portal", at: a.created_at, lead, title: lead.full_name, snippet: a.title, sla: { since: a.created_at, targetSec: NEW_LEAD_SLA_SEC }, refId: a.id });
    }
    for (const m of mail.data ?? []) {
      const lead = m.lead_id ? leads.get(m.lead_id) : undefined;
      if (scope !== "team" && lead && !inScope(lead)) continue;
      items.push({
        key: `mail-${m.id}`,
        kind: "email",
        at: m.created_at,
        lead,
        title: lead?.full_name ?? m.from_name ?? m.from_address,
        snippet: m.subject || (m.body_text ?? "").slice(0, 120),
        sla: { since: m.created_at, targetSec: REPLY_SLA_SEC },
        refId: m.id,
      });
    }
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }

  if (tab === "calls") {
    const soon = new Date(Date.now() + 24 * 3600000).toISOString();
    const [cbs, missed] = await Promise.all([
      supabase.from("callbacks").select("id, lead_id, callback_time, notes, created_by").eq("completed", false).lte("callback_time", soon).order("callback_time").limit(100),
      supabase.from("inbound_calls").select("id, from_number, contact_name, created_at, status").eq("handled", false).order("created_at", { ascending: false }).limit(50),
    ]);
    if (cbs.error) throw cbs.error;
    if (missed.error) throw missed.error;
    const leads = await leadsById([...new Set((cbs.data ?? []).map((c) => c.lead_id))]);
    const items: InboxItem[] = [];
    for (const c of cbs.data ?? []) {
      const lead = leads.get(c.lead_id);
      if (!lead || (scope !== "team" && !inScope(lead) && c.created_by !== me)) continue;
      items.push({ key: `cb-${c.id}`, kind: "callback", at: c.callback_time, lead, title: lead.full_name, snippet: c.notes ?? undefined, refId: c.id, phone: lead.phone });
    }
    for (const m of missed.data ?? []) {
      items.push({ key: `mc-${m.id}`, kind: "missed", at: m.created_at, title: m.contact_name || m.from_number, snippet: m.status, refId: m.id, phone: m.from_number });
    }
    return items.sort((a, b) => a.at.localeCompare(b.at));
  }

  // today
  const end = endOfTodayDubai();
  const [tasks, cbs] = await Promise.all([
    supabase.from("activities").select("id, lead_id, title, body, due_date, created_by").eq("type", "task").eq("completed", false).not("due_date", "is", null).lte("due_date", end).order("due_date").limit(200),
    supabase.from("callbacks").select("id, lead_id, callback_time, notes, created_by").eq("completed", false).lte("callback_time", end).order("callback_time").limit(200),
  ]);
  if (tasks.error) throw tasks.error;
  if (cbs.error) throw cbs.error;
  const leads = await leadsById([...new Set([...(tasks.data ?? []).map((x) => x.lead_id), ...(cbs.data ?? []).map((x) => x.lead_id)].filter(Boolean) as string[])]);
  const mineOrScope = (lead: InboxLead | undefined, createdBy: string | null) =>
    scope === "team" || createdBy === me || (lead ? lead.assigned_to === me : false);
  const items: InboxItem[] = [];
  for (const x of tasks.data ?? []) {
    const lead = x.lead_id ? leads.get(x.lead_id) : undefined;
    if (!mineOrScope(lead, x.created_by)) continue;
    items.push({ key: `task-${x.id}`, kind: "task", at: x.due_date!, lead, title: lead?.full_name ?? x.title, snippet: x.body ?? x.title, refId: x.id });
  }
  for (const c of cbs.data ?? []) {
    const lead = leads.get(c.lead_id);
    if (!mineOrScope(lead, c.created_by)) continue;
    items.push({ key: `cb-${c.id}`, kind: "callback", at: c.callback_time, lead, title: lead?.full_name ?? "", snippet: c.notes ?? undefined, refId: c.id, phone: lead?.phone });
  }
  return items.sort((a, b) => a.at.localeCompare(b.at));
}

/** Which tables can change the items of each tab. */
const TAB_TABLES: Record<InboxTab, InboxTable[]> = {
  new: ["leads"],
  replies: ["leads", "emails", "ai_channel_interactions"],
  calls: ["leads", "inbound_calls", "callbacks"],
  today: ["leads", "activities", "callbacks"],
};

/**
 * Items for one Inbox tab. Realtime changes are patched into the list (a row that needs
 * other rows to show reads just this tab again); a slow reload every 120 s while visible
 * covers events Realtime dropped.
 */
export function useInbox(tab: InboxTab, scope: InboxScope) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const queryKey = useMemo(() => ["inbox", tab, scope, user?.id], [tab, scope, user?.id]);
  const query = useQuery({
    queryKey,
    enabled: !!user,
    queryFn: () => load(tab, scope, user!.id),
  });

  // Several changes in a row (a bulk update, say) lead to one read.
  const timers = useRef<{ tab?: ReturnType<typeof setTimeout>; counts?: ReturnType<typeof setTimeout> }>({});
  useEffect(() => {
    const t = timers.current;
    return () => {
      clearTimeout(t.tab);
      clearTimeout(t.counts);
    };
  }, []);
  const refetchTab = useCallback(() => {
    clearTimeout(timers.current.tab);
    timers.current.tab = setTimeout(() => void qc.invalidateQueries({ queryKey, exact: true }), 500);
  }, [qc, queryKey]);
  const refreshCounts = useCallback(() => {
    clearTimeout(timers.current.counts);
    timers.current.counts = setTimeout(() => {
      void qc.invalidateQueries({ queryKey: ["inbox", "counts"] });
      void qc.invalidateQueries({ queryKey: ["inbox-count"] });
    }, 3000);
  }, [qc]);

  const apply = (table: InboxTable) => (changes: RowChange<{ id: string } & Record<string, unknown>>[]) => {
    if (!user) return;
    const until = tab === "calls" ? new Date(Date.now() + 24 * 3600000).toISOString() : tab === "today" ? endOfTodayDubai() : undefined;
    const current = qc.getQueryData<InboxItem[]>(queryKey);
    if (!current) return refetchTab();
    const { items, refetch } = patchInbox(current, changes.map((change) => ({ table, change })), { tab, scope, me: user.id, until });
    if (items !== current) qc.setQueryData(queryKey, items);
    if (refetch) refetchTab();
    refreshCounts();
  };
  const on = (table: InboxTable) => !!user && TAB_TABLES[tab].includes(table);
  const resync = () => {
    refetchTab();
    refreshCounts();
  };

  useRealtimeTable({ table: "leads", enabled: on("leads"), onChanges: apply("leads"), onResync: resync });
  useRealtimeTable({ table: "emails", enabled: on("emails"), onChanges: apply("emails"), onResync: resync });
  useRealtimeTable({ table: "ai_channel_interactions", event: "INSERT", filter: "channel=eq.whatsapp", enabled: on("ai_channel_interactions"), onChanges: apply("ai_channel_interactions"), onResync: resync });
  useRealtimeTable({ table: "inbound_calls", enabled: on("inbound_calls"), onChanges: apply("inbound_calls"), onResync: resync });
  useRealtimeTable({ table: "callbacks", enabled: on("callbacks"), onChanges: apply("callbacks"), onResync: resync });
  useRealtimeTable({ table: "activities", filter: "type=eq.task", enabled: on("activities"), onChanges: apply("activities"), onResync: resync });

  useVisibleInterval(() => void query.refetch(), user ? 120_000 : null);
  return query;
}

/** Counts for the tab badges. */
export function useInboxTabCounts(scope: InboxScope) {
  const tabs: InboxTab[] = ["new", "replies", "calls", "today"];
  const { user } = useAuth();
  return useQuery({
    queryKey: ["inbox", "counts", scope, user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const entries = await Promise.all(tabs.map(async (t) => [t, (await load(t, scope, user!.id)).length] as const));
      return Object.fromEntries(entries) as Record<InboxTab, number>;
    },
  });
}
