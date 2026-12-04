import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/repoClient";
import type { Database, Json } from "@/integrations/supabase/repoClient";
import { useAuth } from "@/hooks/useAuth";

type Tables = Database["public"]["Tables"];
export type Deal = Tables["deals"]["Row"];
export type DealInsert = Tables["deals"]["Insert"];
export type Property = Tables["properties"]["Row"];
export type PropertyInsert = Tables["properties"]["Insert"];
export type Project = Tables["projects"]["Row"];
export type ProjectInsert = Tables["projects"]["Insert"];
export type Brochure = Tables["brochures"]["Row"];
export type MessageTemplate = Tables["message_templates"]["Row"];
export type MessageTemplateInsert = Tables["message_templates"]["Insert"];
export type IntegrationStatus = Tables["integration_status"]["Row"];
export type SavedLeadView = Tables["saved_lead_views"]["Row"];

export const DEAL_STAGES = ["viewing", "offer", "negotiation", "reservation", "transfer", "won", "lost"] as const;
export type DealStage = (typeof DEAL_STAGES)[number];

/** Managers and admins maintain listings, shared templates and other people's deals. */
export function usePrivileged() {
  const { isAdmin, isManager } = useAuth();
  return isAdmin || isManager;
}

function useTable<T>(key: string, load: () => PromiseLike<{ data: T[] | null; error: unknown }>, enabled = true, extra: unknown = null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [key, user?.id, extra],
    enabled: !!user && enabled,
    queryFn: async () => {
      const { data, error } = await load();
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Insert, update and delete on one table, refreshing the listed query keys afterwards. */
function useWrite<TInsert extends object>(table: keyof Tables, keys: string[]) {
  const qc = useQueryClient();
  const refresh = () => keys.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
  // The generated client types each table separately; this helper writes rows already typed by its callers.
  const from = () => supabase.from(table as never) as unknown as {
    insert: (v: TInsert) => { select: () => { single: () => PromiseLike<{ data: unknown; error: unknown }> } };
    update: (v: Partial<TInsert>) => { eq: (c: string, v: string) => PromiseLike<{ error: unknown }> };
    delete: () => { eq: (c: string, v: string) => PromiseLike<{ error: unknown }> };
  };
  const create = useMutation({
    mutationFn: async (row: TInsert) => {
      const { data, error } = await from().insert(row).select().single();
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, patch, idColumn = "id" }: { id: string; patch: Partial<TInsert>; idColumn?: string }) => {
      const { error } = await from().update(patch).eq(idColumn, id);
      if (error) throw error;
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await from().delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: refresh,
  });
  return { create, update, remove };
}

export const useDeals = (leadId?: string) =>
  useTable<Deal>("deals", () => {
    let q = supabase.from("deals").select("*").order("updated_at", { ascending: false }).limit(1000);
    if (leadId) q = q.eq("lead_id", leadId);
    return q;
  }, true, leadId ?? null);
export const useDealWrites = () => useWrite<DealInsert>("deals", ["deals"]);

export const useProperties = () => useTable<Property>("properties", () => supabase.from("properties").select("*").order("updated_at", { ascending: false }).limit(1000));
export const usePropertyWrites = () => useWrite<PropertyInsert>("properties", ["properties"]);
export const useProjects = () => useTable<Project>("projects", () => supabase.from("projects").select("*").order("name"));
export const useProjectWrites = () => useWrite<ProjectInsert>("projects", ["projects"]);
export const useBrochures = () => useTable<Brochure>("brochures", () => supabase.from("brochures").select("*").order("created_at", { ascending: false }));
export const useBrochureWrites = () => useWrite<Tables["brochures"]["Insert"]>("brochures", ["brochures"]);

export const useTemplates = () =>
  useTable<MessageTemplate>("templates", () => supabase.from("message_templates").select("*").order("channel").order("name"));
export const useTemplateWrites = () => useWrite<MessageTemplateInsert>("message_templates", ["templates"]);

export const useIntegrationStatus = (enabled: boolean) =>
  useTable<IntegrationStatus>("integration-status", () => supabase.from("integration_status").select("*"), enabled);

export const PORTALS = ["property_finder", "bayut", "dubizzle"] as const;
export type PortalId = (typeof PORTALS)[number];

/** When each portal last delivered an enquiry that became or matched a lead (admins and managers). */
export function usePortalLastLeads(enabled: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["portal-last-leads", user?.id],
    enabled: !!user && enabled,
    queryFn: async () => {
      const rows = await Promise.all(
        PORTALS.map(async (portal) => {
          const { data, error } = await supabase
            .from("portal_lead_events")
            .select("received_at")
            .eq("portal", portal)
            .in("status", ["created", "matched"])
            .order("received_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (error) throw error;
          return [portal, data?.received_at ?? null] as const;
        }),
      );
      return Object.fromEntries(rows) as Record<PortalId, string | null>;
    },
  });
}

export const useSavedViews = () =>
  useTable<SavedLeadView>("saved-views", () => supabase.from("saved_lead_views").select("*").order("created_at"));
export const useSavedViewWrites = () => useWrite<Tables["saved_lead_views"]["Insert"]>("saved_lead_views", ["saved-views"]);

/** One company setting (company, ai or sla) as a plain object. */
export function useCompanySetting<T extends Record<string, unknown>>(key: "company" | "ai" | "sla") {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["company-settings", key],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("company_settings").select("value").eq("key", key).maybeSingle();
      if (error) throw error;
      return (data?.value ?? {}) as T;
    },
  });
  const save = useMutation({
    mutationFn: async (value: T) => {
      const { error } = await supabase.from("company_settings").upsert({ key, value: value as unknown as Json });
      if (error) throw error;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["company-settings", key] }),
  });
  return { ...query, save };
}

/** The signed-in user's notification preferences. */
export function useUserNotifications() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["user-settings", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("user_settings").select("notifications").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return (data?.notifications ?? {}) as Record<string, boolean>;
    },
  });
  const save = useMutation({
    mutationFn: async (notifications: Record<string, boolean>) => {
      const { error } = await supabase.from("user_settings").upsert({ user_id: user!.id, notifications });
      if (error) throw error;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["user-settings", user?.id] }),
  });
  return { ...query, save };
}

/** Fills {{first_name}}, {{full_name}}, {{agent_name}} and {{company}} in a template body. */
export function renderTemplate(body: string, vars: Record<string, string | undefined>) {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m);
}
