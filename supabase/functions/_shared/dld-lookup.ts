// Server-only: looks up recent completed DLD sales via the Waqov DLD API (DLD_API_KEY secret).
// Returns a sourced range or "insufficient data". Never invents figures.

const BASE = "https://dldapi.waqov.com/api/v1/transactions";

export const lookupRecentSalesTool = {
  type: "function",
  name: "lookup_recent_sales",
  description:
    "Look up recent completed Dubai Land Department sales for comparable properties. Use ONLY when the owner asks what similar properties sell for, or asks your opinion of price. Say a short filler like 'Let me check recent sales' first.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      project: { type: ["string", "null"], description: "Project / community name, e.g. 'DAMAC LAGOONS'" },
      area: { type: ["string", "null"], description: "DLD area name if known" },
      property_type: { type: ["string", "null"], enum: ["Villa", "Unit", null], description: "Villa for villas/townhouses, Unit for apartments" },
      bedrooms: { type: ["integer", "null"] },
    },
    required: ["project", "area", "property_type", "bedrooms"],
  },
};

type Args = { project?: string | null; area?: string | null; property_type?: string | null; bedrooms?: number | null };

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y); const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const q = (s: number[], p: number) => s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];

async function fetchSales(key: string, filter: Record<string, string>) {
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const u = new URL(BASE);
  u.search = new URLSearchParams({ trans_group: "Sales", date_from: since, per_page: "100", ...filter }).toString();
  const r = await fetch(u, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`DLD API ${r.status}`);
  return ((await r.json())?.data ?? []) as any[];
}

const CACHE_DAYS = 7;

// Cached wrapper: identical searches within 7 days reuse the saved answer (no API call).
export async function lookupRecentSales(a: Args, admin?: any) {
  const cacheKey = [a.project, a.area, a.property_type, a.bedrooms].map((v) => String(v ?? "").trim().toUpperCase()).join("|");
  if (admin) {
    const { data } = await admin.from("dld_lookup_cache").select("result, created_at").eq("cache_key", cacheKey).maybeSingle();
    if (data && Date.now() - new Date(data.created_at).getTime() < CACHE_DAYS * 864e5) return { ...data.result, cached: true };
  }
  const res: any = await fetchLookup(a);
  if (admin && res.ok) await admin.from("dld_lookup_cache").upsert({ cache_key: cacheKey, result: res, created_at: new Date().toISOString() });
  return res;
}

async function fetchLookup(a: Args) {
  const key = Deno.env.get("DLD_API_KEY");
  if (!key) return { ok: false, result: "insufficient_data", reason: "price data not configured" };
  const base: Record<string, string> = {};
  if (a.property_type) base.property_type = a.property_type;
  if (a.bedrooms) base.rooms = `${a.bedrooms} B/R`;
  try {
    let rows: any[] = [];
    let matchedOn = "";
    if (a.project) { rows = await fetchSales(key, { ...base, project: a.project.toUpperCase() }); matchedOn = `project ${a.project}`; }
    if (rows.length < 3 && a.area) { rows = await fetchSales(key, { ...base, area: a.area.toUpperCase() }); matchedOn = `area ${a.area}`; }
    const prices = rows.map((r) => Number(r.actual_worth)).filter((n) => n > 100000);
    if (prices.length < 3) {
      return { ok: true, result: "insufficient_data", matches: prices.length,
        guidance: "Not enough verified recent sales. Do NOT give any figure. Say a Sales Manager will send recent sales, then ask the owner's price." };
    }
    const s = [...prices].sort((x, y) => x - y);
    const lo = q(s, 0.25), hi = q(s, 0.75);
    const kept = s.filter((p) => p >= lo - 1.5 * (hi - lo) && p <= hi + 1.5 * (hi - lo));
    const dates = rows.map((r) => String(r.instance_date ?? "").slice(0, 10)).filter(Boolean).sort();
    return {
      ok: true, result: "found", source: "Dubai Land Department completed sales (via Waqov), last 12 months",
      matched_on: matchedOn, criteria: base, sample_size: kept.length,
      typical_low_aed: Math.round(q(kept, 0.25)), typical_high_aed: Math.round(q(kept, 0.75)),
      median_aed: Math.round(median(kept)), newest_sale: dates.at(-1) ?? null, oldest_sale: dates[0] ?? null,
      guidance: "Quote only this typical range, say it is from recent registered DLD sales, keep it brief, then ask the owner's own asking price. Never present it as a valuation or offer.",
    };
  } catch (e) {
    console.error("dld lookup failed", e instanceof Error ? e.message : "");
    return { ok: false, result: "insufficient_data", guidance: "Lookup unavailable. Do NOT give any figure." };
  }
}
