// Safely derive a person's first name from a CRM name. Returns null (never throws)
// when the name is blank, malformed, looks like a company, or is a placeholder.
const COMPANY_WORDS = /\b(llc|l\.l\.c|ltd|limited|inc|corp|co\.|company|group|holding|holdings|properties|property|real estate|realty|estate|estates|investments?|trading|fze|fzco|fz-llc|dmcc|est\.?|establishment|bank|management|developers?|services|partners|enterprises?)\b/i;
const PLACEHOLDERS = new Set(["unknown", "n/a", "na", "none", "null", "owner", "test", "customer", "client", "sir", "madam", "mr", "mrs", "ms", "dr", "-"]);
const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr", "sheikh", "sheikha", "eng", "prof", "sir"]);

export function deriveFirstName(raw: unknown): string | null {
  try {
    if (typeof raw !== "string") return null;
    const name = raw.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) return null;
    if (/[0-9@#$%^&*_=+<>{}\[\]|\\/]/.test(name)) return null;
    if (COMPANY_WORDS.test(name)) return null;
    if (PLACEHOLDERS.has(name.toLowerCase())) return null;
    const parts = name.split(" ").map((p) => p.replace(/[.,]+$/, "")).filter(Boolean);
    while (parts.length > 1 && TITLES.has(parts[0].toLowerCase())) parts.shift();
    const first = parts[0];
    if (!first || TITLES.has(first.toLowerCase()) || PLACEHOLDERS.has(first.toLowerCase())) return null;
    if (!/^[\p{L}][\p{L}'\-]{1,29}$/u.test(first)) return null;
    // Normalise ALL-CAPS / all-lower to Title case; keep mixed case as written.
    if (first === first.toUpperCase() || first === first.toLowerCase()) {
      return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
    }
    return first;
  } catch {
    return null;
  }
}
