import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface TeamMember {
  id: string;
  full_name: string;
  email: string;
  department_id: string | null;
}

/** Everyone the signed-in user may see in the team, from the `get_team_directory` function. Cached for 5 minutes. */
export function useTeamDirectory() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["team-directory"],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<TeamMember[]> => {
      const { data, error } = await supabase.rpc("get_team_directory");
      if (error) throw error;
      return (data ?? []) as TeamMember[];
    },
  });
  const members = query.data ?? [];
  const byId = new Map(members.map((m) => [m.id, m]));
  return { ...query, members, byId, nameOf: (id?: string | null) => (id ? byId.get(id)?.full_name : undefined) };
}
