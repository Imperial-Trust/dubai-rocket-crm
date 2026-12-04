import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/repoClient";
import type { Database } from "@/integrations/supabase/repoClient";
import { useAuth } from "@/hooks/useAuth";
import { useVisibleInterval } from "@/hooks/useVisibleInterval";

export type JobRun = Database["public"]["Tables"]["job_runs"]["Row"];
export type SystemAlert = Database["public"]["Tables"]["system_alerts"]["Row"];

/** The scheduled jobs that record their runs (supabase/functions/process-*, via _shared/job-run.ts). */
export const MONITORED_JOBS = [
  "process-campaign-calls",
  "process-ready-to-call",
  "process-email-queue",
  "process-meeting-reminders",
  "process-event-reminders",
] as const;

export interface JobHealth {
  job: string;
  lastRun: JobRun | null;
  failures24h: number;
}

/** Last run and failures in the last 24 hours for each job. Admins and managers only (RLS). */
export function useJobHealth(enabled: boolean) {
  const query = useQuery({
    queryKey: ["system-health", "jobs"],
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<JobHealth[]> => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      return Promise.all(
        MONITORED_JOBS.map(async (job) => {
          const [last, failures] = await Promise.all([
            supabase.from("job_runs").select("*").eq("job", job).order("started_at", { ascending: false }).limit(1).maybeSingle(),
            supabase.from("job_runs").select("id", { count: "exact", head: true }).eq("job", job).eq("status", "error").gte("started_at", since),
          ]);
          if (last.error) throw last.error;
          if (failures.error) throw failures.error;
          return { job, lastRun: last.data, failures24h: failures.count ?? 0 };
        }),
      );
    },
  });
  useVisibleInterval(() => void query.refetch(), enabled ? 60_000 : null);
  return query;
}

/** Open alerts, most recent first. */
export function useOpenAlerts(enabled: boolean) {
  const query = useQuery({
    queryKey: ["system-health", "alerts"],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("system_alerts")
        .select("*")
        .is("resolved_at", null)
        .order("last_seen_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  useVisibleInterval(() => void query.refetch(), enabled ? 60_000 : null);
  return query;
}

/** Number of open critical alerts, for the Settings nav dot. 0 for agents (never queried). */
export function useCriticalAlertCount() {
  const { user, isAdmin, isManager } = useAuth();
  const enabled = !!user && (isAdmin || isManager);
  const query = useQuery({
    queryKey: ["system-health", "critical-count", user?.id],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("system_alerts")
        .select("id", { count: "exact", head: true })
        .is("resolved_at", null)
        .eq("severity", "critical");
      if (error) throw error;
      return count ?? 0;
    },
  });
  useVisibleInterval(() => void query.refetch(), enabled ? 60_000 : null);
  return enabled ? (query.data ?? 0) : 0;
}

/** Admins mark an alert resolved. It opens again if the problem comes back. */
export function useResolveAlert() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from("system_alerts")
        .update({ resolved_at: new Date().toISOString(), resolved_by: user?.id ?? null })
        .eq("id", id)
        .is("resolved_at", null)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("The alert was not resolved. Only admins can resolve alerts, or it was already resolved.");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["system-health"] });
    },
  });
}
