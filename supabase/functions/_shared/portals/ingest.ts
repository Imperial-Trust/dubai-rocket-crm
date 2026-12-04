// Common handling of a portal enquiry, whichever way it arrived (webhook or email):
//  1. claim (portal, portal_lead_id) in portal_lead_events, so retries never duplicate;
//  2. match an existing lead by phone (phone_normalized) or email;
//  3. new lead: create it as source "Property Finder" / "Bayut" / "Dubizzle", status New,
//     round-robin assigned, so it shows in Inbox > New with the 3-minute reply clock;
//     existing lead: log an open "portal_enquiry" activity (Inbox > Replies), bump
//     last_activity_at, assign it if nobody owns it. Pipeline status is left alone;
//  4. alert admins and the agent on Telegram, as receive-meta-lead does;
//  5. record the portal as working in integration_status.
// Needs a service-role client. Logs carry ids and error codes only, never customer data.
// deno-lint-ignore-file no-explicit-any
import { normalizePhone, phoneMatchCandidates } from "../leads-phone.ts";
import type { LeadAlert } from "../lead-alert.ts";
import type { Portal, PortalLead } from "./types.ts";
import { PORTAL_LABEL, PORTAL_SOURCE } from "./types.ts";

export type IntakeVia = "webhook" | "email";

export interface IngestDeps {
  /** Next agent in the round-robin, or null (lead stays unassigned for admins). */
  assign: (db: any) => Promise<string | null>;
  notify: (db: any, alert: LeadAlert) => Promise<void>;
  now?: () => Date;
}

export type IngestOutcome =
  | { status: "created" | "matched"; leadId: string; eventId: string }
  | { status: "duplicate"; leadId: string | null; eventId: string | null };

/** A second delivery of the same enquiry within this window (webhook and email both on) adds nothing. */
export const SAME_ENQUIRY_WINDOW_MS = 15 * 60 * 1000;
/** A claim still "received" after this long is from a crashed run and may be retried. */
const STALE_CLAIM_MS = 2 * 60 * 1000;

const LEAD_COLS = "id, full_name, phone, email, status, answered_at, assigned_to, portal, created_at";
const FINAL_EVENT_STATUSES = new Set(["created", "matched", "duplicate", "ignored"]);

function dbError(step: string, error: any): Error {
  const err = new Error(`${step} failed: ${error?.code ?? error?.message ?? "unknown"}`);
  (err as any).code = error?.code ?? null;
  return err;
}

/** phone_normalized values this phone may be stored as: international and UAE local forms. */
export function phoneCandidates(phone: string | null): string[] {
  const normalized = normalizePhone(phone);
  if (!normalized) return [];
  const out = new Set(phoneMatchCandidates(phone));
  // A local "05x..." number may be stored internationally as "+9715x...".
  if (normalized.startsWith("+0") && normalized.length > 3) out.add(`+971${normalized.slice(2)}`);
  return [...out];
}

function enquiryTitle(lead: PortalLead): string {
  const where = PORTAL_LABEL[lead.portal];
  return lead.listingRef ? `New enquiry on ${where} for ${lead.listingRef}` : `New enquiry on ${where}`;
}

function enquiryBody(lead: PortalLead, via: IntakeVia): string {
  return [
    lead.message,
    lead.listingRef ? `Listing: ${lead.listingRef}` : null,
    lead.listingUrl ? `Link: ${lead.listingUrl}` : null,
    lead.channel ? `Contacted via: ${lead.channel}` : null,
    `Received by ${via === "email" ? "email notification" : "webhook"}. Portal lead id: ${lead.portalLeadId}`,
  ].filter(Boolean).join("\n");
}

async function setIntegrationStatus(db: any, portal: Portal, now: Date, error: string | null): Promise<void> {
  const row = error
    ? { provider: portal, ok: false, last_error: error, last_error_at: now.toISOString(), checked_at: now.toISOString() }
    : { provider: portal, ok: true, last_success_at: now.toISOString(), checked_at: now.toISOString() };
  const { error: e } = await db.from("integration_status").upsert(row, { onConflict: "provider" });
  if (e) console.error("[portal-ingest] integration_status update failed:", e.code ?? e.message);
}

/**
 * Store a delivery that is not a lead (an event we don't handle, or no contact details),
 * so admins can see it and the raw payload can be used to fix the mapping.
 * `problem` marks the portal as failing in integration_status (a mapping that lost a lead).
 */
export async function recordIgnoredDelivery(
  db: any,
  portal: Portal,
  portalLeadId: string,
  via: IntakeVia,
  rawPayload: unknown,
  reason: string,
  problem: boolean,
  now: Date = new Date(),
): Promise<void> {
  const { error } = await db.from("portal_lead_events").upsert(
    { portal, portal_lead_id: portalLeadId, via, raw_payload: rawPayload, status: "ignored", error: reason.slice(0, 200) },
    { onConflict: "portal,portal_lead_id", ignoreDuplicates: true },
  );
  if (error) throw dbError("Recording ignored delivery", error);
  if (problem) await setIntegrationStatus(db, portal, now, `A delivery was ignored: ${reason}`);
}

export async function ingestPortalLead(
  db: any,
  input: { lead: PortalLead; via: IntakeVia; rawPayload: unknown },
  deps: IngestDeps,
): Promise<IngestOutcome> {
  const { lead, via } = input;
  const now = (deps.now ?? (() => new Date()))();
  const tag = `[portal-ingest:${lead.portal}]`;

  // 1. Claim the enquiry.
  let eventId: string;
  const { data: claimed, error: claimError } = await db
    .from("portal_lead_events")
    .upsert(
      {
        portal: lead.portal,
        portal_lead_id: lead.portalLeadId,
        via,
        raw_payload: input.rawPayload,
        listing_ref: lead.listingRef,
        status: "received",
        received_at: now.toISOString(),
      },
      { onConflict: "portal,portal_lead_id", ignoreDuplicates: true },
    )
    .select("id");
  if (claimError) throw dbError("Claiming the enquiry", claimError);

  if (claimed?.[0]?.id) {
    eventId = claimed[0].id;
  } else {
    const { data: prior, error } = await db
      .from("portal_lead_events")
      .select("id, status, lead_id, received_at")
      .eq("portal", lead.portal)
      .eq("portal_lead_id", lead.portalLeadId)
      .maybeSingle();
    if (error) throw dbError("Reading the earlier delivery", error);
    if (!prior) throw new Error("Claim conflict without an earlier delivery");
    const inFlight = prior.status === "received" && now.getTime() - new Date(prior.received_at).getTime() < STALE_CLAIM_MS;
    if (FINAL_EVENT_STATUSES.has(prior.status) || inFlight) {
      console.log(`${tag} Duplicate delivery of event ${prior.id} (${prior.status})`);
      return { status: "duplicate", leadId: prior.lead_id ?? null, eventId: prior.id };
    }
    // An earlier attempt failed (or crashed): process it again under the same event row.
    eventId = prior.id;
    const { error: retryError } = await db
      .from("portal_lead_events")
      .update({ status: "received", error: null, raw_payload: input.rawPayload, received_at: now.toISOString() })
      .eq("id", eventId);
    if (retryError) throw dbError("Re-claiming the enquiry", retryError);
  }

  const finish = async (status: "created" | "matched" | "duplicate", leadId: string) => {
    const { error } = await db.from("portal_lead_events").update({ status, lead_id: leadId, error: null }).eq("id", eventId);
    if (error) console.error(`${tag} Event ${eventId} status update failed:`, error.code ?? error.message);
  };

  try {
    // 2. Existing lead with this phone, else this email.
    let existing: any = null;
    const candidates = phoneCandidates(lead.phone);
    if (candidates.length) {
      const { data, error } = await db
        .from("leads")
        .select(LEAD_COLS)
        .in("phone_normalized", candidates)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw dbError("Lead lookup by phone", error);
      existing = data?.[0] ?? null;
    }
    if (!existing && lead.email) {
      const { data, error } = await db
        .from("leads")
        .select(LEAD_COLS)
        .ilike("email", lead.email.replace(/[\\%_]/g, (c) => `\\${c}`))
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw dbError("Lead lookup by email", error);
      existing = data?.[0] ?? null;
    }

    if (existing) {
      // Same enquiry delivered twice (webhook and email both switched on): nothing new to log.
      let recent = db
        .from("portal_lead_events")
        .select("id")
        .eq("portal", lead.portal)
        .eq("lead_id", existing.id)
        .in("status", ["created", "matched"])
        .neq("id", eventId)
        .gte("received_at", new Date(now.getTime() - SAME_ENQUIRY_WINDOW_MS).toISOString());
      recent = lead.listingRef ? recent.eq("listing_ref", lead.listingRef) : recent.is("listing_ref", null);
      const { data: twins, error: twinError } = await recent.limit(1);
      if (twinError) throw dbError("Recent enquiry lookup", twinError);
      if (twins?.length) {
        console.log(`${tag} Event ${eventId} repeats a recent enquiry for lead ${existing.id}`);
        await finish("duplicate", existing.id);
        await setIntegrationStatus(db, lead.portal, now, null);
        return { status: "duplicate", leadId: existing.id, eventId };
      }

      const assignedTo: string | null = existing.assigned_to ?? (await deps.assign(db));
      const update: Record<string, unknown> = { last_activity_at: now.toISOString() };
      if (!existing.assigned_to && assignedTo) update.assigned_to = assignedTo;
      if (!existing.portal) update.portal = lead.portal;
      const { error: updateError } = await db.from("leads").update(update).eq("id", existing.id);
      if (updateError) throw dbError("Lead update", updateError);

      const { error: activityError } = await db.from("activities").insert({
        lead_id: existing.id,
        type: "portal_enquiry",
        title: enquiryTitle(lead),
        body: enquiryBody(lead, via),
        // A still-unanswered New lead already waits in Inbox > New; don't list it twice.
        completed: existing.status === "New" && !existing.answered_at,
        created_by_type: "system",
        metadata: {
          portal: lead.portal,
          portal_lead_id: lead.portalLeadId,
          listing_ref: lead.listingRef,
          listing_url: lead.listingUrl,
          channel: lead.channel,
          via,
          notify_user: assignedTo,
        },
      });
      if (activityError) throw dbError("Enquiry activity", activityError);

      await finish("matched", existing.id);
      await setIntegrationStatus(db, lead.portal, now, null);
      console.log(`${tag} Event ${eventId} matched lead ${existing.id}`);
      await deps.notify(db, {
        id: existing.id,
        full_name: existing.full_name,
        phone: existing.phone ?? "",
        source: PORTAL_SOURCE[lead.portal],
        source_campaign: lead.listingRef,
        assigned_to: assignedTo,
        heading: `New enquiry on ${PORTAL_LABEL[lead.portal]} from an existing lead`,
      });
      return { status: "matched", leadId: existing.id, eventId };
    }

    // 3. New lead.
    const assignedTo = await deps.assign(db);
    const source = PORTAL_SOURCE[lead.portal];
    const fullName = lead.name ?? `${PORTAL_LABEL[lead.portal]} lead`;
    const leadNotes = [
      `🏢 ${PORTAL_LABEL[lead.portal]} enquiry`,
      lead.listingRef ? `Listing: ${lead.listingRef}` : null,
      lead.listingUrl ? `Link: ${lead.listingUrl}` : null,
      lead.channel ? `Contacted via: ${lead.channel}` : null,
      `Portal lead id: ${lead.portalLeadId}`,
      lead.phone ? null : "⚠️ No phone number in the enquiry: contact by email",
      lead.message ? `\n--- Message ---\n${lead.message}` : null,
    ].filter(Boolean).join("\n");

    const { data: created, error: insertError } = await db
      .from("leads")
      .insert({
        full_name: fullName,
        // leads.phone is NOT NULL; an email-only enquiry is stored with an empty phone and tagged.
        phone: lead.phone ?? "",
        email: lead.email,
        source,
        source_campaign: lead.listingRef,
        status: "New",
        temperature: "Warm",
        lead_notes: leadNotes,
        assigned_to: assignedTo,
        portal: lead.portal,
        portal_lead_id: lead.portalLeadId,
        last_activity_at: now.toISOString(),
        tags: lead.phone ? null : ["needs_phone"],
      })
      .select("id")
      .single();
    if (insertError) throw dbError("Lead insert", insertError);

    const { error: activityError } = await db.from("activities").insert({
      lead_id: created.id,
      type: "lead_created",
      title: enquiryTitle(lead),
      body: enquiryBody(lead, via) + (assignedTo ? "" : "\nNo active agent to assign it to."),
      completed: true,
      created_by_type: "system",
      metadata: { portal: lead.portal, portal_lead_id: lead.portalLeadId, listing_ref: lead.listingRef, via },
    });
    if (activityError) console.error(`${tag} Activity insert failed for lead ${created.id}:`, activityError.code ?? activityError.message);

    await finish("created", created.id);
    await setIntegrationStatus(db, lead.portal, now, null);
    console.log(`${tag} Event ${eventId} created lead ${created.id}`, assignedTo ? "assigned" : "unassigned");
    await deps.notify(db, {
      id: created.id,
      full_name: fullName,
      phone: lead.phone ?? "",
      source,
      source_campaign: lead.listingRef,
      assigned_to: assignedTo,
    });
    return { status: "created", leadId: created.id, eventId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.from("portal_lead_events").update({ status: "failed", error: message.slice(0, 300) }).eq("id", eventId);
    await setIntegrationStatus(db, lead.portal, now, "A lead could not be stored; the portal's retry will try again");
    throw err;
  }
}
