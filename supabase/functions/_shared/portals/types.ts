// Shared types for property portal lead intake. Pure, no Deno APIs.
import type { Portal } from "../portal-auth.ts";

export type { Portal } from "../portal-auth.ts";

/** One enquiry from a portal, in the CRM's terms, whatever the delivery path. */
export interface PortalLead {
  portal: Portal;
  /** The portal's own id for the enquiry. Webhooks and emails without one get a derived id. */
  portalLeadId: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  message: string | null;
  /** The portal's listing reference (or the agency's own reference shown by the portal). */
  listingRef: string | null;
  listingUrl: string | null;
  /** How the customer reached out on the portal, when the portal says: call, whatsapp, email... */
  channel: string | null;
}

/** Outcome of mapping a payload: a lead, or a reason to ignore it (stored, never retried). */
export type AdapterResult = { kind: "lead"; lead: PortalLead } | { kind: "ignored"; reason: string };

/** Value stored in leads.source for each portal. leads.source is free text (no constraint). */
export const PORTAL_SOURCE: Record<Portal, string> = {
  property_finder: "Property Finder",
  bayut: "Bayut",
  dubizzle: "Dubizzle",
};

/** Display name of a portal, for activity titles and notifications. */
export const PORTAL_LABEL: Record<Portal, string> = {
  property_finder: "Property Finder",
  bayut: "Bayut",
  dubizzle: "dubizzle",
};

/** Trimmed string, or null when empty or not a string/number. Capped at `max` characters. */
export function cleanText(value: unknown, max = 2000): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  // Postgres text can't hold NUL characters.
  const s = value.split(String.fromCharCode(0)).join("").trim();
  return s ? s.slice(0, max) : null;
}

/** Lower-cased email address, or null when it doesn't look like one. */
export function cleanEmail(value: unknown): string | null {
  const s = cleanText(value, 320)?.toLowerCase().replace(/^mailto:/, "");
  return s && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s) ? s : null;
}

/** Phone as given (trimmed), or null when it has fewer than 7 digits. */
export function cleanPhone(value: unknown): string | null {
  const s = cleanText(value, 40);
  if (!s) return null;
  return s.replace(/[^0-9]/g, "").length >= 7 ? s : null;
}

/** Hex SHA-256 of a string, for ids derived from content. */
export async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
