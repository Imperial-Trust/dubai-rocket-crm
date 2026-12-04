// Email opt-outs: the suppression list, do_not_contact leads, unsubscribe detection
// and the List-Unsubscribe header. Used by every function that sends or receives email.
// Never log the addresses handled here; log row ids only.

// The functions pin different supabase-js versions, so accept any client shape.
// deno-lint-ignore no-explicit-any
type AdminClient = any;

export type SuppressionReason = "unsubscribe" | "bounce" | "complaint" | "manual";

export const NOREPLY_SENDER = "noreply@imperialtrust.ae";
const COMPANY_DOMAIN = "@imperialtrust.ae";

/** Bare, lower-cased address: "Name <A@B.com>" -> "a@b.com". */
export function normalizeEmail(addr: unknown): string {
  if (typeof addr !== "string") return "";
  const match = addr.match(/<([^>]+)>/);
  return (match ? match[1] : addr).trim().toLowerCase();
}

/**
 * The sender address a staff member may use: their own @imperialtrust.ae sender_email,
 * otherwise noreply. Never taken from a request or a queue row.
 */
export function allowedSenderAddress(senderEmail: unknown): string {
  const email = normalizeEmail(senderEmail);
  return email && email.endsWith(COMPANY_DOMAIN) ? email : NOREPLY_SENDER;
}

/**
 * Returns the subset of `emails` (normalized) that must not be emailed: they are on
 * the suppression list or belong to a lead marked do_not_contact.
 * Throws if the lookup fails, so callers fail closed instead of sending.
 */
export async function findBlockedAddresses(admin: AdminClient, emails: string[]): Promise<Set<string>> {
  const list = [...new Set(emails.map(normalizeEmail).filter(Boolean))];
  if (list.length === 0) return new Set();
  const { data, error } = await admin.rpc("email_blocked_addresses", { _emails: list });
  if (error) throw new Error(`Suppression lookup failed: ${error.message}`);
  const rows: unknown[] = Array.isArray(data) ? data : [];
  return new Set(
    rows
      .map((r) => (typeof r === "string" ? r : (r as Record<string, unknown>)?.email_blocked_addresses))
      .map(normalizeEmail)
      .filter(Boolean),
  );
}

/** Lead ids (from `leadIds`) that are marked do_not_contact. Throws on lookup failure. */
export async function findDoNotContactLeads(admin: AdminClient, leadIds: (string | null | undefined)[]): Promise<Set<string>> {
  const ids = [...new Set(leadIds.filter((id): id is string => typeof id === "string" && id.length > 0))];
  if (ids.length === 0) return new Set();
  const { data, error } = await admin.from("leads").select("id").in("id", ids).eq("do_not_contact", true);
  if (error) throw new Error(`Lead opt-out lookup failed: ${error.message}`);
  return new Set((data ?? []).map((r: { id: string }) => r.id));
}

/** Adds an address to the suppression list (idempotent). Returns true if stored. */
export async function addSuppression(
  admin: AdminClient,
  email: unknown,
  reason: SuppressionReason,
  source: string,
): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes("@")) return false;
  const { error } = await admin
    .from("email_suppressions")
    .upsert({ email: normalized, reason, source }, { onConflict: "email", ignoreDuplicates: true });
  if (error) {
    console.error("Failed to store email suppression:", { reason, source, code: error.code });
    return false;
  }
  return true;
}

const OPT_OUT_WORDS = new Set(["UNSUBSCRIBE", "STOP", "إلغاء الاشتراك", "الغاء الاشتراك"]);

function isOptOutPhrase(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const cleaned = value
    .replace(/^\s*((re|fw|fwd|aw|tr)\s*:\s*)+/i, "") // reply/forward prefixes
    .replace(/[\s"'.!،؛:;\-–—_*()[\]]+/g, " ")
    .trim()
    .toUpperCase();
  return OPT_OUT_WORDS.has(cleaned);
}

/** True if a reply's subject or first non-empty line is UNSUBSCRIBE / STOP / إلغاء الاشتراك. */
export function isUnsubscribeRequest(subject: unknown, text: unknown): boolean {
  if (isOptOutPhrase(subject)) return true;
  if (typeof text !== "string") return false;
  const firstLine = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0);
  return isOptOutPhrase(firstLine);
}

/**
 * List-Unsubscribe header (mailto) for bulk and sequence emails. Replies land on
 * EMAIL_UNSUBSCRIBE_ADDRESS if set, otherwise on the sending address, with the subject
 * UNSUBSCRIBE, which receive-email treats as an opt-out.
 */
export function listUnsubscribeHeaders(senderAddress: string): Record<string, string> {
  const target = normalizeEmail(Deno.env.get("EMAIL_UNSUBSCRIBE_ADDRESS") || senderAddress) || NOREPLY_SENDER;
  return { "List-Unsubscribe": `<mailto:${target}?subject=UNSUBSCRIBE>` };
}
