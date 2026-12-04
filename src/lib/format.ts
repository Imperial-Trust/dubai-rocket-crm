/** Up to two initials from a person's name, ignoring brackets, digits and joining words like "Al" or "bin". */
export function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const local = name.includes("@") ? name.split("@")[0].replace(/[._-]+/g, " ") : name;
  const skip = new Set(["al", "el", "bin", "bint", "ibn", "abu", "de", "van", "von"]);
  const words = local
    .replace(/[()[\]{}0-9]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !skip.has(w.toLowerCase()));
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] ?? "" : "";
  return (first + last).toUpperCase();
}

const aedFormatters = new Map<string, Intl.NumberFormat>();

/** "AED 1,380,000", or compact "AED 1.4M". */
export function formatAED(value: number | null | undefined, opts: { compact?: boolean; locale?: string } = {}): string {
  if (value == null || Number.isNaN(value)) return "—";
  const locale = opts.locale ?? "en-AE";
  const key = `${locale}-${opts.compact ? "c" : "f"}`;
  let f = aedFormatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "AED",
      currencyDisplay: "code",
      maximumFractionDigits: opts.compact ? 1 : 0,
      notation: opts.compact ? "compact" : "standard",
    });
    aedFormatters.set(key, f);
  }
  return f.format(value).replace(/\u00a0/g, " ");
}
