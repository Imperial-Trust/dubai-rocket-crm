import { describe, expect, it } from "vitest";
import { newLeadItem, patchInbox, type InboxChange, type InboxTable } from "@/lib/inboxPatch";
import type { InboxItem, InboxLead } from "@/hooks/useInbox";

const ME = "me";
const lead = (over: Partial<InboxLead> = {}): InboxLead => ({
  id: "L1", full_name: "Sara", phone: "+971500000001", email: null, status: "New", source: "Website",
  assigned_to: null, do_not_contact: false, preferred_area: "Marina", budget_max: 2000000, language: "en",
  created_at: "2026-12-04T09:00:00Z", ...over,
});
const ch = (table: InboxTable, type: "INSERT" | "UPDATE" | "DELETE", row: Record<string, unknown>, incomplete = false): InboxChange => ({
  table,
  change: type === "DELETE" ? { type, new: {}, old: { id: row.id as string }, incomplete } : { type, new: row as never, old: { id: row.id as string }, incomplete },
});

describe("patchInbox: new leads tab", () => {
  const ctx = { tab: "new" as const, scope: "mine" as const, me: ME };

  it("adds a new unanswered lead in scope, sorted oldest first", () => {
    const items = [newLeadItem(lead({ id: "L0", created_at: "2026-12-04T10:00:00Z" }))];
    const out = patchInbox(items, [ch("leads", "INSERT", { ...lead(), answered_at: null })], ctx);
    expect(out.items.map((i) => i.key)).toEqual(["lead-L1", "lead-L0"]);
    expect(out.refetch).toBe(false);
  });

  it("drops a lead once answered, claimed by someone else, or deleted", () => {
    const items = [newLeadItem(lead())];
    expect(patchInbox(items, [ch("leads", "UPDATE", { ...lead(), answered_at: "2026-12-04T09:01:00Z" })], ctx).items).toEqual([]);
    expect(patchInbox(items, [ch("leads", "UPDATE", { ...lead({ assigned_to: "other" }), answered_at: null })], ctx).items).toEqual([]);
    expect(patchInbox(items, [ch("leads", "DELETE", { id: "L1" })], ctx).items).toEqual([]);
  });

  it("keeps the same list when nothing on screen changes", () => {
    const items = [newLeadItem(lead())];
    const out = patchInbox(items, [ch("leads", "UPDATE", { ...lead({ id: "X", status: "Contacted" }), answered_at: null })], ctx);
    expect(out.items).toBe(items);
  });

  it("asks for a read when Realtime truncated the row", () => {
    expect(patchInbox([], [ch("leads", "UPDATE", { id: "L1" }, true)], ctx).refetch).toBe(true);
  });
});

describe("patchInbox: other tabs", () => {
  const cb: InboxItem = { key: "cb-C1", kind: "callback", at: "2026-12-04T12:00:00Z", lead: lead({ assigned_to: ME }), title: "Sara", refId: "C1", phone: "+971500000001" };
  const missed: InboxItem = { key: "mc-M1", kind: "missed", at: "2026-12-04T08:00:00Z", title: "+97150", snippet: "missed", refId: "M1", phone: "+97150" };
  const calls = { tab: "calls" as const, scope: "mine" as const, me: ME, until: "2026-12-05T12:00:00Z" };

  it("removes done callbacks and handled calls, and patches times", () => {
    expect(patchInbox([cb, missed], [ch("callbacks", "UPDATE", { id: "C1", lead_id: "L1", completed: true, callback_time: cb.at })], calls).items).toEqual([missed]);
    expect(patchInbox([cb, missed], [ch("inbound_calls", "UPDATE", { id: "M1", handled: true })], calls).items).toEqual([cb]);
    const moved = patchInbox([cb], [ch("callbacks", "UPDATE", { id: "C1", lead_id: "L1", completed: false, callback_time: "2026-12-04T07:00:00Z", notes: "later" })], calls);
    expect(moved.items[0]).toMatchObject({ at: "2026-12-04T07:00:00Z", snippet: "later" });
    // Moved beyond what the tab shows.
    expect(patchInbox([cb], [ch("callbacks", "UPDATE", { id: "C1", lead_id: "L1", completed: false, callback_time: "2026-12-09T07:00:00Z" })], calls).items).toEqual([]);
  });

  it("adds a missed call directly but reads the tab again for a new callback", () => {
    const out = patchInbox([cb], [ch("inbound_calls", "INSERT", { id: "M2", handled: false, created_at: "2026-12-04T13:00:00Z", from_number: "+97155", contact_name: null, status: "missed" })], calls);
    expect(out.items.map((i) => i.key)).toEqual(["cb-C1", "mc-M2"]);
    expect(patchInbox([], [ch("callbacks", "INSERT", { id: "C2", lead_id: "L1", completed: false, callback_time: "2026-12-04T15:00:00Z" })], calls).refetch).toBe(true);
  });

  it("renames items when the lead changes, and reads again when it is reassigned", () => {
    const renamed = patchInbox([cb], [ch("leads", "UPDATE", { ...lead({ assigned_to: ME, full_name: "Sara K" }) })], calls);
    expect(renamed.items[0]).toMatchObject({ title: "Sara K" });
    expect(patchInbox([cb], [ch("leads", "UPDATE", { ...lead({ assigned_to: "other" }) })], calls).refetch).toBe(true);
  });

  it("ignores tables the tab doesn't show", () => {
    const items = [cb];
    expect(patchInbox(items, [ch("emails", "UPDATE", { id: "E1", direction: "inbound", read_at: null })], calls)).toEqual({ items, refetch: false });
  });

  it("replies: a reply from us clears the conversation, a new message moves it", () => {
    const wa: InboxItem = { key: "wa-W1", kind: "whatsapp", at: "2026-12-04T09:00:00Z", lead: lead(), title: "Sara", snippet: "hi", sla: { since: "2026-12-04T09:00:00Z", targetSec: 900 }, refId: "W1" };
    const mail: InboxItem = { key: "mail-E1", kind: "email", at: "2026-12-04T08:00:00Z", title: "x", refId: "E1" };
    const ctx = { tab: "replies" as const, scope: "team" as const, me: ME };
    const base = { channel: "whatsapp", lead_id: "L1" };
    expect(patchInbox([wa, mail], [ch("ai_channel_interactions", "INSERT", { ...base, id: "W2", direction: "outbound", created_at: "2026-12-04T09:05:00Z" })], ctx).items).toEqual([mail]);
    const moved = patchInbox([wa, mail], [ch("ai_channel_interactions", "INSERT", { ...base, id: "W3", direction: "inbound", transcript: "still there?", created_at: "2026-12-04T09:10:00Z" })], ctx);
    expect(moved.items.map((i) => i.key)).toEqual(["wa-W3", "mail-E1"]);
    expect(moved.items[0]).toMatchObject({ snippet: "still there?", refId: "W3" });
    expect(patchInbox([wa, mail], [ch("emails", "UPDATE", { id: "E1", direction: "inbound", read_at: "2026-12-04T09:00:00Z" })], ctx).items).toEqual([wa]);
  });

  it("today: drops completed tasks and reads again for new ones", () => {
    const task: InboxItem = { key: "task-T1", kind: "task", at: "2026-12-04T10:00:00Z", title: "Call back", snippet: "Call back", refId: "T1" };
    const ctx = { tab: "today" as const, scope: "team" as const, me: ME, until: "2026-12-04T19:59:59Z" };
    expect(patchInbox([task], [ch("activities", "UPDATE", { id: "T1", type: "task", completed: true, due_date: task.at, lead_id: null })], ctx).items).toEqual([]);
    expect(patchInbox([task], [ch("activities", "INSERT", { id: "T2", type: "task", completed: false, due_date: "2026-12-04T11:00:00Z", lead_id: null })], ctx).refetch).toBe(true);
    expect(patchInbox([task], [ch("activities", "INSERT", { id: "N1", type: "note", completed: false, due_date: null })], ctx)).toEqual({ items: [task], refetch: false });
  });
});
