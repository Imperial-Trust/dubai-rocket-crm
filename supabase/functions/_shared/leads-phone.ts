// Phone and keyword helpers for inbound leads. Pure functions, no Deno APIs.

/**
 * Digits only, a leading "00" dropped, with a leading "+"; null when there are no digits.
 * Must match the generated column leads.phone_normalized
 * (migration 20261204120000_leads_indexes_phone_normalized.sql).
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/[^0-9]/g, "").replace(/^00/, "");
  return digits ? `+${digits}` : null;
}

/**
 * phone_normalized values a WhatsApp sender (always international digits) may be stored as:
 * the international form, plus the UAE local form ("05x..." for "9715x...").
 */
export function phoneMatchCandidates(raw: string | null | undefined): string[] {
  const normalized = normalizePhone(raw);
  if (!normalized) return [];
  const candidates = [normalized];
  if (normalized.startsWith("+971") && normalized.length > 5) {
    candidates.push(`+0${normalized.slice(4)}`);
  }
  return candidates;
}

const STOP_KEYWORDS = new Set(["stop", "unsubscribe", "توقف", "إلغاء", "الغاء"]);

/** True when the whole message is an opt-out keyword (case, spacing and punctuation ignored). */
export function isStopMessage(text: string | null | undefined): boolean {
  const cleaned = String(text ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
  return STOP_KEYWORDS.has(cleaned);
}
