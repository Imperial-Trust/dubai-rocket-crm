// ingestPortalLead against a small in-memory stand-in for the Supabase client. It covers the
// query shapes ingest.ts uses, nothing more. The real database path was also run end to end
// against a local Supabase stack (see the pull request).
import { describe, expect, it, vi } from "vitest";
import { ingestPortalLead, phoneCandidates } from "../../supabase/functions/_shared/portals/ingest";
import type { PortalLead } from "../../supabase/functions/_shared/portals/types";

type Row = Record<string, any>;

function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = { leads: [], activities: [], portal_lead_events: [], integration_status: [], ...seed };
  let n = 0;
  const normalize = (p: string) => {
    const d = String(p ?? "").replace(/[^0-9]/g, "").replace(/^00/, "");
    return d ? `+${d}` : null;
  };

  function query(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let action: { kind: string; row?: Row; opts?: any } = { kind: "select" };
    let limitN = Infinity;
    let single = false;
    let maybe = false;
    const rows = () => tables[table];
    const view = (r: Row) => (table === "leads" ? { ...r, phone_normalized: normalize(r.phone) } : r);

    const run = () => {
      if (action.kind === "upsert") {
        const row = action.row!;
        const key = table === "portal_lead_events" ? ["portal", "portal_lead_id"] : ["provider"];
        const prior = rows().find((r) => key.every((k) => r[k] === row[k]));
        if (prior) {
          if (action.opts?.ignoreDuplicates) return { data: [], error: null };
          Object.assign(prior, row);
          return { data: [prior], error: null };
        }
        const inserted = { id: `id-${++n}`, ...row };
        rows().push(inserted);
        return { data: [inserted], error: null };
      }
      if (action.kind === "insert") {
        const inserted = { id: `id-${++n}`, created_at: new Date(Date.now() + n).toISOString(), ...action.row! };
        rows().push(inserted);
        return { data: single ? inserted : [inserted], error: null };
      }
      const matched = rows().filter((r) => filters.every((f) => f(view(r))));
      if (action.kind === "update") {
        matched.forEach((r) => Object.assign(r, action.row));
        return { data: null, error: null };
      }
      const out = matched.slice(0, limitN);
      if (maybe || single) return { data: out[0] ?? null, error: null };
      return { data: out, error: null };
    };

    const q: any = {
      select: () => q,
      insert: (row: Row) => ((action = { kind: "insert", row }), q),
      upsert: (row: Row, opts: any) => ((action = { kind: "upsert", row, opts }), q),
      update: (row: Row) => ((action = { kind: "update", row }), q),
      eq: (c: string, v: any) => (filters.push((r) => r[c] === v), q),
      neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), q),
      in: (c: string, vs: any[]) => (filters.push((r) => vs.includes(r[c])), q),
      is: (c: string, v: any) => (filters.push((r) => (r[c] ?? null) === v), q),
      gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), q),
      ilike: (c: string, v: string) => (filters.push((r) => String(r[c] ?? "").toLowerCase() === v.replace(/\\/g, "").toLowerCase()), q),
      order: () => q,
      limit: (k: number) => ((limitN = k), q),
      single: () => ((single = true), q),
      maybeSingle: () => ((maybe = true), q),
      then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  }
  return { tables, from: (t: string) => query(t) };
}

const enquiry = (over: Partial<PortalLead> = {}): PortalLead => ({
  portal: "bayut",
  portalLeadId: "B-1",
  name: "Test Buyer",
  phone: "+971 50 000 0001",
  email: "buyer@example.test",
  message: "Still available?",
  listingRef: "IT-S-1001",
  listingUrl: null,
  channel: null,
  ...over,
});

function deps(agent: string | null = "agent-1") {
  return { assign: vi.fn(async () => agent), notify: vi.fn(async () => {}), now: () => new Date("2026-12-04T10:00:00Z") };
}

describe("phoneCandidates", () => {
  it("matches international and UAE local forms both ways", () => {
    expect(phoneCandidates("+971 50 000 0001")).toEqual(["+971500000001", "+0500000001"]);
    expect(phoneCandidates("050 000 0001")).toEqual(["+0500000001", "+971500000001"]);
    expect(phoneCandidates(null)).toEqual([]);
  });
});

describe("ingestPortalLead", () => {
  it("creates a New lead with the portal as source, assigns it and alerts", async () => {
    const db = fakeDb();
    const d = deps();
    const out = await ingestPortalLead(db, { lead: enquiry(), via: "webhook", rawPayload: { x: 1 } }, d);

    expect(out.status).toBe("created");
    expect(db.tables.leads[0]).toMatchObject({
      full_name: "Test Buyer",
      source: "Bayut",
      source_campaign: "IT-S-1001",
      status: "New",
      assigned_to: "agent-1",
      portal: "bayut",
      portal_lead_id: "B-1",
    });
    expect(db.tables.activities[0]).toMatchObject({ type: "lead_created", title: "New enquiry on Bayut for IT-S-1001" });
    expect(db.tables.portal_lead_events[0]).toMatchObject({ status: "created", lead_id: out.leadId, raw_payload: { x: 1 } });
    expect(db.tables.integration_status[0]).toMatchObject({ provider: "bayut", ok: true });
    expect(d.notify).toHaveBeenCalledWith(db, expect.objectContaining({ id: out.leadId, assigned_to: "agent-1", source: "Bayut" }));
  });

  it("treats a redelivery as a duplicate without touching anything", async () => {
    const db = fakeDb();
    await ingestPortalLead(db, { lead: enquiry(), via: "webhook", rawPayload: {} }, deps());
    const d = deps();
    const out = await ingestPortalLead(db, { lead: enquiry(), via: "webhook", rawPayload: {} }, d);
    expect(out.status).toBe("duplicate");
    expect(db.tables.leads).toHaveLength(1);
    expect(db.tables.activities).toHaveLength(1);
    expect(d.notify).not.toHaveBeenCalled();
  });

  it("logs an open enquiry on an existing lead matched by local phone format, keeping its status", async () => {
    const db = fakeDb({ leads: [{ id: "L1", full_name: "Known", phone: "0500000001", status: "Meeting", assigned_to: "agent-9", created_at: "2026-01-01" }] });
    const d = deps();
    const out = await ingestPortalLead(db, { lead: enquiry({ portalLeadId: "B-2", listingRef: "IT-S-2002" }), via: "email", rawPayload: {} }, d);

    expect(out).toMatchObject({ status: "matched", leadId: "L1" });
    expect(db.tables.leads).toHaveLength(1);
    expect(db.tables.leads[0]).toMatchObject({ status: "Meeting", assigned_to: "agent-9", portal: "bayut", last_activity_at: "2026-12-04T10:00:00.000Z" });
    expect(db.tables.activities[0]).toMatchObject({ lead_id: "L1", type: "portal_enquiry", completed: false, title: "New enquiry on Bayut for IT-S-2002" });
    expect(d.assign).not.toHaveBeenCalled();
    expect(d.notify).toHaveBeenCalledWith(db, expect.objectContaining({ id: "L1", assigned_to: "agent-9" }));
  });

  it("logs the enquiry as already handled when the lead still waits unanswered in Inbox > New", async () => {
    const db = fakeDb({ leads: [{ id: "L3", full_name: "Known", phone: "+971500000001", status: "New", answered_at: null, assigned_to: "a", created_at: "2026-01-01" }] });
    await ingestPortalLead(db, { lead: enquiry({ portalLeadId: "B-9", listingRef: "X" }), via: "webhook", rawPayload: {} }, deps());
    expect(db.tables.activities[0]).toMatchObject({ type: "portal_enquiry", completed: true });
  });

  it("matches by email when there is no phone, and assigns an unowned lead", async () => {
    const db = fakeDb({ leads: [{ id: "L2", full_name: "Known", phone: "", email: "Buyer@Example.test", status: "Contacted", assigned_to: null, created_at: "2026-01-01" }] });
    const d = deps("agent-2");
    const out = await ingestPortalLead(db, { lead: enquiry({ phone: null }), via: "webhook", rawPayload: {} }, d);
    expect(out).toMatchObject({ status: "matched", leadId: "L2" });
    expect(db.tables.leads[0].assigned_to).toBe("agent-2");
  });

  it("skips the same enquiry arriving by webhook and by email within 15 minutes", async () => {
    const db = fakeDb();
    await ingestPortalLead(db, { lead: enquiry(), via: "webhook", rawPayload: {} }, deps());
    const d = deps();
    const out = await ingestPortalLead(db, { lead: enquiry({ portalLeadId: "email:<m1>" }), via: "email", rawPayload: {} }, d);
    expect(out.status).toBe("duplicate");
    expect(db.tables.activities).toHaveLength(1);
    expect(d.notify).not.toHaveBeenCalled();
  });

  it("retries an enquiry whose earlier attempt failed", async () => {
    const db = fakeDb({ portal_lead_events: [{ id: "E1", portal: "bayut", portal_lead_id: "B-1", status: "failed", received_at: "2026-12-04T09:00:00Z" }] });
    const out = await ingestPortalLead(db, { lead: enquiry(), via: "webhook", rawPayload: {} }, deps());
    expect(out).toMatchObject({ status: "created", eventId: "E1" });
    expect(db.tables.portal_lead_events).toHaveLength(1);
  });

  it("stores an email-only enquiry with an empty phone, tagged needs_phone, and no agent when none is active", async () => {
    const db = fakeDb();
    await ingestPortalLead(db, { lead: enquiry({ phone: null, name: null }), via: "email", rawPayload: {} }, deps(null));
    expect(db.tables.leads[0]).toMatchObject({ phone: "", tags: ["needs_phone"], full_name: "Bayut lead", assigned_to: null });
    expect(db.tables.activities[0].body).toContain("No active agent");
  });
});
