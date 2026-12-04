import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { leadSearchFilter } from "@/lib/leadSearch";
import { mapDatabaseLeadToLead, type DatabaseLead } from "@/hooks/useLeads";
import type { Lead } from "@/types/crm";

export type LeadView = "mine" | "unassigned" | "no-next" | "hot" | "all";
export type LeadSort = "next" | "newest" | "activity";

export interface LeadsPageParams {
  view: LeadView;
  page: number;
  pageSize: number;
  search: string;
  status: string;
  source: string;
  sort: LeadSort;
}

const CLOSED = "(Won,Lost)";
export const HOT_BUDGET_AED = 3_000_000;

/**
 * One page of leads, filtered and sorted on the server, with the total count.
 * Replaces loading every lead in the browser (PostgREST caps a response at 1000 rows).
 */
export function useLeadsPage(p: LeadsPageParams) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["leads", "page", p, user?.id],
    enabled: !!user,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from("leads").select("*", { count: "exact" });
      if (p.view === "mine") q = q.eq("assigned_to", user!.id).not("status", "in", CLOSED);
      if (p.view === "unassigned") q = q.is("assigned_to", null).not("status", "in", CLOSED);
      if (p.view === "no-next") q = q.is("next_contact_date", null).not("status", "in", CLOSED);
      if (p.view === "hot") q = q.gte("budget_max", HOT_BUDGET_AED).not("status", "in", CLOSED);
      if (p.status !== "all") q = q.eq("status", p.status);
      if (p.source !== "all") q = q.ilike("source", p.source);
      const f = leadSearchFilter(p.search);
      if (f) q = q.or(f);
      if (p.sort === "next") q = q.order("next_contact_date", { ascending: true, nullsFirst: false });
      if (p.sort === "activity") q = q.order("last_activity_at", { ascending: false, nullsFirst: false });
      q = q.order("created_at", { ascending: false }).order("id", { ascending: false });
      const from = p.page * p.pageSize;
      const { data, error, count } = await q.range(from, from + p.pageSize - 1);
      if (error) throw error;
      const rows = ((data ?? []) as DatabaseLead[]).map(mapDatabaseLeadToLead);
      return { rows, total: count ?? rows.length };
    },
  });
}

/** Phone numbers on this page that also belong to another lead the user can see. */
export function useDuplicatePhones(leads: Lead[]) {
  const phones = Array.from(new Set(leads.map((l) => l.phone).filter(Boolean)));
  return useQuery({
    queryKey: ["leads", "duplicates", phones],
    enabled: phones.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("phone").in("phone", phones);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const r of data ?? []) counts.set(r.phone, (counts.get(r.phone) ?? 0) + 1);
      return new Set([...counts].filter(([, n]) => n > 1).map(([ph]) => ph));
    },
  });
}

type LeadPatch = Partial<{
  status: string;
  assigned_to: string | null;
  next_contact_date: string | null;
  do_not_contact: boolean;
  answered_at: string | null;
  answered_by: string | null;
}>;

/** Writes to leads, then refreshes every lead list and the Inbox count. */
export function useLeadMutations() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["leads"] });
    void qc.invalidateQueries({ queryKey: ["inbox"] });
    void qc.invalidateQueries({ queryKey: ["inbox-count"] });
  };

  const update = useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: LeadPatch }) => {
      const { data, error } = await supabase.from("leads").update(patch).in("id", ids).select("id");
      if (error) throw error;
      if ((data ?? []).length < ids.length) throw new Error("Some leads could not be changed. You may not have access to them.");
      return data;
    },
    onSettled: refresh,
  });

  /** Takes an unassigned lead. Fails if someone else claimed it first. */
  const claim = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from("leads")
        .update({ assigned_to: user!.id })
        .eq("id", id)
        .is("assigned_to", null)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Someone else already took this lead, or you can't access it.");
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("leads").delete().in("id", ids);
      if (error) throw error;
    },
    onSettled: refresh,
  });

  return { update, claim, remove, refresh };
}
