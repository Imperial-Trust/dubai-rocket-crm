// Generic JSON lead adapter, for any portal or CRM bridge (Zapier, Make, a portal's
// own CRM connector). This is the format documented for anyone who can choose what to send:
//
//   {
//     "portal_lead_id": "abc-123",          // the portal's enquiry id (strongly recommended)
//     "name": "Customer name",
//     "phone": "+971 50 000 0000",
//     "email": "customer@example.com",
//     "message": "Is this still available?",
//     "listing_reference": "AGENCY-REF-1",  // the listing reference shown on the portal
//     "listing_url": "https://...",         // optional
//     "channel": "email"                    // optional: email, call, whatsapp, chat
//   }
//
// Common alternative key names (snake_case or camelCase) are accepted too, and the fields
// may be nested one level down under lead, data, payload, enquiry, contact or customer.
// Without a portal_lead_id, a hash of the raw body is used, so retries of the same body
// are still recognised as duplicates.
import type { AdapterResult, Portal } from "./types.ts";
import { cleanEmail, cleanPhone, cleanText, sha256Hex } from "./types.ts";

type Json = Record<string, unknown>;

const KEYS = {
  id: ["portal_lead_id", "lead_id", "leadid", "enquiry_id", "enquiryid", "inquiry_id", "id"],
  name: ["name", "full_name", "fullname", "client_name", "customer_name", "contact_name"],
  firstName: ["first_name", "firstname"],
  lastName: ["last_name", "lastname"],
  phone: ["phone", "phone_number", "phonenumber", "mobile", "mobile_number", "telephone", "contact_phone", "whatsapp"],
  email: ["email", "email_address", "emailaddress", "contact_email"],
  message: ["message", "enquiry", "inquiry", "comment", "comments", "notes", "body"],
  listingRef: [
    "listing_reference",
    "listingreference",
    "listing_ref",
    "property_reference",
    "propertyreference",
    "reference",
    "ref",
    "listing_id",
    "listingid",
    "property_id",
  ],
  listingUrl: ["listing_url", "listingurl", "property_url", "url"],
  channel: ["channel", "lead_type", "source_channel"],
} as const;

const NESTS = ["lead", "data", "payload", "enquiry", "inquiry", "contact", "customer", "client", "listing", "property"];

function isObject(v: unknown): v is Json {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** Lower-cased, underscore-free key map of an object (so "phoneNumber" finds "phone_number"). */
function normalizedKeys(obj: Json): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) m.set(k.toLowerCase().replace(/_/g, ""), v);
  return m;
}

/** Nests that describe the enquiry itself: an "id" there is the enquiry's id, not a customer's or listing's. */
const ENQUIRY_NESTS = ["lead", "data", "payload", "enquiry", "inquiry"];

/** First value found for any of `names`, at the top level first, then one level down. */
function pick(obj: Json, names: readonly string[], nests: readonly string[] = NESTS): unknown {
  const layers: Json[] = [obj, ...nests.map((n) => obj[n]).filter(isObject)];
  for (const layer of layers) {
    const keys = normalizedKeys(layer);
    for (const name of names) {
      const v = keys.get(name.replace(/_/g, ""));
      if (v !== undefined && v !== null && v !== "" && !isObject(v)) return v;
    }
  }
  return undefined;
}

export async function mapGenericPayload(portal: Portal, payload: unknown, rawBody: string): Promise<AdapterResult> {
  if (!isObject(payload)) return { kind: "ignored", reason: "payload_not_an_object" };

  const first = cleanText(pick(payload, KEYS.firstName), 100);
  const last = cleanText(pick(payload, KEYS.lastName), 100);
  const name = cleanText(pick(payload, KEYS.name), 200) ?? ([first, last].filter(Boolean).join(" ") || null);
  const phone = cleanPhone(pick(payload, KEYS.phone));
  const email = cleanEmail(pick(payload, KEYS.email));
  if (!phone && !email) return { kind: "ignored", reason: "no_phone_or_email" };

  const id = cleanText(pick(payload, KEYS.id, ENQUIRY_NESTS), 200);
  return {
    kind: "lead",
    lead: {
      portal,
      portalLeadId: id ?? `body:${(await sha256Hex(rawBody)).slice(0, 32)}`,
      name,
      phone,
      email,
      message: cleanText(pick(payload, KEYS.message), 4000),
      listingRef: cleanText(pick(payload, KEYS.listingRef), 200),
      listingUrl: cleanText(pick(payload, KEYS.listingUrl), 1000),
      channel: cleanText(pick(payload, KEYS.channel), 40)?.toLowerCase() ?? null,
    },
  };
}
