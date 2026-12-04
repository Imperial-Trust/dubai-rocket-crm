import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useVisibleInterval } from "@/hooks/useVisibleInterval";

/**
 * The real number behind the Inbox badge: new leads nobody has answered yet plus unread
 * inbound emails, as far as row-level security lets this user see them.
 */
export function useInboxCount() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["inbox-count", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async () => {
      const [leads, emails] = await Promise.all([
        supabase.from("leads").select("id", { count: "exact", head: true }).eq("status", "New").is("answered_at", null),
        supabase.from("emails").select("id", { count: "exact", head: true }).eq("direction", "inbound").is("read_at", null),
      ]);
      if (leads.error) throw leads.error;
      if (emails.error) throw emails.error;
      return (leads.count ?? 0) + (emails.count ?? 0);
    },
  });
  useVisibleInterval(() => void query.refetch(), user ? 60_000 : null);
  return query.data ?? 0;
}
