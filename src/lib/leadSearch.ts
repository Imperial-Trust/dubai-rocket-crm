/**
 * Builds a PostgREST `or=` filter that finds leads by name, email or phone.
 * Phone numbers are stored with spaces and a country code ("+971 50 000 0000"), while people
 * type them any way ("0500000000", "50 000 0000"). So when the search contains at least
 * 5 digits, the last 7 (or fewer) are matched with a wildcard between each digit.
 */
export function leadSearchFilter(raw: string): string | null {
  const q = raw.trim();
  if (q.length < 2) return null;
  // Commas, parentheses and the escape character would break the or=() syntax; % and _ are wildcards.
  const text = q.replace(/[,()\\%_*]/g, " ").replace(/\s+/g, " ").trim();
  const parts: string[] = [];
  if (text.length >= 2) {
    parts.push(`full_name.ilike.*${text}*`, `email.ilike.*${text}*`);
  }
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 5) {
    const tail = digits.replace(/^0+/, "").slice(-7);
    parts.push(`phone.ilike.*${tail.split("").join("*")}*`);
  }
  return parts.length ? parts.join(",") : null;
}
