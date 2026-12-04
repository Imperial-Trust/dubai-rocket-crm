import { supabase } from "@/integrations/supabase/client";
import type { ReportLead } from "@/lib/reportMath";

/** Leads created since the date that the user can see, in pages of 1000. */
export async function loadLeads(sinceIso: string): Promise<ReportLead[]> {
  const out: ReportLead[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("leads")
      .select("id, created_at, answered_at, assigned_to, status, source")
      .gte("created_at", sinceIso)
      .order("created_at")
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Calls logged by people plus AI calls since the date. */
export async function countCalls(sinceIso: string) {
  const [human, ai] = await Promise.all([
    supabase.from("activities").select("id", { count: "exact", head: true }).eq("type", "call").gte("created_at", sinceIso),
    supabase.from("ai_channel_interactions").select("id", { count: "exact", head: true }).neq("channel", "whatsapp").gte("created_at", sinceIso),
  ]);
  if (human.error) throw human.error;
  if (ai.error) throw ai.error;
  return (human.count ?? 0) + (ai.count ?? 0);
}
