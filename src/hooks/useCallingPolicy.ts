import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/repoClient";
import type { Database } from "@/integrations/supabase/repoClient";
import { useAuth } from "@/hooks/useAuth";

export type CallingPolicyRow = Database["public"]["Tables"]["calling_policy"]["Row"];
export type CallingPolicyUpdate = Database["public"]["Tables"]["calling_policy"]["Update"];
export type CallingPolicyChange = Database["public"]["Tables"]["calling_policy_history"]["Row"];

export interface BlockedPeriod {
  label?: string;
  weekdays?: number[];
  start: string;
  end: string;
  country_codes?: string[];
}

/** Purposes that need consent when the policy row cannot be read (mirrors the database default). */
export const DEFAULT_CONSENT_PURPOSES = ["find_property", "get_listing"];

/** The single calling-policy row (id = 1). Any signed-in user may read it; admins change it. */
export function useCallingPolicy() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["calling-policy"],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("calling_policy").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCallingPolicyHistory(enabled: boolean) {
  return useQuery({
    queryKey: ["calling-policy-history"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("calling_policy_history").select("*").order("changed_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useSaveCallingPolicy() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (patch: CallingPolicyUpdate) => {
      const { data, error } = await supabase
        .from("calling_policy")
        .update({ ...patch, updated_by: user?.id ?? null })
        .eq("id", 1)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("The policy was not saved. Only admins can change it.");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["calling-policy"] });
      void qc.invalidateQueries({ queryKey: ["calling-policy-history"] });
    },
  });
}

/** Purposes whose campaigns need a consent confirmation before they can run. */
export function consentPurposes(policy: CallingPolicyRow | null | undefined): string[] {
  return policy?.consent_required_purposes ?? DEFAULT_CONSENT_PURPOSES;
}
