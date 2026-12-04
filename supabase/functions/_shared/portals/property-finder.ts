// Property Finder webhook adapter.
//
// What is known (December 2026): PF Expert 2.0 / the Enterprise API offers webhook
// subscriptions (POST /v1/webhooks, scope webhooks:full_access) with lead events reported
// as lead.created, lead.updated and lead.assigned, and a GET /v1/leads endpoint. The docs
// (https://api-docs.propertyfinder.net/enterprise-api/index.html) are login-gated, so the
// lead payload's field names are NOT known here and none are invented.
//
// So this adapter only:
//  - reads an event name from `event`, `type` or `event_type`, and ignores events other than
//    lead creation (a lead.updated or lead.assigned would otherwise log a second enquiry);
//  - maps the enquiry with the generic adapter, which looks at the top level and one level
//    down (data, payload, lead...), where PF is likely to put it.
// When real access exists: capture a sample (portal_lead_events.raw_payload keeps it for
// 30 days), map its fields explicitly here and add it to src/test/portalAdapters.test.ts.
import { mapGenericPayload } from "./generic.ts";
import type { AdapterResult } from "./types.ts";

const LEAD_CREATED_EVENTS = new Set(["lead.created", "lead.new", "lead_created", "new_lead"]);

export function mapPropertyFinderPayload(payload: unknown, rawBody: string): Promise<AdapterResult> {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const p = payload as Record<string, unknown>;
    const event = [p.event, p.type, p.event_type, p.eventType].find((v): v is string => typeof v === "string");
    if (event && !LEAD_CREATED_EVENTS.has(event.toLowerCase())) {
      return Promise.resolve({ kind: "ignored", reason: `event_${event.toLowerCase().replace(/[^a-z0-9._]/g, "").slice(0, 40)}` });
    }
  }
  return mapGenericPayload("property_finder", payload, rawBody);
}
