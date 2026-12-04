// Webhook adapter tests. The payloads are SYNTHETIC: no portal publishes its lead webhook
// format. When a real payload is captured (portal_lead_events.raw_payload), add it here.
import { describe, expect, it } from "vitest";
import { mapPortalPayload } from "../../supabase/functions/_shared/portals/adapters";

const map = (portal: "property_finder" | "bayut" | "dubizzle", payload: unknown, format: string | null = null) =>
  mapPortalPayload(portal, payload, JSON.stringify(payload), format);

describe("generic JSON adapter", () => {
  it("maps the documented generic fields", async () => {
    const res = await map("bayut", {
      portal_lead_id: "B-1",
      name: "Test Buyer",
      phone: "+971 50 000 0001",
      email: "Buyer@Example.TEST",
      message: "Is this available?",
      listing_reference: "IT-S-1001",
      listing_url: "https://www.bayut.com/property/details-0000.html",
      channel: "WhatsApp",
    });
    expect(res).toEqual({
      kind: "lead",
      lead: {
        portal: "bayut",
        portalLeadId: "B-1",
        name: "Test Buyer",
        phone: "+971 50 000 0001",
        email: "buyer@example.test",
        message: "Is this available?",
        listingRef: "IT-S-1001",
        listingUrl: "https://www.bayut.com/property/details-0000.html",
        channel: "whatsapp",
      },
    });
  });

  it("accepts camelCase keys, first and last names, and fields one level down", async () => {
    const res = await map("dubizzle", {
      lead: { leadId: 42, firstName: "Test", lastName: "Buyer", phoneNumber: "0500000002" },
      listing: { id: "listing-9", reference: "DZ-77" },
      customer: { id: "customer-5" },
    });
    expect(res.kind).toBe("lead");
    if (res.kind !== "lead") return;
    expect(res.lead).toMatchObject({ portalLeadId: "42", name: "Test Buyer", phone: "0500000002", listingRef: "DZ-77", email: null });
  });

  it("never takes a customer's or listing's id as the enquiry id", async () => {
    const res = await map("bayut", { customer: { id: "C-1", phone: "+971500000003" }, listing: { id: "L-1" } });
    if (res.kind !== "lead") throw new Error("expected a lead");
    expect(res.lead.portalLeadId).toMatch(/^body:[0-9a-f]{32}$/);
  });

  it("derives a stable id from the body when there is none", async () => {
    const payload = { name: "A", phone: "+971500000004" };
    const a = await map("bayut", payload);
    const b = await map("bayut", payload);
    if (a.kind !== "lead" || b.kind !== "lead") throw new Error("expected leads");
    expect(a.lead.portalLeadId).toBe(b.lead.portalLeadId);
  });

  it("ignores payloads without a phone or email", async () => {
    expect(await map("bayut", { name: "No contact", phone: "123" })).toEqual({ kind: "ignored", reason: "no_phone_or_email" });
    expect(await map("bayut", [1, 2])).toEqual({ kind: "ignored", reason: "payload_not_an_object" });
  });
});

describe("Property Finder adapter", () => {
  it("maps a lead creation event (shape assumed, not documented publicly)", async () => {
    const res = await map("property_finder", { event: "lead.created", data: { id: "PF-1", phone: "+971500000005", name: "PF Buyer" } });
    expect(res).toMatchObject({ kind: "lead", lead: { portal: "property_finder", portalLeadId: "PF-1", name: "PF Buyer" } });
  });

  it("ignores other lead events so an update doesn't log a second enquiry", async () => {
    expect(await map("property_finder", { event: "lead.updated", data: { id: "PF-1", phone: "+971500000005" } })).toEqual({
      kind: "ignored",
      reason: "event_lead.updated",
    });
    expect(await map("property_finder", { type: "lead.assigned", data: { id: "PF-1" } })).toMatchObject({ kind: "ignored" });
  });

  it("treats a payload without an event name as a lead, and honours format=generic", async () => {
    expect(await map("property_finder", { id: "PF-2", email: "x@example.test" })).toMatchObject({ kind: "lead" });
    expect(await map("property_finder", { event: "lead.updated", email: "x@example.test" }, "generic")).toMatchObject({ kind: "lead" });
  });
});
